/**
 * Tela "Histórico": orçamentos salvos, com filtros por número/cliente/CPF,
 * status, material e período. Os filtros ficam no endereço da página
 * (?busca=...&status=...), então "Voltar" a partir de um orçamento os mantém.
 *
 * Só leitura nesta etapa. Editar, duplicar e mudar o status: Etapa 11.
 */
import { formatarReais } from "../core/dinheiro.js";
import { formatarDocumento } from "../core/documentos.js";
import { hojeIso } from "../core/orcamento-editor.js";
import { obterCliente, empresasPermitidas } from "../dados/supabase.js";
import { exigir } from "../ui/acesso.js";
import { criarRepositorioOrcamentos, STATUS_ORCAMENTO, rotuloStatus } from "../dados/orcamentos.js";
import { criarRepositorioProdutos } from "../dados/produtos.js";
import { criarSeletorEmpresa } from "../ui/seletor-empresa.js";
import { escapar, formatarDataIso } from "../ui/formatos.js";
import { avisar } from "../ui/aviso.js";

const POR_PAGINA = 25;
const $ = (id) => document.getElementById(id);
const el = {
  erroGeral: $("erroGeral"), filtros: $("filtros"), busca: $("busca"), status: $("filtroStatus"), material: $("filtroMaterial"),
  de: $("filtroDe"), ate: $("filtroAte"), limpar: $("limparFiltros"), erroFiltro: $("erroFiltro"),
  contagem: $("contagem"), linhas: $("linhas"), tabela: document.querySelector(".tabela-historico"),
  vazio: $("vazio"), vazioTitulo: $("vazioTitulo"), vazioTexto: $("vazioTexto"), vazioNovo: $("vazioNovo"), vazioLimpar: $("vazioLimpar"),
  paginacao: $("paginacao"), paginaAtual: $("paginaAtual"), paginaAnterior: $("paginaAnterior"), paginaSeguinte: $("paginaSeguinte"),
};
const estado = { repo: null, produtos: null, seletor: null, pagina: 1, total: 0, itens: [], requisicao: 0 };
const empresa = () => estado.seletor.atual;
const CAMPOS_FILTRO = ["busca", "status", "material", "de", "ate"];

el.status.insertAdjacentHTML("beforeend", STATUS_ORCAMENTO.map((s) => `<option value="${s.valor}">${s.rotulo}</option>`).join(""));

// ---------------------------------------------------------------------------
// Filtros ↔ endereço da página
// ---------------------------------------------------------------------------
function lerFiltros() {
  return { busca: el.busca.value, status: el.status.value, material: el.material.value, de: el.de.value, ate: el.ate.value };
}
const filtrando = () => Object.values(lerFiltros()).some((v) => String(v).trim() !== "");

function gravarNoEndereco() {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(lerFiltros())) if (v.trim()) params.set(k, v.trim());
  if (estado.pagina > 1) params.set("pagina", String(estado.pagina));
  const texto = params.toString();
  history.replaceState(null, "", texto ? `?${texto}` : location.pathname);
}

function lerDoEndereco() {
  const params = new URLSearchParams(location.search);
  el.busca.value = params.get("busca") ?? "";
  el.status.value = STATUS_ORCAMENTO.some((s) => s.valor === params.get("status")) ? params.get("status") : "";
  el.de.value = params.get("de") ?? "";
  el.ate.value = params.get("ate") ?? "";
  estado.pagina = Math.max(1, Number.parseInt(params.get("pagina") ?? "1", 10) || 1);
  return params.get("material") ?? "";
}

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------
function mostrarErroGeral(erro) {
  el.erroGeral.innerHTML = `<p></p><button type="button" class="botao botao-secundario botao-pequeno">Tentar novamente</button>`;
  el.erroGeral.querySelector("p").textContent = erro.message;
  el.erroGeral.querySelector("button").addEventListener("click", iniciar, { once: true });
  el.erroGeral.hidden = false;
  el.linhas.innerHTML = "";
  el.contagem.textContent = "";
  el.vazio.hidden = true;
  el.paginacao.hidden = true;
}

async function iniciar() {
  el.erroGeral.hidden = true;
  mostrarCarregando();
  let empresas;
  try {
    const cliente = await obterCliente();
    if (!exigir("verOrcamentos")) return;
    estado.repo = criarRepositorioOrcamentos(cliente);
    estado.produtos = criarRepositorioProdutos(cliente);
    empresas = await empresasPermitidas("verOrcamentos");
  } catch (erro) {
    mostrarErroGeral(erro);
    return;
  }
  if (!empresas.length) {
    mostrarErroGeral(new Error("Seu usuário não tem acesso a nenhuma empresa."));
    return;
  }
  const materialDoEndereco = lerDoEndereco();
  estado.seletor ??= criarSeletorEmpresa($("empresas"), empresas, {
    aoTrocar: async () => {
      // Material é de cada empresa: o filtro volta para "todos".
      estado.pagina = 1;
      await carregarMateriais("");
      await carregar();
    },
  });
  await carregarMateriais(materialDoEndereco);
  await carregar();
}

async function carregarMateriais(selecionado) {
  try {
    const produtos = await estado.produtos.listarParaFiltro(empresa());
    el.material.innerHTML = `<option value="">Todos os materiais</option>${produtos.map((p) =>
      `<option value="${p.id}">${escapar(`${p.codigo} · ${p.nome}${p.ativo ? "" : " (inativo)"}`)}</option>`).join("")}`;
    el.material.value = produtos.some((p) => p.id === selecionado) ? selecionado : "";
  } catch {
    // Sem a lista de materiais a tela continua funcionando; só esse filtro fica vazio.
    el.material.innerHTML = `<option value="">Todos os materiais</option>`;
  }
}

function mostrarCarregando() {
  el.tabela.setAttribute("aria-busy", "true");
  el.tabela.hidden = false;
  el.vazio.hidden = true;
  el.linhas.innerHTML = Array.from({ length: 4 }, () =>
    `<tr class="linha-esqueleto" aria-hidden="true"><td colspan="8"><span class="esqueleto"></span></td></tr>`).join("");
}

async function carregar() {
  const numero = ++estado.requisicao;
  const f = lerFiltros();
  el.limpar.hidden = !filtrando();
  if (f.de && f.ate && f.ate < f.de) {
    el.erroFiltro.textContent = "A data final é anterior à data inicial.";
    el.ate.setAttribute("aria-invalid", "true");
    return;
  }
  el.erroFiltro.textContent = "";
  el.ate.removeAttribute("aria-invalid");
  gravarNoEndereco();
  mostrarCarregando();
  try {
    const { itens, total } = await estado.repo.listar({
      empresa: empresa(), busca: f.busca, status: f.status, produtoId: f.material, de: f.de, ate: f.ate, pagina: estado.pagina, porPagina: POR_PAGINA,
    });
    if (numero !== estado.requisicao) return;
    // Página que deixou de existir (ex.: endereço antigo): volta para a última.
    const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
    if (estado.pagina > paginas) {
      estado.pagina = paginas;
      carregar();
      return;
    }
    Object.assign(estado, { itens, total });
    el.erroGeral.hidden = true;
    desenharLista();
  } catch (erro) {
    if (numero === estado.requisicao) mostrarErroGeral(erro);
  } finally {
    if (numero === estado.requisicao) el.tabela.setAttribute("aria-busy", "false");
  }
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------
const CLASSE_STATUS = Object.fromEntries(STATUS_ORCAMENTO.map((s) => [s.valor, s.classe]));

function linhaHtml(o) {
  const link = `orcamento-ver.html?id=${encodeURIComponent(o.id)}`;
  const vencido = o.validade && o.validade < hojeIso() && ["rascunho", "enviado"].includes(o.status);
  const descricao = [o.descricao ? `<span class="hist-descricao">${escapar(o.descricao)}</span>` : "", o.materiais ? `<span class="produto-detalhes">${escapar(o.materiais)}</span>` : ""].join("");
  return `
    <tr data-id="${o.id}">
      <td data-rotulo="Número" class="data"><a class="hist-numero" href="${link}">${escapar(o.numero)}</a></td>
      <td data-rotulo="Data" class="data">${formatarDataIso(o.data)}${o.validade ? `<span class="produto-detalhes${vencido ? " hist-vencido" : ""}">${vencido ? "Venceu em" : "Válido até"} ${formatarDataIso(o.validade)}</span>` : ""}</td>
      <td data-rotulo="Cliente"><strong class="produto-nome">${escapar(o.clienteNome)}</strong>${o.clienteDocumento ? `<span class="produto-detalhes hist-doc">${escapar(formatarDocumento(o.clienteDocumento))}</span>` : ""}</td>
      <td data-rotulo="Descrição e materiais" class="hist-col-descricao">${descricao || '<span class="muted">—</span>'}</td>
      <td data-rotulo="Peças" class="num">${o.pecas}</td>
      <td data-rotulo="Total" class="num destaque">${formatarReais(o.totalCentavos)}</td>
      <td data-rotulo="Status"><span class="selo ${CLASSE_STATUS[o.status] ?? ""}">${escapar(rotuloStatus(o.status))}</span></td>
      <td class="acoes"><a class="botao botao-fantasma botao-pequeno" href="${link}" aria-label="Ver orçamento ${escapar(o.numero)}">Ver</a></td>
    </tr>`;
}

function desenharLista() {
  const { itens, total } = estado;
  el.contagem.textContent = total === 1 ? "1 orçamento" : `${total.toLocaleString("pt-BR")} orçamentos`;
  el.linhas.innerHTML = itens.map(linhaHtml).join("");
  el.tabela.hidden = itens.length === 0;
  el.vazio.hidden = itens.length > 0;
  if (!itens.length) {
    const f = filtrando();
    el.vazioTitulo.textContent = f ? "Nenhum orçamento encontrado" : "Nenhum orçamento salvo";
    el.vazioTexto.textContent = f
      ? "Nenhum orçamento atende a estes filtros. Mude ou limpe os filtros."
      : `Os orçamentos da ${empresa()} aparecem aqui depois de salvos em "Novo orçamento".`;
    el.vazioNovo.hidden = f;
    el.vazioLimpar.hidden = !f;
  }
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  el.paginacao.hidden = paginas <= 1;
  el.paginaAtual.textContent = `${estado.pagina} de ${paginas}`;
  el.paginaAnterior.disabled = estado.pagina <= 1;
  el.paginaSeguinte.disabled = estado.pagina >= paginas;
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
function aoFiltrar() {
  estado.pagina = 1;
  carregar();
}
let temporizador;
el.busca.addEventListener("input", () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(aoFiltrar, 300);
});
for (const campo of [el.status, el.material, el.de, el.ate]) campo.addEventListener("change", aoFiltrar);
el.filtros.addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(temporizador); aoFiltrar(); });

function limparFiltros() {
  for (const k of CAMPOS_FILTRO) el.filtros.elements[k].value = "";
  aoFiltrar();
  el.busca.focus();
}
el.limpar.addEventListener("click", limparFiltros);
el.vazioLimpar.addEventListener("click", limparFiltros);
el.paginaAnterior.addEventListener("click", () => { estado.pagina -= 1; carregar(); });
el.paginaSeguinte.addEventListener("click", () => { estado.pagina += 1; carregar(); });

// Vindo da exclusão de um rascunho (orcamento-ver.html)
const excluido = new URLSearchParams(location.search).get("excluido");
if (excluido) avisar(`Rascunho ${excluido} excluído.`);

iniciar();
