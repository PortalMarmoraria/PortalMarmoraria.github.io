/**
 * Tela "Clientes": lista, pesquisa, cadastro, edição, desativação e exclusão.
 * O formulário é o componente reutilizável ui/dialogo-cliente.js (o mesmo que a
 * tela de orçamento vai usar para cadastrar um cliente sem sair dela).
 */
import { formatarDocumento, linkWhatsapp, tipoDocumento } from "../core/documentos.js";
import { obterCliente, empresasPermitidas } from "../dados/supabase.js";
import { exigir } from "../ui/acesso.js";
import { pode } from "../core/permissoes.js";
import { criarRepositorioClientes } from "../dados/clientes.js";
import { confirmar } from "../ui/dialogo.js";
import { criarDialogoCliente } from "../ui/dialogo-cliente.js";
import { criarSeletorEmpresa } from "../ui/seletor-empresa.js";
import { avisar } from "../ui/aviso.js";
import { escapar } from "../ui/formatos.js";

const POR_PAGINA = 25;
const $ = (id) => document.getElementById(id);
const el = {
  novo: $("novoCliente"), erroGeral: $("erroGeral"), busca: $("busca"), filtroStatus: $("filtroStatus"),
  contagem: $("contagem"), linhas: $("linhas"), tabela: document.querySelector(".tabela-clientes"),
  vazio: $("vazio"), vazioTitulo: $("vazioTitulo"), vazioTexto: $("vazioTexto"), vazioAcao: $("vazioAcao"),
  paginacao: $("paginacao"), paginaAtual: $("paginaAtual"), paginaAnterior: $("paginaAnterior"), paginaSeguinte: $("paginaSeguinte"),
};
const estado = { repo: null, seletor: null, dialogo: null, pagina: 1, total: 0, itens: [], requisicao: 0 };
const empresa = () => estado.seletor.atual;

function mostrarErroGeral(erro) {
  el.erroGeral.innerHTML = `<p></p><button type="button" class="botao botao-secundario botao-pequeno">Tentar novamente</button>`;
  el.erroGeral.querySelector("p").textContent = erro.message;
  el.erroGeral.querySelector("button").addEventListener("click", iniciar, { once: true });
  el.erroGeral.hidden = false;
  el.linhas.innerHTML = "";
  el.contagem.textContent = "";
}

async function iniciar() {
  el.erroGeral.hidden = true;
  mostrarCarregando();
  let empresas;
  try {
    estado.repo = criarRepositorioClientes(await obterCliente());
    estado.usuario = exigir("clientes.visualizar");
    if (!estado.usuario) return;
    empresas = await empresasPermitidas("clientes.visualizar");
  } catch (erro) {
    mostrarErroGeral(erro);
    return;
  }
  if (!empresas.length) {
    mostrarErroGeral(new Error("Seu usuário não tem acesso a nenhuma empresa."));
    return;
  }
  estado.seletor = criarSeletorEmpresa($("empresas"), empresas, { aoTrocar: () => { estado.pagina = 1; carregar(); } });
  estado.dialogo ??= criarDialogoCliente({ repo: estado.repo, empresa });
  el.novo.disabled = false;
  await carregar();
}

function mostrarCarregando() {
  el.tabela.setAttribute("aria-busy", "true");
  el.vazio.hidden = true;
  el.linhas.innerHTML = Array.from({ length: 4 }, () =>
    `<tr class="linha-esqueleto" aria-hidden="true"><td colspan="7"><span class="esqueleto"></span></td></tr>`).join("");
}

async function carregar() {
  const numero = ++estado.requisicao;
  mostrarCarregando();
  try {
    const { itens, total } = await estado.repo.listar({ empresa: empresa(), busca: el.busca.value, status: el.filtroStatus.value, pagina: estado.pagina, porPagina: POR_PAGINA });
    if (numero !== estado.requisicao) return;
    Object.assign(estado, { itens, total });
    el.erroGeral.hidden = true;
    desenharLista();
  } catch (erro) {
    if (numero === estado.requisicao) mostrarErroGeral(erro);
  } finally {
    if (numero === estado.requisicao) el.tabela.setAttribute("aria-busy", "false");
  }
}

const ICONES = {
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  desativar: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  reativar: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
  excluir: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
};
const botaoIcone = (acao, rotulo, id, extra = "") =>
  `<button type="button" class="botao botao-icone botao-pequeno ${extra}" data-acao="${acao}" data-id="${id}" aria-label="${escapar(rotulo)}" title="${escapar(rotulo)}">
     <svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[acao]}</svg></button>`;

function contatoHtml(c) {
  const partes = [];
  if (c.telefone) partes.push(`<span class="num">${escapar(c.telefone)}</span>`);
  const wa = linkWhatsapp(c.whatsapp);
  if (wa) partes.push(`<a href="${wa}" target="_blank" rel="noopener noreferrer" class="link-contato">WhatsApp <span class="num">${escapar(c.whatsapp)}</span></a>`);
  if (c.email) partes.push(`<a href="mailto:${escapar(c.email)}" class="link-contato">${escapar(c.email)}</a>`);
  return partes.length ? partes.join("") : `<span class="muted">—</span>`;
}

// Permissões da conta na empresa escolhida (o banco confere de novo).
const permite = (acao) => pode(estado.usuario, acao, { empresa: empresa() });

function linhaHtml(c) {
  const editar = permite("clientes.editar");
  const local = [c.cidade, c.uf].filter(Boolean).map(escapar).join(" / ");
  const endereco = [c.endereco, c.numero, c.bairro].filter(Boolean).map(escapar).join(", ");
  return `
    <tr class="${c.ativo ? "" : "inativo"}">
      <td data-rotulo="Cliente"><strong class="produto-nome">${escapar(c.nome)}</strong>${endereco ? `<span class="produto-detalhes">${endereco}</span>` : ""}</td>
      <td data-rotulo="CPF/CNPJ" class="data">${c.documento ? `${escapar(formatarDocumento(c.documento))} <span class="muted">${tipoDocumento(c.documento)}</span>` : "—"}</td>
      <td data-rotulo="Contato" class="contato">${contatoHtml(c)}</td>
      <td data-rotulo="Cidade">${local || "—"}</td>
      <td data-rotulo="Orçamentos" class="num">${c.totalOrcamentos}</td>
      <td data-rotulo="Situação"><span class="selo ${c.ativo ? "is-sucesso" : ""}">${c.ativo ? "Ativo" : "Inativo"}</span></td>
      <td class="acoes">
        ${editar ? botaoIcone("editar", `Editar ${c.nome}`, c.id) : ""}
        ${!editar ? "" : c.ativo ? botaoIcone("desativar", `Desativar ${c.nome}`, c.id) : botaoIcone("reativar", `Reativar ${c.nome}`, c.id)}
        ${permite("clientes.excluir") ? botaoIcone("excluir", `Excluir ${c.nome}`, c.id, "botao-icone-perigo") : ""}
      </td>
    </tr>`;
}

function desenharLista() {
  const { itens, total } = estado;
  const filtrando = el.busca.value.trim() || el.filtroStatus.value !== "ativos";
  el.contagem.textContent = total === 1 ? "1 cliente" : `${total.toLocaleString("pt-BR")} clientes`;
  el.novo.hidden = !permite("clientes.criar");
  el.linhas.innerHTML = itens.map(linhaHtml).join("");
  el.tabela.hidden = itens.length === 0;
  el.vazio.hidden = itens.length > 0;
  if (!itens.length) {
    el.vazioTitulo.textContent = filtrando ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado";
    el.vazioTexto.textContent = filtrando ? "Tente outro termo de pesquisa ou mude o filtro." : `Cadastre os clientes da ${empresa()} para usá-los nos orçamentos.`;
    el.vazioAcao.textContent = filtrando ? "Limpar filtros" : "Cadastrar cliente";
    el.vazioAcao.dataset.acao = filtrando ? "limpar" : "novo";
    el.vazioAcao.hidden = !filtrando && !permite("clientes.criar");
  }
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  el.paginacao.hidden = paginas <= 1;
  el.paginaAtual.textContent = `${estado.pagina} de ${paginas}`;
  el.paginaAnterior.disabled = estado.pagina <= 1;
  el.paginaSeguinte.disabled = estado.pagina >= paginas;
}

async function abrirFormulario(cliente = null) {
  const salvo = await estado.dialogo.abrir(cliente);
  if (salvo) await carregar();
}

el.linhas.addEventListener("click", (e) => {
  const botao = e.target.closest("[data-acao]");
  if (!botao) return;
  const c = estado.itens.find((x) => x.id === botao.dataset.id);
  if (!c) return;
  ({ editar: abrirFormulario, desativar: (x) => alterarStatus(x, false), reativar: (x) => alterarStatus(x, true), excluir })[botao.dataset.acao]?.(c);
});

let temporizador;
el.busca.addEventListener("input", () => {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { estado.pagina = 1; carregar(); }, 300);
});
el.filtroStatus.addEventListener("change", () => { estado.pagina = 1; carregar(); });
el.paginaAnterior.addEventListener("click", () => { estado.pagina -= 1; carregar(); });
el.paginaSeguinte.addEventListener("click", () => { estado.pagina += 1; carregar(); });
el.vazioAcao.addEventListener("click", () => {
  if (el.vazioAcao.dataset.acao === "limpar") {
    el.busca.value = "";
    el.filtroStatus.value = "ativos";
    estado.pagina = 1;
    carregar();
  } else abrirFormulario();
});
el.novo.addEventListener("click", () => abrirFormulario());

async function alterarStatus(c, ativo, { perguntar = true } = {}) {
  if (!ativo && perguntar) {
    const ok = await confirmar({
      titulo: `Desativar ${c.nome}?`,
      mensagem: "O cliente deixa de aparecer para novos orçamentos. Os orçamentos dele não mudam. Você pode reativá-lo quando quiser.",
      confirmar: "Desativar",
    });
    if (!ok) return;
  }
  try {
    await estado.repo.alterarStatus(c.id, ativo);
    avisar(`Cliente ${c.nome} ${ativo ? "reativado" : "desativado"}.`);
    await carregar();
  } catch (erro) {
    avisar(erro.message, "erro");
  }
}

async function excluir(c) {
  const ok = await confirmar({
    titulo: `Excluir ${c.nome}?`,
    mensagem: c.totalOrcamentos
      ? `Este cliente tem ${c.totalOrcamentos === 1 ? "1 orçamento" : `${c.totalOrcamentos} orçamentos`} e não pode ser excluído. Você pode desativá-lo.`
      : "O cliente será apagado definitivamente.",
    confirmar: c.totalOrcamentos ? "Desativar cliente" : "Excluir definitivamente",
    perigo: !c.totalOrcamentos,
  });
  if (!ok) return;
  if (c.totalOrcamentos) {
    await alterarStatus(c, false, { perguntar: false });
    return;
  }
  try {
    await estado.repo.excluir(c.id);
    avisar(`Cliente ${c.nome} excluído.`);
    await carregar();
  } catch (erro) {
    // Pode acontecer se alguém criou um orçamento para ele depois que a lista carregou.
    if (erro.tipo === "em_uso" && c.ativo) {
      const desativar = await confirmar({ titulo: "Não é possível excluir", mensagem: erro.message, confirmar: "Desativar cliente" });
      if (desativar) await alterarStatus(c, false, { perguntar: false });
    } else {
      avisar(erro.message, "erro");
    }
  }
}

iniciar();
