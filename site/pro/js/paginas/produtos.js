/**
 * Tela "Produtos": lista, pesquisa, cadastro, edição, histórico de preços,
 * desativação e exclusão.
 *
 * Camadas usadas:
 *   core/   validação, dinheiro, markup e margem   (regras puras)
 *   dados/  repositório de produtos e conexão     (Supabase)
 *   ui/     diálogos, avisos e formatação         (interface)
 */
import { CATEGORIAS, UNIDADES, rotuloCategoria, unidadeCurta, validarProduto } from "../core/produto.js";
import { formatarReais, formatarPercentual, lerReais, markup, margem } from "../core/dinheiro.js";
import { obterCliente, empresasPermitidas, usuarioAtual } from "../dados/supabase.js";
import { pode } from "../core/permissoes.js";
import { exigir } from "../ui/acesso.js";
import { criarRepositorioProdutos } from "../dados/produtos.js";
import { criarRepositorioFornecedores } from "../dados/fornecedores.js";
import { criarRepositorioPrecosFornecedor } from "../dados/precos-fornecedor.js";
import { compararPrecos } from "../core/comparacao-precos.js";
import { prepararDialogo, confirmar } from "../ui/dialogo.js";
import { criarControleFormulario, comCarregamento } from "../ui/formulario.js";
import { criarSeletorEmpresa } from "../ui/seletor-empresa.js";
import { avisar } from "../ui/aviso.js";
import { escapar, formatarDataHora } from "../ui/formatos.js";

const POR_PAGINA = 25;

const $ = (id) => document.getElementById(id);
const el = {
  novo: $("novoProduto"),
  erroGeral: $("erroGeral"),
  busca: $("busca"),
  filtroCategoria: $("filtroCategoria"),
  filtroStatus: $("filtroStatus"),
  contagem: $("contagem"),
  linhas: $("linhas"),
  tabela: document.querySelector(".tabela-produtos"),
  vazio: $("vazio"),
  vazioTitulo: $("vazioTitulo"),
  vazioTexto: $("vazioTexto"),
  vazioAcao: $("vazioAcao"),
  paginacao: $("paginacao"),
  paginaAtual: $("paginaAtual"),
  paginaAnterior: $("paginaAnterior"),
  paginaSeguinte: $("paginaSeguinte"),
  form: $("formProduto"),
  formTitulo: $("dialogoProdutoTitulo"),
  formSubtitulo: $("dialogoProdutoSubtitulo"),
  salvar: $("salvarProduto"),
  indicadorMarkup: $("indicadorMarkup"),
  indicadorMargem: $("indicadorMargem"),
  metadados: $("metadados"),
  historicoCorpo: $("historicoCorpo"),
  historicoSubtitulo: $("dialogoHistoricoSubtitulo"),
};

const estado = {
  repo: null,
  fornecedores: null,  // repositório de fornecedores
  precos: null,        // repositório de preços de compra
  seletor: null,       // seletor de empresa
  pagina: 1,
  total: 0,
  itens: [],
  editando: null,      // produto aberto no formulário (null = novo)
  requisicao: 0,       // descarta respostas antigas quando o usuário digita rápido
};

const CAMPOS = ["codigo", "nome", "categoria", "unidade", "espessura_mm", "cor", "descricao", "preco_custo", "preco_venda", "observacoes"];

const dialogoProduto = prepararDialogo($("dialogoProduto"));
const dialogoHistorico = prepararDialogo($("dialogoHistorico"));
const dialogoFornecedores = prepararDialogo($("dialogoFornecedores"), { aoFechar: () => { if (estado.precosAlterados) carregar(); } });
const formulario = criarControleFormulario($("formProduto"), CAMPOS, { alertaId: "erroFormulario" });
const empresaAtual = () => estado.seletor.atual;
// Permissões da conta na empresa escolhida (o banco confere de novo).
const permite = (acao, empresa = empresaAtual()) => pode(usuarioAtual(), acao, { empresa });
const verCusto = (empresa = empresaAtual()) => permite("produtos.visualizar_custos", empresa);

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------
function preencherOpcoes() {
  const opcoes = (lista) => lista.map((o) => `<option value="${o.valor}">${escapar(o.rotulo)}</option>`).join("");
  el.filtroCategoria.insertAdjacentHTML("beforeend", opcoes(CATEGORIAS));
  $("categoria").innerHTML = `<option value="">Escolha…</option>${opcoes(CATEGORIAS)}`;
  $("unidade").innerHTML = UNIDADES.map((u) => `<option value="${u.valor}">${escapar(u.rotulo)} (${u.curto})</option>`).join("");
}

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
  try {
    const cliente = await obterCliente();
    if (!exigir("produtos.visualizar")) return;
    estado.repo = criarRepositorioProdutos(cliente, { comCusto: (empresa) => verCusto(empresa) });
    estado.fornecedores = criarRepositorioFornecedores(cliente);
    estado.precos = criarRepositorioPrecosFornecedor(cliente);
    estado.empresas = await empresasPermitidas("produtos.visualizar");
  } catch (erro) {
    mostrarErroGeral(erro);
    return;
  }

  if (!estado.empresas.length) {
    mostrarErroGeral(new Error("Seu usuário não tem acesso a nenhuma empresa."));
    return;
  }

  estado.seletor = criarSeletorEmpresa($("empresas"), estado.empresas, { aoTrocar: () => { estado.pagina = 1; carregar(); } });
  el.novo.disabled = false;
  await carregar();
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------
function mostrarCarregando() {
  el.tabela.setAttribute("aria-busy", "true");
  el.vazio.hidden = true;
  el.linhas.innerHTML = Array.from({ length: 5 }, () =>
    `<tr class="linha-esqueleto" aria-hidden="true"><td colspan="9"><span class="esqueleto"></span></td></tr>`).join("");
}

async function carregar() {
  const numero = ++estado.requisicao;
  mostrarCarregando();
  try {
    const { itens, total } = await estado.repo.listar({
      empresa: empresaAtual(),
      busca: el.busca.value,
      categoria: el.filtroCategoria.value,
      status: el.filtroStatus.value,
      pagina: estado.pagina,
      porPagina: POR_PAGINA,
    });
    if (numero !== estado.requisicao) return; // chegou uma resposta mais nova
    estado.itens = itens;
    estado.total = total;
    el.erroGeral.hidden = true;
    desenharLista();
  } catch (erro) {
    if (numero === estado.requisicao) mostrarErroGeral(erro);
  } finally {
    if (numero === estado.requisicao) el.tabela.setAttribute("aria-busy", "false");
  }
}

function desenharLista() {
  const { itens, total } = estado;
  const filtrando = el.busca.value.trim() || el.filtroCategoria.value || el.filtroStatus.value !== "ativos";

  el.contagem.textContent = total === 1 ? "1 produto" : `${total.toLocaleString("pt-BR")} produtos`;
  // Colunas de custo e botão "Novo" conforme as permissões na empresa escolhida.
  document.querySelectorAll(".col-custo").forEach((th) => { th.hidden = !verCusto(); });
  el.novo.hidden = !permite("produtos.criar");
  el.linhas.innerHTML = itens.map(linhaHtml).join("");
  el.tabela.hidden = itens.length === 0;

  el.vazio.hidden = itens.length > 0;
  if (!itens.length) {
    el.vazioTitulo.textContent = filtrando ? "Nenhum produto encontrado" : "Nenhum produto cadastrado";
    el.vazioTexto.textContent = filtrando
      ? "Tente outro termo de pesquisa ou mude os filtros."
      : `Cadastre a primeira pedra da ${empresaAtual()} com o preço de custo e de venda.`;
    el.vazioAcao.textContent = filtrando ? "Limpar filtros" : "Cadastrar produto";
    el.vazioAcao.dataset.acao = filtrando ? "limpar" : "novo";
    el.vazioAcao.hidden = !filtrando && !permite("produtos.criar");
  }

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  el.paginacao.hidden = paginas <= 1;
  el.paginaAtual.textContent = `${estado.pagina} de ${paginas}`;
  el.paginaAnterior.disabled = estado.pagina <= 1;
  el.paginaSeguinte.disabled = estado.pagina >= paginas;
}

const ICONES = {
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  historico: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 4v4h4"/><path d="M12 7.5V12l3 2"/>',
  desativar: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  reativar: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
  excluir: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  fornecedores: '<path d="M3 6.5h11v9H3zM14 9.5h3.5l3 3v3H14"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
};
const botaoIcone = (acao, rotulo, id, extra = "") =>
  `<button type="button" class="botao botao-icone botao-pequeno ${extra}" data-acao="${acao}" data-id="${id}" aria-label="${escapar(rotulo)}" title="${escapar(rotulo)}">
     <svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[acao]}</svg></button>`;

function linhaHtml(p) {
  const custo = verCusto();
  const editar = permite("produtos.editar");
  const excluir = permite("produtos.excluir");
  const precos = permite("precos.visualizar");
  const detalhes = [p.cor, p.espessura_mm ? `${String(p.espessura_mm).replace(".", ",")} mm` : null, `por ${unidadeCurta(p.unidade)}`]
    .filter(Boolean).map(escapar).join(" · ");
  const nome = escapar(p.nome);
  return `
    <tr class="${p.ativo ? "" : "inativo"}">
      <td data-rotulo="Código"><span class="codigo num">${escapar(p.codigo)}</span></td>
      <td data-rotulo="Produto"><strong class="produto-nome">${nome}</strong><span class="produto-detalhes">${detalhes}</span></td>
      <td data-rotulo="Categoria">${escapar(rotuloCategoria(p.categoria))}</td>
      ${custo ? `<td data-rotulo="Custo" class="num">${formatarReais(p.custoCentavos)}${p.custoDoFornecedor ? `<span class="custo-origem" title="Custo vindo do fornecedor principal">${escapar(p.fornecedorPrincipalNome)}</span>` : ""}</td>` : ""}
      <td data-rotulo="Venda" class="num destaque">${formatarReais(p.vendaCentavos)}</td>
      ${custo ? `<td data-rotulo="Markup" class="num">${formatarPercentual(p.markup)}</td>
      <td data-rotulo="Margem" class="num">${formatarPercentual(p.margem)}</td>` : ""}
      <td data-rotulo="Situação"><span class="selo ${p.ativo ? "is-sucesso" : ""}">${p.ativo ? "Ativo" : "Inativo"}</span></td>
      <td class="acoes">
        ${editar ? botaoIcone("editar", `Editar ${p.nome}`, p.id) : ""}
        ${precos && custo ? botaoIcone("fornecedores", `Fornecedores e preços de compra de ${p.nome}`, p.id) : ""}
        ${precos ? botaoIcone("historico", `Histórico de preços de ${p.nome}`, p.id) : ""}
        ${!editar ? "" : p.ativo ? botaoIcone("desativar", `Desativar ${p.nome}`, p.id) : botaoIcone("reativar", `Reativar ${p.nome}`, p.id)}
        ${excluir ? botaoIcone("excluir", `Excluir ${p.nome}`, p.id, "botao-icone-perigo") : ""}
      </td>
    </tr>`;
}

el.linhas.addEventListener("click", (e) => {
  const botao = e.target.closest("[data-acao]");
  if (!botao) return;
  const produto = estado.itens.find((p) => p.id === botao.dataset.id);
  if (!produto) return;
  const acoes = { editar: abrirEdicao, fornecedores: abrirFornecedores, historico: abrirHistorico, desativar: (p) => alterarStatus(p, false), reativar: (p) => alterarStatus(p, true), excluir };
  acoes[botao.dataset.acao]?.(produto);
});

let temporizadorBusca;
el.busca.addEventListener("input", () => {
  clearTimeout(temporizadorBusca);
  temporizadorBusca = setTimeout(() => { estado.pagina = 1; carregar(); }, 300);
});
for (const filtro of [el.filtroCategoria, el.filtroStatus]) {
  filtro.addEventListener("change", () => { estado.pagina = 1; carregar(); });
}
el.paginaAnterior.addEventListener("click", () => { estado.pagina -= 1; carregar(); });
el.paginaSeguinte.addEventListener("click", () => { estado.pagina += 1; carregar(); });
el.vazioAcao.addEventListener("click", () => {
  if (el.vazioAcao.dataset.acao === "limpar") {
    el.busca.value = "";
    el.filtroCategoria.value = "";
    el.filtroStatus.value = "ativos";
    estado.pagina = 1;
    carregar();
  } else {
    abrirNovo();
  }
});
el.novo.addEventListener("click", abrirNovo);

// ---------------------------------------------------------------------------
// Formulário
// ---------------------------------------------------------------------------
const campo = (nome) => el.form.elements[nome];
const reaisParaCampo = (centavos) => (centavos === null ? "" : formatarReais(centavos, { simbolo: false }));

function atualizarIndicadores() {
  const custo = lerReais(campo("preco_custo").value);
  const venda = lerReais(campo("preco_venda").value);
  const validos = custo !== null && venda !== null && custo >= 0 && venda >= 0;
  el.indicadorMarkup.textContent = validos ? formatarPercentual(markup(custo, venda)) : "—";
  el.indicadorMargem.textContent = validos ? formatarPercentual(margem(custo, venda)) : "—";
  el.indicadorMargem.classList.toggle("negativo", validos && venda < custo);

  // Em edição, mostra o valor anterior quando o preço for alterado.
  for (const [nome, chave] of [["preco_custo", "custoCentavos"], ["preco_venda", "vendaCentavos"]]) {
    const anterior = $(`${nome}Anterior`);
    const atual = lerReais(campo(nome).value);
    const original = estado.editando?.[chave];
    anterior.textContent = estado.editando && atual !== null && atual !== original
      ? `Antes: ${formatarReais(original)}. A alteração será registrada no histórico.` : "";
  }
}

for (const nome of ["preco_custo", "preco_venda"]) {
  campo(nome).addEventListener("input", atualizarIndicadores);
  // Ao sair do campo, mostra o valor no formato brasileiro (1.234,56).
  campo(nome).addEventListener("blur", () => {
    const centavos = lerReais(campo(nome).value);
    if (centavos !== null && centavos >= 0) campo(nome).value = reaisParaCampo(centavos);
  });
}
campo("codigo").addEventListener("blur", () => { campo("codigo").value = campo("codigo").value.trim().toUpperCase(); });

function preencherFormulario(p) {
  el.form.reset();
  formulario.limparErros();
  campo("codigo").value = p?.codigo ?? "";
  campo("nome").value = p?.nome ?? "";
  campo("categoria").value = p?.categoria ?? "";
  campo("unidade").value = p?.unidade ?? "m2";
  campo("espessura_mm").value = p?.espessura_mm ? String(p.espessura_mm).replace(".", ",") : "";
  campo("cor").value = p?.cor ?? "";
  campo("descricao").value = p?.descricao ?? "";
  campo("preco_custo").value = p ? reaisParaCampo(p.custoCentavos) : "";
  campo("preco_venda").value = p ? reaisParaCampo(p.vendaCentavos) : "";
  campo("observacoes").value = p?.observacoes ?? "";

  // Sem "Ver custos": o custo não aparece nem é gravado (o banco também ignora).
  const custoVisivel = verCusto();
  $("campoCusto").hidden = !custoVisivel;
  $("indicadoresPreco").hidden = !custoVisivel;
  if (!custoVisivel) campo("preco_custo").value = "0,00";
  // Custo vindo do fornecedor principal: não se edita aqui.
  const doFornecedor = Boolean(p?.custoDoFornecedor);
  campo("preco_custo").readOnly = doFornecedor;
  $("preco_custoOrigem").textContent = doFornecedor
    ? `Vem do fornecedor principal (${p.fornecedorPrincipalNome}). Para mudar, use "Fornecedores e preços".`
    : "";

  el.metadados.hidden = !p;
  if (p) {
    $("metaCriado").textContent = formatarDataHora(p.criado_em);
    $("metaAlterado").textContent = formatarDataHora(p.atualizado_em);
    $("metaSituacao").textContent = p.ativo ? "Ativo" : "Inativo";
  }
  atualizarIndicadores();
}

function abrirNovo() {
  estado.editando = null;
  el.formTitulo.textContent = "Novo produto";
  el.formSubtitulo.textContent = `Empresa ${empresaAtual()}`;
  el.salvar.textContent = "Cadastrar produto";
  preencherFormulario(null);
  dialogoProduto.abrir();
  campo("codigo").focus();
}

function abrirEdicao(produto) {
  estado.editando = produto;
  el.formTitulo.textContent = "Editar produto";
  el.formSubtitulo.textContent = `${produto.codigo} · ${produto.nome}`;
  el.salvar.textContent = "Salvar alterações";
  preencherFormulario(produto);
  dialogoProduto.abrir();
  campo("nome").focus();
}

el.form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  formulario.limparErros();
  const { valido, erros, produto } = validarProduto(formulario.ler());
  if (!valido) {
    formulario.mostrarErros(erros);
    return;
  }
  try {
    await comCarregamento(el.salvar, async () => {
      if (estado.editando) {
        await estado.repo.atualizar(estado.editando.id, produto, { atualizadoEm: estado.editando.atualizado_em });
        avisar(`Produto ${produto.codigo} atualizado.`);
      } else {
        await estado.repo.criar(empresaAtual(), produto);
        avisar(`Produto ${produto.codigo} cadastrado.`);
      }
    });
    dialogoProduto.fechar("salvo");
    await carregar();
  } catch (erro) {
    formulario.mostrarErroDados(erro);
  }
});

// ---------------------------------------------------------------------------
// Histórico, status e exclusão
// ---------------------------------------------------------------------------
const ORIGENS = { cadastro: "Cadastro", edicao: "Edição", fornecedor: "Fornecedor" };

function variacao(anterior, novo) {
  if (!anterior) return "";
  const pct = Math.round(((novo - anterior) * 10000) / anterior);
  const classe = pct > 0 ? "sobe" : pct < 0 ? "desce" : "";
  return `<span class="variacao ${classe}">${pct > 0 ? "+" : ""}${formatarPercentual(pct)}</span>`;
}

async function abrirHistorico(produto) {
  el.historicoSubtitulo.textContent = `${produto.codigo} · ${produto.nome}`;
  el.historicoCorpo.setAttribute("aria-busy", "true");
  el.historicoCorpo.innerHTML = `<p class="muted">Carregando…</p>`;
  dialogoHistorico.abrir();
  try {
    const registros = await estado.repo.historico(produto.id);
    el.historicoCorpo.innerHTML = registros.length ? `
      <div class="tabela-rolagem">
        <table class="tabela tabela-compacta">
          <thead><tr><th scope="col">Data</th><th scope="col">Preço</th><th scope="col" class="num">Anterior</th><th scope="col" class="num">Novo</th><th scope="col" class="num">Variação</th><th scope="col">Origem</th></tr></thead>
          <tbody>${registros.map((h) => `
            <tr>
              <td data-rotulo="Data" class="data">${formatarDataHora(h.alterado_em)}</td>
              <td data-rotulo="Preço">${h.campo === "custo" ? "Custo" : "Venda"}</td>
              <td data-rotulo="Anterior" class="num">${h.anteriorCentavos === null ? "—" : formatarReais(h.anteriorCentavos)}</td>
              <td data-rotulo="Novo" class="num destaque">${formatarReais(h.novoCentavos)}</td>
              <td data-rotulo="Variação" class="num">${variacao(h.anteriorCentavos, h.novoCentavos) || "—"}</td>
              <td data-rotulo="Origem">${ORIGENS[h.origem] ?? escapar(h.origem)}</td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>` : `<p class="muted">Nenhum registro.</p>`;
  } catch (erro) {
    el.historicoCorpo.innerHTML = `<div class="alerta alerta-erro" role="alert"></div>`;
    el.historicoCorpo.firstElementChild.textContent = erro.message;
  } finally {
    el.historicoCorpo.setAttribute("aria-busy", "false");
  }
}

async function alterarStatus(produto, ativo, { perguntar = true } = {}) {
  if (!ativo && perguntar) {
    const ok = await confirmar({
      titulo: `Desativar ${produto.codigo}?`,
      mensagem: "O produto deixa de aparecer em novos orçamentos. Orçamentos já feitos não mudam. Você pode reativá-lo quando quiser.",
      confirmar: "Desativar",
    });
    if (!ok) return;
  }
  try {
    await estado.repo.alterarStatus(produto.id, ativo);
    avisar(`Produto ${produto.codigo} ${ativo ? "reativado" : "desativado"}.`);
    await carregar();
  } catch (erro) {
    avisar(erro.message, "erro");
  }
}

async function excluir(produto) {
  const ok = await confirmar({
    titulo: `Excluir ${produto.codigo}?`,
    mensagem: `"${produto.nome}" e o histórico de preços dele serão apagados definitivamente. Produtos já usados em orçamentos não podem ser excluídos, apenas desativados.`,
    confirmar: "Excluir definitivamente",
    perigo: true,
  });
  if (!ok) return;
  try {
    await estado.repo.excluir(produto.id);
    avisar(`Produto ${produto.codigo} excluído.`);
    await carregar();
  } catch (erro) {
    if (erro.tipo === "em_uso" && produto.ativo) {
      const desativar = await confirmar({ titulo: "Não é possível excluir", mensagem: erro.message, confirmar: "Desativar produto" });
      if (desativar) await alterarStatus(produto, false, { perguntar: false });
    } else {
      avisar(erro.message, "erro");
    }
  }
}

// ---------------------------------------------------------------------------
// Fornecedores e preços de compra do produto
// ---------------------------------------------------------------------------
const forn = {
  produto: null,
  corpo: $("fornecedoresCorpo"),
  form: $("formPrecoFornecedor"),
  select: $("precoFornecedor"),
  valor: $("precoCompra"),
  erro: $("precoCompraErro"),
  salvar: $("salvarPrecoFornecedor"),
  resumo: $("custoResumo"),
  manual: $("voltarCustoManual"),
};

function desenharResumoCusto() {
  const p = forn.produto;
  forn.resumo.innerHTML = p.custoDoFornecedor
    ? `Custo atual: <strong class="num">${formatarReais(p.custoCentavos)}</strong>, do fornecedor principal <strong></strong>.`
    : `Custo atual: <strong class="num">${formatarReais(p.custoCentavos)}</strong>, digitado manualmente.`;
  if (p.custoDoFornecedor) forn.resumo.querySelectorAll("strong")[1].textContent = p.fornecedorPrincipalNome;
  forn.manual.hidden = !p.custoDoFornecedor;
}

async function carregarPrecos() {
  forn.corpo.setAttribute("aria-busy", "true");
  try {
    const [precos, ativos] = await Promise.all([
      estado.precos.listarPorProduto(forn.produto.id),
      estado.fornecedores.listarAtivos(empresaAtual()),
    ]);
    const comparacao = compararPrecos(precos);
    const unidade = unidadeCurta(forn.produto.unidade);
    forn.corpo.innerHTML = comparacao.length ? `
      <div class="tabela-rolagem">
        <table class="tabela tabela-compacta tabela-comparacao">
          <thead><tr><th scope="col">Fornecedor</th><th scope="col" class="num">Preço de compra</th><th scope="col" class="num">Acima do menor</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
          <tbody>${comparacao.map((c) => {
            const principal = forn.produto.custoDoFornecedor && forn.produto.fornecedor_principal_id === c.fornecedor_id;
            const selos = [
              c.menor ? '<span class="selo is-destaque">Menor preço</span>' : "",
              principal ? '<span class="selo is-info">Origem do custo</span>' : "",
              c.ativo === false ? '<span class="selo">Fornecedor inativo</span>' : "",
            ].join("");
            const acima = c.diferenca === null ? "—" : c.diferenca === 0 ? "—" : `+${formatarReais(c.diferenca)} <span class="muted">(${formatarPercentual(c.percentual)})</span>`;
            const nome = escapar(c.fornecedorNome);
            return `
              <tr>
                <td data-rotulo="Fornecedor"><strong class="produto-nome">${nome}</strong><span class="selos">${selos}</span></td>
                <td data-rotulo="Preço de compra" class="num destaque">${formatarReais(c.compraCentavos)} <span class="muted">/ ${unidade}</span></td>
                <td data-rotulo="Acima do menor" class="num">${acima}</td>
                <td class="acoes">
                  ${principal || c.ativo === false ? "" : `<button type="button" class="botao botao-secundario botao-pequeno" data-usar="${c.fornecedor_id}" aria-label="Usar ${nome} como custo">Usar como custo</button>`}
                  <button type="button" class="botao botao-fantasma botao-pequeno" data-alterar="${c.fornecedor_id}" aria-label="Alterar preço de ${nome}">Alterar</button>
                  <button type="button" class="botao botao-icone botao-pequeno botao-icone-perigo" data-remover="${c.id}" aria-label="Remover preço de ${nome}" title="Remover preço de ${nome}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONES.excluir}</svg></button>
                </td>
              </tr>`;
          }).join("")}</tbody>
        </table>
      </div>`
      : `<p class="muted">Nenhum preço de compra cadastrado para este produto.</p>`;

    forn.select.innerHTML = ativos.length
      ? `<option value="">Escolha o fornecedor…</option>${ativos.map((f) => `<option value="${f.id}">${escapar(f.nome)}${f.cidade ? ` · ${escapar(f.cidade)}` : ""}</option>`).join("")}`
      : `<option value="">Nenhum fornecedor ativo</option>`;
    forn.form.hidden = false;
    $("semFornecedores").hidden = ativos.length > 0;
    forn.form.querySelector("fieldset").disabled = ativos.length === 0;
    forn.precos = precos;
  } catch (erro) {
    forn.corpo.innerHTML = `<div class="alerta alerta-erro" role="alert"></div>`;
    forn.corpo.firstElementChild.textContent = erro.message;
  } finally {
    forn.corpo.setAttribute("aria-busy", "false");
  }
}

async function abrirFornecedores(produto) {
  forn.produto = produto;
  estado.precosAlterados = false;
  $("dialogoFornecedoresSubtitulo").textContent = `${produto.codigo} · ${produto.nome} · preço por ${unidadeCurta(produto.unidade)}`;
  forn.form.reset();
  forn.erro.textContent = "";
  forn.valor.removeAttribute("aria-invalid");
  forn.corpo.innerHTML = `<p class="muted">Carregando…</p>`;
  desenharResumoCusto();
  dialogoFornecedores.abrir();
  await carregarPrecos();
}

async function recarregarProduto() {
  const atualizado = await estado.repo.buscar(forn.produto.id);
  if (atualizado) forn.produto = atualizado;
  desenharResumoCusto();
  estado.precosAlterados = true;
}

// Ao escolher um fornecedor que já tem preço, o campo vem preenchido para alterar.
forn.select.addEventListener("change", () => {
  const existente = forn.precos?.find((p) => p.fornecedor_id === forn.select.value);
  forn.valor.value = existente ? formatarReais(existente.compraCentavos, { simbolo: false }) : "";
  forn.salvar.textContent = existente ? "Atualizar preço" : "Adicionar preço";
});
forn.valor.addEventListener("blur", () => {
  const c = lerReais(forn.valor.value);
  if (c !== null && c >= 0) forn.valor.value = formatarReais(c, { simbolo: false });
});

forn.form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  forn.erro.textContent = "";
  forn.valor.removeAttribute("aria-invalid");
  const fornecedorId = forn.select.value;
  const centavos = lerReais(forn.valor.value);
  const falhar = (mensagem, alvo = forn.valor) => {
    forn.erro.textContent = mensagem;
    alvo.setAttribute("aria-invalid", "true");
    alvo.focus();
  };
  if (!fornecedorId) return falhar("Escolha o fornecedor.", forn.select);
  if (centavos === null) return falhar("Informe o preço de compra. Exemplo: 185,00");
  if (centavos < 0) return falhar("O valor não pode ser negativo.");
  forn.select.removeAttribute("aria-invalid");

  try {
    await comCarregamento(forn.salvar, () => estado.precos.salvar({ empresa: empresaAtual(), produtoId: forn.produto.id, fornecedorId, compraCentavos: centavos }));
    const nome = forn.select.selectedOptions[0].textContent.split(" · ")[0];
    avisar(`Preço de ${nome} salvo.`);
    forn.form.reset();
    forn.salvar.textContent = "Adicionar preço";
    await recarregarProduto();
    await carregarPrecos();
  } catch (erro) {
    falhar(erro.message);
  }
});

forn.corpo.addEventListener("click", async (e) => {
  const usar = e.target.closest("[data-usar]");
  const alterar = e.target.closest("[data-alterar]");
  const remover = e.target.closest("[data-remover]");
  try {
    if (usar) {
      const preco = forn.precos.find((p) => p.fornecedor_id === usar.dataset.usar);
      const ok = await confirmar({
        titulo: `Usar ${preco.fornecedorNome} como custo?`,
        mensagem: `O custo do produto passa a ser ${formatarReais(preco.compraCentavos)} e acompanha os reajustes deste fornecedor. O preço de venda não muda. A troca fica registrada no histórico.`,
        confirmar: "Usar como custo",
      });
      if (!ok) return;
      await estado.repo.definirOrigemCusto(forn.produto.id, preco.fornecedor_id);
      avisar(`Custo agora vem de ${preco.fornecedorNome}.`);
      await recarregarProduto();
      await carregarPrecos();
    } else if (alterar) {
      forn.select.value = alterar.dataset.alterar;
      forn.select.dispatchEvent(new Event("change"));
      forn.valor.focus();
      forn.valor.select();
    } else if (remover) {
      const preco = forn.precos.find((p) => p.id === remover.dataset.remover);
      const ok = await confirmar({ titulo: "Remover preço de compra?", mensagem: `O preço de ${preco.fornecedorNome} para este produto será apagado.`, confirmar: "Remover", perigo: true });
      if (!ok) return;
      await estado.precos.remover(preco.id);
      avisar("Preço removido.");
      estado.precosAlterados = true;
      await carregarPrecos();
    }
  } catch (erro) {
    avisar(erro.message, "erro");
  }
});

forn.manual.addEventListener("click", async () => {
  const ok = await confirmar({
    titulo: "Voltar para custo manual?",
    mensagem: `O custo fica em ${formatarReais(forn.produto.custoCentavos)} e deixa de acompanhar o fornecedor. Depois você pode editá-lo no cadastro do produto.`,
    confirmar: "Usar custo manual",
  });
  if (!ok) return;
  try {
    await estado.repo.definirOrigemCusto(forn.produto.id, null);
    avisar("Custo passou a ser manual.");
    await recarregarProduto();
    await carregarPrecos();
  } catch (erro) {
    avisar(erro.message, "erro");
  }
});

preencherOpcoes();
iniciar();
