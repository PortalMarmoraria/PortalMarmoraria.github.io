/**
 * Dashboard (index.html).
 *
 * Números do banco (mpro.painel_orcamentos) + contas de core/painel.js.
 * Forma: indicadores em destaque (números, não gráfico) e listas com uma
 * barra de proporção em uma única cor; os valores estão sempre escritos ao
 * lado, a barra só ajuda a comparar (não carrega informação sozinha).
 *
 * "Valor orçado" é o total proposto aos clientes, NUNCA faturamento.
 */
import { periodos, resumirPainel, formatarTaxa } from "../core/painel.js";
import { formatarReais } from "../core/dinheiro.js";
import { formatarArea, formatarMetros } from "../core/medidas.js";
import { hojeIso } from "../core/orcamento-editor.js";
import { classeStatus, rotuloStatus } from "../core/status.js";
import { obterCliente, empresasPermitidas } from "../dados/supabase.js";
import { exigir } from "../ui/acesso.js";
import { criarRepositorioOrcamentos } from "../dados/orcamentos.js";
import { criarSeletorEmpresa } from "../ui/seletor-empresa.js";
import { escapar, formatarDataIso } from "../ui/formatos.js";

const $ = (id) => document.getElementById(id);
const R = (c) => formatarReais(c ?? 0);
const CHAVE_PERIODO = "mpro.periodo";
const estado = { repo: null, seletor: null, periodo: "mes", requisicao: 0 };
const empresa = () => estado.seletor.atual;
const plural = (n, um, varios) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

try {
  const salvo = localStorage.getItem(CHAVE_PERIODO);
  if (["mes", "mesPassado", "dias90"].includes(salvo)) estado.periodo = salvo;
} catch { /* armazenamento indisponível: usa "Este mês" */ }

function mostrarErroGeral(erro) {
  $("erroGeral").innerHTML = `<p></p><button type="button" class="botao botao-secundario botao-pequeno">Tentar novamente</button>`;
  $("erroGeral").querySelector("p").textContent = erro.message;
  $("erroGeral").querySelector("button").addEventListener("click", iniciar, { once: true });
  $("erroGeral").hidden = false;
  $("painel").hidden = true;
}

async function iniciar() {
  $("erroGeral").hidden = true;
  let empresas;
  try {
    estado.repo = criarRepositorioOrcamentos(await obterCliente());
    if (!exigir("relatorios.visualizar")) return;
    empresas = await empresasPermitidas("relatorios.visualizar");
    if (!empresas.length) throw new Error("Seu usuário não tem acesso a nenhuma empresa.");
  } catch (erro) {
    mostrarErroGeral(erro);
    return;
  }
  estado.seletor ??= criarSeletorEmpresa($("empresas"), empresas, { aoTrocar: carregar });
  desenharPeriodos();
  await carregar();
}

// ---------------------------------------------------------------------------
// Período (grupo de opções; setas esquerda/direita trocam)
// ---------------------------------------------------------------------------
function desenharPeriodos() {
  const p = periodos(hojeIso());
  $("periodos").innerHTML = Object.entries(p).map(([chave, x]) => `
    <button type="button" role="radio" data-periodo="${chave}" aria-checked="${chave === estado.periodo}" tabindex="${chave === estado.periodo ? 0 : -1}">${x.rotulo}</button>`).join("");
  $("periodoDetalhe").textContent = p[estado.periodo].detalhe;
}

function trocarPeriodo(chave) {
  if (chave === estado.periodo) return;
  estado.periodo = chave;
  try { localStorage.setItem(CHAVE_PERIODO, chave); } catch { /* ignora */ }
  desenharPeriodos();
  $("periodos").querySelector('[aria-checked="true"]').focus();
  carregar();
}
$("periodos").addEventListener("click", (e) => {
  const botao = e.target.closest("[data-periodo]");
  if (botao) trocarPeriodo(botao.dataset.periodo);
});
$("periodos").addEventListener("keydown", (e) => {
  if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
  e.preventDefault();
  const chaves = ["mes", "mesPassado", "dias90"];
  const i = chaves.indexOf(estado.periodo);
  trocarPeriodo(chaves[(i + (e.key === "ArrowRight" ? 1 : -1) + chaves.length) % chaves.length]);
});

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------
async function carregar() {
  const numero = ++estado.requisicao;
  const hoje = hojeIso();
  const { de, ate } = periodos(hoje)[estado.periodo];
  $("painel").hidden = false;
  $("painel").setAttribute("aria-busy", "true");
  try {
    const [dados, recentes] = await Promise.all([
      estado.repo.painel({ empresa: empresa(), de, ate, hoje }),
      estado.repo.listar({ empresa: empresa(), porPagina: 5 }),
    ]);
    if (numero !== estado.requisicao) return;
    $("erroGeral").hidden = true;
    desenhar(resumirPainel(dados), recentes.itens, { de, ate });
  } catch (erro) {
    if (numero === estado.requisicao) mostrarErroGeral(erro);
  } finally {
    if (numero === estado.requisicao) $("painel").setAttribute("aria-busy", "false");
  }
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
const indicador = (id, rotulo, valor, nota) => `
  <div class="indicador" id="${id}">
    <p class="indicador-rotulo">${rotulo}</p>
    <p class="indicador-valor num">${valor}</p>
    <p class="indicador-nota">${nota}</p>
  </div>`;

const barra = (proporcao) => `<span class="barra" aria-hidden="true"><span style="width:${Math.max(0, Math.min(1, proporcao)) * 100}%"></span></span>`;
const historico = (params) => `historico.html?${new URLSearchParams(params)}`;

function desenhar(p, recentes, { de, ate }) {
  $("indicadores").innerHTML = [
    indicador("indQuantidade", "Orçamentos", p.quantidade.toLocaleString("pt-BR"),
      p.emAberto ? `${plural(p.emAberto, "enviado aguardando", "enviados aguardando")} resposta` : "Nenhum enviado aguardando resposta"),
    indicador("indValor", "Valor orçado", R(p.valorOrcado), "Sem os cancelados. Não é faturamento."),
    indicador("indTaxa", "Taxa de aprovação", formatarTaxa(p.taxaAprovacao),
      p.decididos ? `${plural(p.status.find((s) => s.valor === "aprovado").quantidade, "aprovado", "aprovados")} de ${plural(p.decididos, "decidido", "decididos")} (aprovados + recusados)` : "Nenhum aprovado ou recusado no período"),
    indicador("indTicket", "Ticket médio dos aprovados", p.ticketMedio === null ? "—" : R(p.ticketMedio),
      p.ticketMedio === null ? "Nenhum aprovado no período" : `Média de ${plural(p.status.find((s) => s.valor === "aprovado").quantidade, "orçamento", "orçamentos")}`),
  ].join("");

  $("listaStatus").innerHTML = p.status.map((s) => `
    <li>
      <a class="linha-barra" href="${historico({ status: s.valor, de, ate })}" aria-label="${escapar(`${s.rotulo}: ${plural(s.quantidade, "orçamento", "orçamentos")}, ${R(s.total)}. Ver no histórico`)}">
        <span class="linha-barra-rotulo"><span class="selo ${classeStatus(s.valor)}">${s.rotulo}</span></span>
        ${barra(s.proporcao)}
        <span class="linha-barra-numero num">${s.quantidade}</span>
        <span class="linha-barra-valor num">${R(s.total)}</span>
      </a>
    </li>`).join("");

  const maior = Math.max(1, ...p.materiais.map((m) => m.orcamentos));
  $("listaMateriais").innerHTML = p.materiais.length ? p.materiais.map((m) => {
    const medida = m.unidade === "m2" ? `${formatarArea(m.areaMm2)} m²` : m.unidade === "ml" ? `${formatarMetros(m.metrosMm)} m` : plural(m.pecas, "unidade", "unidades");
    return `
    <li>
      <a class="linha-barra" href="${historico({ material: m.id, de, ate })}" aria-label="${escapar(`${m.nome}: ${plural(m.orcamentos, "orçamento", "orçamentos")}, ${medida}, material ${R(m.valor)}. Ver no histórico`)}">
        <span class="linha-barra-rotulo"><span class="linha-barra-nome">${escapar(m.nome)}</span><span class="linha-barra-detalhe">${medida} · material ${R(m.valor)}</span></span>
        ${barra(m.orcamentos / maior)}
        <span class="linha-barra-numero num">${m.orcamentos}</span>
      </a>
    </li>`;
  }).join("") : `<li class="lista-vazia">Nenhum material orçado no período.</li>`;

  $("listaVencendo").innerHTML = p.vencendo.length ? p.vencendo.map((v) => `
    <li><a href="orcamento-ver.html?id=${encodeURIComponent(v.id)}"><span class="num lista-numero">${escapar(v.numero)}</span><span class="lista-nome">${escapar(v.cliente)}</span></a>
      <span class="lista-detalhe">vence ${v.validade === hojeIso() ? "hoje" : `em ${formatarDataIso(v.validade)}`}</span><span class="num lista-valor">${R(v.total)}</span></li>`).join("")
    + (p.vencendoTotal > p.vencendo.length ? `<li class="lista-vazia">E mais ${p.vencendoTotal - p.vencendo.length}. Veja no Histórico.</li>` : "")
    : `<li class="lista-vazia">Nenhum enviado vence nos próximos 7 dias.</li>`;

  $("listaRecentes").innerHTML = recentes.length ? recentes.map((o) => `
    <li><a href="orcamento-ver.html?id=${encodeURIComponent(o.id)}"><span class="num lista-numero">${escapar(o.numero)}</span><span class="lista-nome">${escapar(o.clienteNome)}</span></a>
      <span class="lista-detalhe"><span class="selo ${classeStatus(o.status)}">${escapar(rotuloStatus(o.status))}</span> ${formatarDataIso(o.data)}</span><span class="num lista-valor">${R(o.totalCentavos)}</span></li>`).join("")
    : `<li class="lista-vazia">Nenhum orçamento salvo ainda. <a href="orcamento.html">Fazer o primeiro</a>.</li>`;
}

iniciar();
