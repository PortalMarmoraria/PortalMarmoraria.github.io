/**
 * Tela "Fornecedores": lista, pesquisa, cadastro, edição, consulta dos preços
 * de compra, desativação e exclusão.
 */
import { validarFornecedor } from "../core/fornecedor.js";
import { formatarCnpj, linkWhatsapp } from "../core/documentos.js";
import { formatarReais } from "../core/dinheiro.js";
import { unidadeCurta } from "../core/produto.js";
import { obterCliente, empresasPermitidas, usuarioAtual } from "../dados/supabase.js";
import { pode } from "../core/permissoes.js";
import { exigir } from "../ui/acesso.js";
import { criarRepositorioFornecedores } from "../dados/fornecedores.js";
import { criarRepositorioPrecosFornecedor } from "../dados/precos-fornecedor.js";
import { prepararDialogo, confirmar } from "../ui/dialogo.js";
import { criarControleFormulario, comCarregamento } from "../ui/formulario.js";
import { criarSeletorEmpresa } from "../ui/seletor-empresa.js";
import { avisar } from "../ui/aviso.js";
import { escapar, formatarDataHora } from "../ui/formatos.js";

const POR_PAGINA = 25;
const CAMPOS = ["nome", "razao_social", "cnpj", "telefone", "whatsapp", "email", "cidade", "endereco", "observacoes"];
const $ = (id) => document.getElementById(id);

const el = {
  novo: $("novoFornecedor"), erroGeral: $("erroGeral"), busca: $("busca"), filtroStatus: $("filtroStatus"),
  contagem: $("contagem"), linhas: $("linhas"), tabela: document.querySelector(".tabela-fornecedores"),
  vazio: $("vazio"), vazioTitulo: $("vazioTitulo"), vazioTexto: $("vazioTexto"), vazioAcao: $("vazioAcao"),
  paginacao: $("paginacao"), paginaAtual: $("paginaAtual"), paginaAnterior: $("paginaAnterior"), paginaSeguinte: $("paginaSeguinte"),
  form: $("formFornecedor"), salvar: $("salvarFornecedor"), precosCorpo: $("precosCorpo"),
};

const estado = { fornecedores: null, precos: null, seletor: null, pagina: 1, total: 0, itens: [], editando: null, requisicao: 0 };
const formulario = criarControleFormulario(el.form, CAMPOS, { alertaId: "erroFormulario" });
const dialogoFornecedor = prepararDialogo($("dialogoFornecedor"));
const dialogoPrecos = prepararDialogo($("dialogoPrecos"));
const empresa = () => estado.seletor.atual;

// ---------------------------------------------------------------------------
// Início e lista
// ---------------------------------------------------------------------------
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
    const cliente = await obterCliente();
    if (!exigir("fornecedores.visualizar")) return;
    estado.fornecedores = criarRepositorioFornecedores(cliente);
    estado.precos = criarRepositorioPrecosFornecedor(cliente);
    empresas = await empresasPermitidas("fornecedores.visualizar");
  } catch (erro) {
    mostrarErroGeral(erro);
    return;
  }
  if (!empresas.length) {
    mostrarErroGeral(new Error("Seu usuário não tem acesso a nenhuma empresa."));
    return;
  }
  estado.seletor = criarSeletorEmpresa($("empresas"), empresas, { aoTrocar: () => { estado.pagina = 1; carregar(); } });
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
    const { itens, total } = await estado.fornecedores.listar({
      empresa: empresa(), busca: el.busca.value, status: el.filtroStatus.value, pagina: estado.pagina, porPagina: POR_PAGINA,
    });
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
  precos: '<path d="M4 7.5 12 3.5l8 4v9l-8 4-8-4z"/><path d="M8 9.5c2 1.4 3 3.2 3.4 6.4M14.5 8.5c-.6 1.6-.4 3.1.6 4.6"/>',
  desativar: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  reativar: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
  excluir: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
};
const botaoIcone = (acao, rotulo, id, extra = "") =>
  `<button type="button" class="botao botao-icone botao-pequeno ${extra}" data-acao="${acao}" data-id="${id}" aria-label="${escapar(rotulo)}" title="${escapar(rotulo)}">
     <svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[acao]}</svg></button>`;

function contatoHtml(f) {
  const partes = [];
  if (f.telefone) partes.push(`<span class="num">${escapar(f.telefone)}</span>`);
  const wa = linkWhatsapp(f.whatsapp);
  if (wa) partes.push(`<a href="${wa}" target="_blank" rel="noopener noreferrer" class="link-contato">WhatsApp <span class="num">${escapar(f.whatsapp)}</span></a>`);
  if (f.email) partes.push(`<a href="mailto:${escapar(f.email)}" class="link-contato">${escapar(f.email)}</a>`);
  return partes.length ? partes.join("") : `<span class="muted">—</span>`;
}

// Permissões da conta na empresa escolhida (o banco confere de novo).
const permite = (acao) => pode(usuarioAtual(), acao, { empresa: estado.seletor?.atual });

function linhaHtml(f) {
  const editar = permite("fornecedores.editar");
  return `
    <tr class="${f.ativo ? "" : "inativo"}">
      <td data-rotulo="Fornecedor"><strong class="produto-nome">${escapar(f.nome)}</strong>${f.razao_social ? `<span class="produto-detalhes">${escapar(f.razao_social)}</span>` : ""}</td>
      <td data-rotulo="CNPJ" class="data">${f.cnpj ? escapar(formatarCnpj(f.cnpj)) : "—"}</td>
      <td data-rotulo="Contato" class="contato">${contatoHtml(f)}</td>
      <td data-rotulo="Cidade">${f.cidade ? escapar(f.cidade) : "—"}</td>
      <td data-rotulo="Preços" class="num">${f.totalPrecos}</td>
      <td data-rotulo="Situação"><span class="selo ${f.ativo ? "is-sucesso" : ""}">${f.ativo ? "Ativo" : "Inativo"}</span></td>
      <td class="acoes">
        ${editar ? botaoIcone("editar", `Editar ${f.nome}`, f.id) : ""}
        ${permite("precos.visualizar") ? botaoIcone("precos", `Produtos e preços de ${f.nome}`, f.id) : ""}
        ${!editar ? "" : f.ativo ? botaoIcone("desativar", `Desativar ${f.nome}`, f.id) : botaoIcone("reativar", `Reativar ${f.nome}`, f.id)}
        ${permite("fornecedores.excluir") ? botaoIcone("excluir", `Excluir ${f.nome}`, f.id, "botao-icone-perigo") : ""}
      </td>
    </tr>`;
}

function desenharLista() {
  const { itens, total } = estado;
  const filtrando = el.busca.value.trim() || el.filtroStatus.value !== "ativos";
  el.contagem.textContent = total === 1 ? "1 fornecedor" : `${total.toLocaleString("pt-BR")} fornecedores`;
  el.novo.hidden = !permite("fornecedores.criar");
  el.linhas.innerHTML = itens.map(linhaHtml).join("");
  el.tabela.hidden = itens.length === 0;
  el.vazio.hidden = itens.length > 0;
  if (!itens.length) {
    el.vazioTitulo.textContent = filtrando ? "Nenhum fornecedor encontrado" : "Nenhum fornecedor cadastrado";
    el.vazioTexto.textContent = filtrando ? "Tente outro termo de pesquisa ou mude o filtro." : `Cadastre os fornecedores da ${empresa()} para comparar preços de compra.`;
    el.vazioAcao.textContent = filtrando ? "Limpar filtros" : "Cadastrar fornecedor";
    el.vazioAcao.dataset.acao = filtrando ? "limpar" : "novo";
    el.vazioAcao.hidden = !filtrando && !permite("fornecedores.criar");
  }
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  el.paginacao.hidden = paginas <= 1;
  el.paginaAtual.textContent = `${estado.pagina} de ${paginas}`;
  el.paginaAnterior.disabled = estado.pagina <= 1;
  el.paginaSeguinte.disabled = estado.pagina >= paginas;
}

el.linhas.addEventListener("click", (e) => {
  const botao = e.target.closest("[data-acao]");
  if (!botao) return;
  const f = estado.itens.find((x) => x.id === botao.dataset.id);
  if (!f) return;
  ({ editar: abrirEdicao, precos: abrirPrecos, desativar: (x) => alterarStatus(x, false), reativar: (x) => alterarStatus(x, true), excluir })[botao.dataset.acao]?.(f);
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
  } else abrirNovo();
});
el.novo.addEventListener("click", abrirNovo);

// ---------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------
function preencher(f) {
  el.form.reset();
  formulario.limparErros();
  formulario.preencher(f ? { ...f, cnpj: f.cnpj ? formatarCnpj(f.cnpj) : "" } : null);
  $("metadados").hidden = !f;
  if (f) {
    $("metaCriado").textContent = formatarDataHora(f.criado_em);
    $("metaAlterado").textContent = formatarDataHora(f.atualizado_em);
    $("metaSituacao").textContent = f.ativo ? "Ativo" : "Inativo";
  }
}

function abrirNovo() {
  estado.editando = null;
  $("dialogoFornecedorTitulo").textContent = "Novo fornecedor";
  $("dialogoFornecedorSubtitulo").textContent = `Empresa ${empresa()}`;
  el.salvar.textContent = "Cadastrar fornecedor";
  preencher(null);
  dialogoFornecedor.abrir();
  formulario.campo("nome").focus();
}

function abrirEdicao(f) {
  estado.editando = f;
  $("dialogoFornecedorTitulo").textContent = "Editar fornecedor";
  $("dialogoFornecedorSubtitulo").textContent = f.nome;
  el.salvar.textContent = "Salvar alterações";
  preencher(f);
  dialogoFornecedor.abrir();
  formulario.campo("nome").focus();
}

// CNPJ formatado ao sair do campo
formulario.campo("cnpj").addEventListener("blur", () => {
  const c = formulario.campo("cnpj");
  if (c.value.replace(/\D/g, "").length === 14) c.value = formatarCnpj(c.value);
});

el.form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  formulario.limparErros();
  const { valido, erros, fornecedor } = validarFornecedor(formulario.ler());
  if (!valido) {
    formulario.mostrarErros(erros);
    return;
  }
  try {
    await comCarregamento(el.salvar, async () => {
      if (estado.editando) {
        await estado.fornecedores.atualizar(estado.editando.id, fornecedor, { atualizadoEm: estado.editando.atualizado_em });
        avisar(`Fornecedor ${fornecedor.nome} atualizado.`);
      } else {
        await estado.fornecedores.criar(empresa(), fornecedor);
        avisar(`Fornecedor ${fornecedor.nome} cadastrado.`);
      }
    });
    dialogoFornecedor.fechar("salvo");
    await carregar();
  } catch (erro) {
    formulario.mostrarErroDados(erro);
  }
});

// ---------------------------------------------------------------------------
// Preços de compra (consulta), status e exclusão
// ---------------------------------------------------------------------------
async function abrirPrecos(f) {
  $("dialogoPrecosSubtitulo").textContent = f.nome;
  el.precosCorpo.setAttribute("aria-busy", "true");
  el.precosCorpo.innerHTML = `<p class="muted">Carregando…</p>`;
  dialogoPrecos.abrir();
  try {
    const lista = await estado.precos.listarPorFornecedor(f.id);
    el.precosCorpo.innerHTML = lista.length ? `
      <div class="tabela-rolagem">
        <table class="tabela tabela-compacta">
          <thead><tr><th scope="col">Código</th><th scope="col">Produto</th><th scope="col" class="num">Preço de compra</th><th scope="col">Atualizado em</th></tr></thead>
          <tbody>${lista.map((p) => `
            <tr class="${p.produtoAtivo ? "" : "inativo"}">
              <td data-rotulo="Código" class="data">${escapar(p.produtoCodigo)}</td>
              <td data-rotulo="Produto">${escapar(p.produtoNome)}${p.produtoAtivo ? "" : ' <span class="selo">Inativo</span>'}</td>
              <td data-rotulo="Preço de compra" class="num destaque">${formatarReais(p.compraCentavos)} <span class="muted">/ ${unidadeCurta(p.produtoUnidade)}</span></td>
              <td data-rotulo="Atualizado em" class="data">${formatarDataHora(p.atualizado_em)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
      <p class="nota">Para cadastrar ou alterar preços de compra, abra o produto em Produtos → Fornecedores e preços.</p>`
      : `<p class="muted">Nenhum preço de compra cadastrado para este fornecedor. Os preços são lançados em Produtos → Fornecedores e preços.</p>`;
  } catch (erro) {
    el.precosCorpo.innerHTML = `<div class="alerta alerta-erro" role="alert"></div>`;
    el.precosCorpo.firstElementChild.textContent = erro.message;
  } finally {
    el.precosCorpo.setAttribute("aria-busy", "false");
  }
}

async function alterarStatus(f, ativo, { perguntar = true } = {}) {
  if (!ativo && perguntar) {
    const ok = await confirmar({
      titulo: `Desativar ${f.nome}?`,
      mensagem: "O fornecedor deixa de aparecer para novos preços. Os preços já cadastrados e o custo dos produtos não mudam. Você pode reativá-lo quando quiser.",
      confirmar: "Desativar",
    });
    if (!ok) return;
  }
  try {
    await estado.fornecedores.alterarStatus(f.id, ativo);
    avisar(`Fornecedor ${f.nome} ${ativo ? "reativado" : "desativado"}.`);
    await carregar();
  } catch (erro) {
    avisar(erro.message, "erro");
  }
}

async function excluir(f) {
  const precos = f.totalPrecos === 1 ? "o preço de compra cadastrado para ele" : `os ${f.totalPrecos} preços de compra cadastrados para ele`;
  const ok = await confirmar({
    titulo: `Excluir ${f.nome}?`,
    mensagem: f.totalPrecos
      ? `O fornecedor e ${precos} serão apagados definitivamente. Se preferir manter o histórico, desative em vez de excluir.`
      : "O fornecedor será apagado definitivamente.",
    confirmar: "Excluir definitivamente",
    perigo: true,
  });
  if (!ok) return;
  try {
    await estado.fornecedores.excluir(f.id);
    avisar(`Fornecedor ${f.nome} excluído.`);
    await carregar();
  } catch (erro) {
    if (erro.tipo === "em_uso" && f.ativo) {
      const desativar = await confirmar({ titulo: "Não é possível excluir", mensagem: erro.message, confirmar: "Desativar fornecedor" });
      if (desativar) await alterarStatus(f, false, { perguntar: false });
    } else {
      avisar(erro.message, "erro");
    }
  }
}

iniciar();
