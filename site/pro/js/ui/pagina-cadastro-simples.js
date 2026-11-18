/**
 * Controlador de tela para cadastros simples (nome, descrição, valor,
 * forma de cobrança e situação): lista, pesquisa, filtros, paginação,
 * troca de empresa, cadastro, edição, desativação e exclusão.
 *
 * Usado por Acabamentos e, na Etapa 6, por Serviços. Cada tela só informa
 * o que é dela (textos, formas de cobrança, validação e repositório).
 *
 * IDs esperados no HTML: novoItem, empresas, erroGeral, busca, filtroCobranca,
 * filtroStatus, contagem, linhas, vazio(Titulo/Texto/Acao), paginacao,
 * paginaAnterior/Atual/Seguinte, dialogoItem(Titulo/Subtitulo), formItem,
 * salvarItem, erroFormulario, cobrancaAjuda, metadados, metaCriado,
 * metaAlterado, metaSituacao, avisos. Tabela com a classe .tabela-cadastro.
 */
import { formatarReais, lerReais } from "../core/dinheiro.js";
import { obterCliente, empresasPermitidas, usuarioAtual } from "../dados/supabase.js";
import { pode } from "../core/permissoes.js";
import { exigir } from "./acesso.js";
import { prepararDialogo, confirmar } from "./dialogo.js";
import { criarControleFormulario, comCarregamento } from "./formulario.js";
import { criarSeletorEmpresa } from "./seletor-empresa.js";
import { avisar } from "./aviso.js";
import { escapar, formatarDataHora } from "./formatos.js";

const POR_PAGINA = 25;
const CAMPOS = ["nome", "descricao", "unidade_cobranca", "valor"];
const ICONES = {
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  desativar: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  reativar: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
  excluir: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
};

/**
 * @param {object} config
 * @param {(cliente) => object} config.criarRepositorio
 * @param {string} config.singular        "acabamento"
 * @param {string} config.plural          "acabamentos"
 * @param {Array}  config.cobrancas       [{ valor, rotulo, curto, explicacao }]
 * @param {(entrada) => {valido, erros, item}} config.validar
 * @param {string} config.textoVazio      orientação quando não há cadastro
 * @param {string} config.modulo          módulo de permissões ("acabamentos", "servicos")
 */
export function iniciarPaginaCadastroSimples(config) {
  const $ = (id) => document.getElementById(id);
  const Singular = config.singular[0].toUpperCase() + config.singular.slice(1);
  const cobranca = (v) => config.cobrancas.find((c) => c.valor === v);

  const el = {
    novo: $("novoItem"), erroGeral: $("erroGeral"), busca: $("busca"), filtroCobranca: $("filtroCobranca"),
    filtroStatus: $("filtroStatus"), contagem: $("contagem"), linhas: $("linhas"), tabela: document.querySelector(".tabela-cadastro"),
    vazio: $("vazio"), vazioTitulo: $("vazioTitulo"), vazioTexto: $("vazioTexto"), vazioAcao: $("vazioAcao"),
    paginacao: $("paginacao"), paginaAtual: $("paginaAtual"), paginaAnterior: $("paginaAnterior"), paginaSeguinte: $("paginaSeguinte"),
    form: $("formItem"), salvar: $("salvarItem"), ajuda: $("cobrancaAjuda"),
  };
  const estado = { repo: null, seletor: null, pagina: 1, total: 0, itens: [], editando: null, requisicao: 0 };
  const formulario = criarControleFormulario(el.form, CAMPOS, { alertaId: "erroFormulario" });
  const dialogo = prepararDialogo($("dialogoItem"));
  const empresa = () => estado.seletor.atual;
  // Permissões da conta na empresa escolhida (o banco confere de novo).
  const permite = (acao) => pode(usuarioAtual(), `${config.modulo}.${acao}`, { empresa: empresa() });

  // Opções de forma de cobrança (filtro e formulário)
  const opcoes = config.cobrancas.map((c) => `<option value="${c.valor}">${escapar(c.rotulo)}</option>`).join("");
  el.filtroCobranca.insertAdjacentHTML("beforeend", opcoes);
  formulario.campo("unidade_cobranca").innerHTML = `<option value="">Escolha…</option>${opcoes}`;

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
      estado.repo = config.criarRepositorio(await obterCliente());
      if (!exigir(`${config.modulo}.visualizar`)) return;
      empresas = await empresasPermitidas(`${config.modulo}.visualizar`);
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
      `<tr class="linha-esqueleto" aria-hidden="true"><td colspan="5"><span class="esqueleto"></span></td></tr>`).join("");
  }

  async function carregar() {
    const numero = ++estado.requisicao;
    mostrarCarregando();
    try {
      const { itens, total } = await estado.repo.listar({
        empresa: empresa(), busca: el.busca.value, cobranca: el.filtroCobranca.value,
        status: el.filtroStatus.value, pagina: estado.pagina, porPagina: POR_PAGINA,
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

  const botaoIcone = (acao, rotulo, id, extra = "") =>
    `<button type="button" class="botao botao-icone botao-pequeno ${extra}" data-acao="${acao}" data-id="${id}" aria-label="${escapar(rotulo)}" title="${escapar(rotulo)}">
       <svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[acao]}</svg></button>`;

  /** "R$ 35,00 / m", "R$ 40,00 / un" ou "R$ 150,00" (fixo). */
  const valorComUnidade = (item) => {
    const c = cobranca(item.unidade_cobranca);
    const sufixo = item.unidade_cobranca === "fixo" ? "" : ` <span class="muted">/ ${escapar(c?.curto ?? item.unidade_cobranca)}</span>`;
    return `${formatarReais(item.valorCentavos)}${sufixo}`;
  };

  function linhaHtml(item) {
    return `
      <tr class="${item.ativo ? "" : "inativo"}">
        <td data-rotulo="${Singular}"><strong class="produto-nome">${escapar(item.nome)}</strong>${item.descricao ? `<span class="produto-detalhes">${escapar(item.descricao)}</span>` : ""}</td>
        <td data-rotulo="Cobrança">${escapar(cobranca(item.unidade_cobranca)?.rotulo ?? item.unidade_cobranca)}</td>
        <td data-rotulo="Valor" class="num destaque">${valorComUnidade(item)}</td>
        <td data-rotulo="Situação"><span class="selo ${item.ativo ? "is-sucesso" : ""}">${item.ativo ? "Ativo" : "Inativo"}</span></td>
        <td class="acoes">
          ${permite("editar") ? botaoIcone("editar", `Editar ${item.nome}`, item.id) : ""}
          ${!permite("editar") ? "" : item.ativo ? botaoIcone("desativar", `Desativar ${item.nome}`, item.id) : botaoIcone("reativar", `Reativar ${item.nome}`, item.id)}
          ${permite("excluir") ? botaoIcone("excluir", `Excluir ${item.nome}`, item.id, "botao-icone-perigo") : ""}
        </td>
      </tr>`;
  }

  function desenharLista() {
    const { itens, total } = estado;
    const filtrando = el.busca.value.trim() || el.filtroCobranca.value || el.filtroStatus.value !== "ativos";
    el.contagem.textContent = total === 1 ? `1 ${config.singular}` : `${total.toLocaleString("pt-BR")} ${config.plural}`;
    el.novo.hidden = !permite("criar");
    el.linhas.innerHTML = itens.map(linhaHtml).join("");
    el.tabela.hidden = itens.length === 0;
    el.vazio.hidden = itens.length > 0;
    if (!itens.length) {
      el.vazioTitulo.textContent = filtrando ? `Nenhum ${config.singular} encontrado` : `Nenhum ${config.singular} cadastrado`;
      el.vazioTexto.textContent = filtrando ? "Tente outro termo de pesquisa ou mude os filtros." : config.textoVazio;
      el.vazioAcao.textContent = filtrando ? "Limpar filtros" : `Cadastrar ${config.singular}`;
      el.vazioAcao.dataset.acao = filtrando ? "limpar" : "novo";
      el.vazioAcao.hidden = !filtrando && !permite("criar");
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
    const item = estado.itens.find((x) => x.id === botao.dataset.id);
    if (!item) return;
    ({ editar: abrirEdicao, desativar: (x) => alterarStatus(x, false), reativar: (x) => alterarStatus(x, true), excluir })[botao.dataset.acao]?.(item);
  });

  let temporizador;
  el.busca.addEventListener("input", () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { estado.pagina = 1; carregar(); }, 300);
  });
  for (const filtro of [el.filtroCobranca, el.filtroStatus]) filtro.addEventListener("change", () => { estado.pagina = 1; carregar(); });
  el.paginaAnterior.addEventListener("click", () => { estado.pagina -= 1; carregar(); });
  el.paginaSeguinte.addEventListener("click", () => { estado.pagina += 1; carregar(); });
  el.vazioAcao.addEventListener("click", () => {
    if (el.vazioAcao.dataset.acao === "limpar") {
      el.busca.value = "";
      el.filtroCobranca.value = "";
      el.filtroStatus.value = "ativos";
      estado.pagina = 1;
      carregar();
    } else abrirNovo();
  });
  el.novo.addEventListener("click", abrirNovo);

  // ---------------------------------------------------------------------------
  // Formulário
  // ---------------------------------------------------------------------------
  function atualizarAjuda() {
    const c = cobranca(formulario.campo("unidade_cobranca").value);
    el.ajuda.textContent = c?.explicacao ?? "";
    // Em edição, avisa que orçamentos já salvos mantêm o valor antigo.
    const anterior = $("valorAnterior");
    const atual = lerReais(formulario.campo("valor").value);
    anterior.textContent = estado.editando && atual !== null && atual !== estado.editando.valorCentavos
      ? `Antes: ${formatarReais(estado.editando.valorCentavos)}. Orçamentos já salvos continuam com o valor antigo.` : "";
  }
  formulario.campo("unidade_cobranca").addEventListener("change", atualizarAjuda);
  formulario.campo("valor").addEventListener("input", atualizarAjuda);
  formulario.campo("valor").addEventListener("blur", () => {
    const c = lerReais(formulario.campo("valor").value);
    if (c !== null && c >= 0) formulario.campo("valor").value = formatarReais(c, { simbolo: false });
  });

  function preencher(item) {
    el.form.reset();
    formulario.limparErros();
    formulario.preencher(item ? { ...item, valor: formatarReais(item.valorCentavos, { simbolo: false }) } : null);
    $("metadados").hidden = !item;
    if (item) {
      $("metaCriado").textContent = formatarDataHora(item.criado_em);
      $("metaAlterado").textContent = formatarDataHora(item.atualizado_em);
      $("metaSituacao").textContent = item.ativo ? "Ativo" : "Inativo";
    }
    atualizarAjuda();
  }

  function abrirNovo() {
    estado.editando = null;
    $("dialogoItemTitulo").textContent = `Novo ${config.singular}`;
    $("dialogoItemSubtitulo").textContent = `Empresa ${empresa()}`;
    el.salvar.textContent = `Cadastrar ${config.singular}`;
    preencher(null);
    dialogo.abrir();
    formulario.campo("nome").focus();
  }

  function abrirEdicao(item) {
    estado.editando = item;
    $("dialogoItemTitulo").textContent = `Editar ${config.singular}`;
    $("dialogoItemSubtitulo").textContent = item.nome;
    el.salvar.textContent = "Salvar alterações";
    preencher(item);
    dialogo.abrir();
    formulario.campo("nome").focus();
  }

  el.form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    formulario.limparErros();
    const { valido, erros, item } = config.validar(formulario.ler());
    if (!valido) {
      formulario.mostrarErros(erros);
      return;
    }
    try {
      await comCarregamento(el.salvar, async () => {
        if (estado.editando) {
          await estado.repo.atualizar(estado.editando.id, item, { atualizadoEm: estado.editando.atualizado_em });
          avisar(`${Singular} ${item.nome} atualizado.`);
        } else {
          await estado.repo.criar(empresa(), item);
          avisar(`${Singular} ${item.nome} cadastrado.`);
        }
      });
      dialogo.fechar("salvo");
      await carregar();
    } catch (erro) {
      formulario.mostrarErroDados(erro);
    }
  });

  // ---------------------------------------------------------------------------
  // Situação e exclusão
  // ---------------------------------------------------------------------------
  async function alterarStatus(item, ativo, { perguntar = true } = {}) {
    if (!ativo && perguntar) {
      const ok = await confirmar({
        titulo: `Desativar ${item.nome}?`,
        mensagem: `O ${config.singular} deixa de aparecer em novos orçamentos. Orçamentos já feitos não mudam. Você pode reativá-lo quando quiser.`,
        confirmar: "Desativar",
      });
      if (!ok) return;
    }
    try {
      await estado.repo.alterarStatus(item.id, ativo);
      avisar(`${Singular} ${item.nome} ${ativo ? "reativado" : "desativado"}.`);
      await carregar();
    } catch (erro) {
      avisar(erro.message, "erro");
    }
  }

  async function excluir(item) {
    const ok = await confirmar({
      titulo: `Excluir ${item.nome}?`,
      mensagem: `O ${config.singular} será apagado definitivamente. Se ele já foi usado em orçamentos, o sistema não permite excluir; nesse caso, desative.`,
      confirmar: "Excluir definitivamente",
      perigo: true,
    });
    if (!ok) return;
    try {
      await estado.repo.excluir(item.id);
      avisar(`${Singular} ${item.nome} excluído.`);
      await carregar();
    } catch (erro) {
      if (erro.tipo === "em_uso" && item.ativo) {
        const desativar = await confirmar({ titulo: "Não é possível excluir", mensagem: erro.message, confirmar: `Desativar ${config.singular}` });
        if (desativar) await alterarStatus(item, false, { perguntar: false });
      } else {
        avisar(erro.message, "erro");
      }
    }
  }

  iniciar();
}
