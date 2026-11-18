/**
 * Tela "Novo orçamento".
 *
 * Fluxo: escolher (ou cadastrar) o cliente → dados gerais → peças (material,
 * medidas, acabamento, serviços opcionais) → serviços do orçamento → descontos.
 * O total é recalculado a cada tecla pelo motor de cálculo (core/calculo.js),
 * por meio de core/orcamento-editor.js. Esta tela só desenha e repassa eventos.
 *
 * Como evitar que o cursor "pule" enquanto o usuário digita:
 *   - digitar num campo só atualiza o estado e os valores calculados (não redesenha);
 *   - escolher material/acabamento/serviço redesenha apenas aquela peça e
 *     devolve o foco ao mesmo campo.
 *
 * Salvar: a tela monta os dados (montarDadosSalvar) e chama a função do banco
 * mpro.salvar_orcamento, que grava tudo numa transação e confere o total.
 * Depois de salvo, abre a tela do orçamento (orcamento-ver.html).
 *
 * Modos (Etapa 11), pelo endereço da página:
 *   orcamento.html                 novo orçamento
 *   orcamento.html?editar=<id>     edita (só rascunho e enviado); grava com atualizar_orcamento
 *   orcamento.html?duplicar=<id>   cópia como novo rascunho, ligada ao original
 * Ao editar ou duplicar, os preços são os COPIADOS no orçamento. Se o cadastro
 * mudou, a tela avisa e só troca pelos preços atuais se o usuário pedir.
 */
import {
  TIPOS_PECA, novoOrcamento, adicionarPeca, duplicarPeca, removerPeca, moverPeca, atualizarPeca,
  escolherMaterial, escolherAcabamento, adicionarServico, removerServico, atualizarServico, escolherServico,
  calcularEditor, temConteudo, montarDadosSalvar, deOrcamentoSalvo, diferencasDePreco, aplicarPrecosAtuais,
} from "../core/orcamento-editor.js";
import { podeEditar, rotuloStatus } from "../core/status.js";
import { formatarReais, lerReais } from "../core/dinheiro.js";
import { formatarArea, formatarMetros, formatarQuantidade, lerMetros, lerQuantidadeDecimal, lerInteiro } from "../core/medidas.js";
import { unidadeCurta, CATEGORIAS } from "../core/produto.js";
import { cobrancaAcabamento } from "../core/acabamento.js";
import { cobrancaServico } from "../core/servico.js";
import { formatarDocumento } from "../core/documentos.js";
import { obterCliente, empresasPermitidas } from "../dados/supabase.js";
import { exigir } from "../ui/acesso.js";
import { pode } from "../core/permissoes.js";
import { criarRepositorioProdutos } from "../dados/produtos.js";
import { criarRepositorioAcabamentos } from "../dados/acabamentos.js";
import { criarRepositorioServicos } from "../dados/servicos.js";
import { criarRepositorioClientes } from "../dados/clientes.js";
import { criarRepositorioOrcamentos } from "../dados/orcamentos.js";
import { criarSeletorEmpresa } from "../ui/seletor-empresa.js";
import { criarDialogoCliente } from "../ui/dialogo-cliente.js";
import { criarBuscaCliente } from "../ui/busca-cliente.js";
import { confirmar } from "../ui/dialogo.js";
import { avisar } from "../ui/aviso.js";
import { escapar } from "../ui/formatos.js";

const $ = (id) => document.getElementById(id);
const editor = $("editor");
const R = (c) => formatarReais(c ?? 0);

const estado = {
  orcamento: novoOrcamento(),
  resultado: null,
  catalogo: { produtos: [], acabamentos: [], servicos: [], porId: new Map() },
  tocados: new Set(),   // campos que o usuário já visitou (só eles mostram erro)
  conferido: false,     // depois de "Conferir", todos os erros aparecem
  repos: {},
  seletor: null,
  dialogoCliente: null,
  salvando: false,
  salvo: false,         // depois de salvo, sair da página não pede confirmação
  // Editar/duplicar: { id, versao, numero, status, empresa, original (texto do estado ao abrir) }
  base: null,
};
const parametros = new URLSearchParams(location.search);
const MODO = parametros.has("editar") ? "editar" : parametros.has("duplicar") ? "duplicar" : "novo";
const ID_BASE = parametros.get(MODO) ?? "";
const empresa = () => estado.base?.empresa ?? estado.seletor.atual;

/** Há algo que se perderia ao sair? (novo/duplicar: qualquer conteúdo; editar: qualquer mudança) */
function alterado() {
  if (estado.salvo) return false;
  if (MODO === "editar") return estado.base !== null && JSON.stringify(estado.orcamento) !== estado.base.original;
  return MODO === "duplicar" ? estado.base !== null : temConteudo(estado.orcamento);
}

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------
function mostrarErroGeral(erro) {
  $("erroGeral").innerHTML = `<p></p><button type="button" class="botao botao-secundario botao-pequeno">Tentar novamente</button>`;
  $("erroGeral").querySelector("p").textContent = erro.message;
  $("erroGeral").querySelector("button").addEventListener("click", iniciar, { once: true });
  $("erroGeral").hidden = false;
  // Sem conexão ou sem catálogo o formulário não funciona: some até "Tentar novamente".
  editor.hidden = true;
  $("conteudo").querySelector(".orc-barra-total").hidden = true;
}

async function iniciar() {
  $("erroGeral").hidden = true;
  editor.hidden = false;
  $("conteudo").querySelector(".orc-barra-total").hidden = false;
  editor.setAttribute("aria-busy", "true");
  let empresas;
  try {
    const cliente = await obterCliente();
    // Novo e duplicar exigem "orcamentos.criar". Editar: quem vê orçamentos entra e,
    // sem "orcamentos.editar", recebe a explicação (com a opção de duplicar).
    const acaoTela = MODO === "editar" ? "verOrcamentos" : "orcamentos.criar";
    estado.usuario = exigir(acaoTela);
    if (!estado.usuario) return;
    estado.repos = {
      produtos: criarRepositorioProdutos(cliente),
      acabamentos: criarRepositorioAcabamentos(cliente),
      servicos: criarRepositorioServicos(cliente),
      clientes: criarRepositorioClientes(cliente),
      orcamentos: criarRepositorioOrcamentos(cliente),
    };
    empresas = await empresasPermitidas(acaoTela);
    if (!empresas.length) throw new Error("Seu usuário não tem acesso a nenhuma empresa.");
    if (MODO !== "novo") await carregarBase();
  } catch (erro) {
    mostrarErroGeral(erro);
    return;
  }
  if (MODO !== "novo" && !estado.base) return;   // orçamento travado ou inexistente: mensagem já mostrada

  // Ao editar/duplicar, a empresa é a do orçamento (o seletor não aparece).
  if (MODO === "novo") estado.seletor ??= criarSeletorEmpresa($("empresas"), empresas, {
    antesDeTrocar: async () => !temConteudo(estado.orcamento) || confirmar({
      titulo: "Trocar de empresa?",
      mensagem: "Cada empresa tem seus próprios clientes, materiais e preços. O orçamento em montagem será descartado.",
      confirmar: "Trocar e descartar",
      perigo: true,
    }),
    aoTrocar: async () => {
      novoEditor();
      await carregarCatalogo();
    },
  });
  estado.dialogoCliente ??= criarDialogoCliente({ repo: estado.repos.clientes, empresa });
  criarBuscaCliente({
    entrada: $("buscaCliente"),
    lista: $("listaClientes"),
    pesquisar: (termo) => estado.repos.clientes.pesquisarParaSelecao(empresa(), termo),
    aoEscolher: escolherCliente,
    aoCadastrar: cadastrarCliente,
    podeCadastrar: () => pode(estado.usuario, "clientes.criar", { empresa: empresa() }),
  });
  $("tiposPeca").innerHTML = TIPOS_PECA.map((t) => `<option value="${escapar(t)}"></option>`).join("");
  novoEditor();
  await carregarCatalogo();
  if (estado.base) estado.base.original = JSON.stringify(estado.orcamento);
}

/** Editar/duplicar: lê o orçamento salvo e prepara a tela. */
async function carregarBase() {
  const salvo = /^[0-9a-f-]{36}$/i.test(ID_BASE) ? await estado.repos.orcamentos.buscar(ID_BASE) : null;
  if (!salvo) {
    mostrarBloqueio("Orçamento não encontrado. Ele pode ter sido excluído ou ser de uma empresa que você não acessa.", []);
    return;
  }
  const ver = `orcamento-ver.html?id=${encodeURIComponent(salvo.id)}`;
  if (MODO === "editar" && !pode(estado.usuario, "orcamentos.editar", { empresa: salvo.empresa })) {
    const duplica = pode(estado.usuario, "orcamentos.criar", { empresa: salvo.empresa });
    mostrarBloqueio(`Sua conta pode consultar o orçamento ${salvo.numero}, mas não editá-lo.${duplica ? " Você pode duplicá-lo como um novo rascunho." : ""}`, [
      ...(duplica ? [{ texto: "Duplicar orçamento", href: `orcamento.html?duplicar=${encodeURIComponent(salvo.id)}`, primario: true }] : []),
      { texto: "Ver orçamento", href: `orcamento-ver.html?id=${encodeURIComponent(salvo.id)}` },
    ]);
    return;
  }
  if (MODO === "editar" && !podeEditar(salvo.status)) {
    mostrarBloqueio(`O orçamento ${salvo.numero} está como "${rotuloStatus(salvo.status).toLowerCase()}" e não pode ser editado. Para mudar, duplique-o.`, [
      { texto: "Duplicar orçamento", href: `orcamento.html?duplicar=${encodeURIComponent(salvo.id)}`, primario: true },
      { texto: "Ver orçamento", href: ver },
    ]);
    return;
  }
  estado.base = { id: salvo.id, versao: salvo.versao, numero: salvo.numero, status: salvo.status, empresa: salvo.empresa, salvo, original: null };
  const editar = MODO === "editar";
  document.title = `${editar ? `Editar ${salvo.numero}` : `Duplicar ${salvo.numero}`} · Portal Marmoraria`;
  $("titulo").textContent = editar ? "Editar orçamento" : "Duplicar orçamento";
  const caminho = document.querySelector(".topbar-context strong");
  if (caminho) caminho.textContent = $("titulo").textContent;
  $("subtitulo").textContent = editar
    ? `${salvo.numero} · ${rotuloStatus(salvo.status)}. Ao salvar, as alterações substituem a versão salva; o número não muda.`
    : `Cópia de ${salvo.numero}. Será salva como um novo rascunho, com outro número. O original não muda.`;
  if (editar) $("numero").value = salvo.numero;
  $("salvar").textContent = editar ? "Salvar alterações" : "Salvar cópia";
  $("limpar").hidden = true;
  $("cancelarEdicao").hidden = false;
  $("cancelarEdicao").href = ver;
  $("notaSalvar").textContent = editar
    ? "Os preços continuam os copiados neste orçamento. Para usar os preços de hoje, use o aviso na seção Peças (quando houver diferença)."
    : "A cópia mantém os preços do original. Para usar os preços de hoje, use o aviso na seção Peças (quando houver diferença).";
}

function mostrarBloqueio(mensagem, links) {
  $("erroGeral").innerHTML = `<p></p><div class="cliente-acoes">${links.map((l) =>
    `<a class="botao ${l.primario ? "botao-primario" : "botao-secundario"} botao-pequeno" href="${escapar(l.href)}">${escapar(l.texto)}</a>`).join("")}</div>`;
  $("erroGeral").querySelector("p").textContent = mensagem;
  $("erroGeral").hidden = false;
  editor.hidden = true;
  $("conteudo").querySelector(".orc-barra-total").hidden = true;
}

async function carregarCatalogo() {
  editor.setAttribute("aria-busy", "true");
  try {
    const [produtos, acabamentos, servicos] = await Promise.all([
      estado.repos.produtos.listarAtivos(empresa()),
      estado.repos.acabamentos.listarAtivos(empresa()),
      estado.repos.servicos.listarAtivos(empresa()),
    ]);
    estado.catalogo = { produtos, acabamentos, servicos, porId: new Map([...produtos, ...acabamentos, ...servicos].map((x) => [x.id, x])) };
    $("erroGeral").hidden = true;
    editor.hidden = false;
  } catch (erro) {
    mostrarErroGeral(erro);
  } finally {
    desenharTudo();
    editor.setAttribute("aria-busy", "false");
  }
}

function novoEditor() {
  estado.orcamento = estado.base ? deOrcamentoSalvo(estado.base.salvo, { modo: MODO }) : novoOrcamento();
  $("erroSalvar").hidden = true;
  estado.tocados.clear();
  estado.conferido = false;
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
const campoHtml = (chave, id, rotulo, controle, { span = 2, ajuda = "" } = {}) => `
  <div class="campo span-${span}">
    <label for="${id}">${rotulo}</label>
    ${controle}
    ${ajuda ? `<p class="campo-ajuda" id="${id}Ajuda">${ajuda}</p>` : ""}
    <p class="campo-erro" id="${id}Erro"></p>
  </div>`;

const entradaHtml = (id, chave, valor, { modo = "decimal", classe = "entrada-mono", dica = "", extra = "", ajuda = false } = {}) =>
  `<input id="${id}" class="entrada ${classe}" data-chave="${chave}" value="${escapar(valor)}" inputmode="${modo}" autocomplete="off"
    ${dica ? `placeholder="${dica}"` : ""} aria-describedby="${ajuda ? `${id}Ajuda ` : ""}${id}Erro" ${extra}>`;

function opcoesMaterial(selecionado) {
  const { produtos } = estado.catalogo;
  const texto = (p) => {
    const esp = p.espessura_mm ? ` · ${String(p.espessura_mm).replace(".", ",")} mm` : "";
    return `${p.codigo} · ${p.nome}${esp} — ${formatarReais(p.vendaCentavos)}/${unidadeCurta(p.unidade)}`;
  };
  const grupos = CATEGORIAS.map((c) => {
    const lista = produtos.filter((p) => p.categoria === c.valor);
    return lista.length
      ? `<optgroup label="${escapar(c.rotulo)}">${lista.map((p) => `<option value="${p.id}"${selecionado?.id === p.id ? " selected" : ""}>${escapar(texto(p))}</option>`).join("")}</optgroup>`
      : "";
  }).join("");
  // Material já escolhido que saiu do cadastro ativo: mantém a cópia
  const fora = selecionado && !produtos.some((p) => p.id === selecionado.id)
    ? `<option value="${selecionado.id}" selected>${escapar(`${selecionado.codigo} · ${selecionado.nome} (preço copiado)`)}</option>` : "";
  return `<option value="">Escolha o material…</option>${fora}${grupos}`;
}

function opcoesCadastro(lista, selecionado, vazio, rotular) {
  const fora = selecionado && !lista.some((x) => x.id === selecionado.id)
    ? `<option value="${selecionado.id}" selected>${escapar(`${selecionado.nome} (preço copiado)`)}</option>` : "";
  return `<option value="">${vazio}</option>${fora}${lista.map((x) => `<option value="${x.id}"${selecionado?.id === x.id ? " selected" : ""}>${escapar(rotular(x))}</option>`).join("")}`;
}

const rotuloAcabamento = (a) => `${a.nome} — ${formatarReais(a.valorCentavos)}${a.unidade_cobranca === "fixo" ? " fixo" : `/${cobrancaAcabamento(a.unidade_cobranca)?.curto}`}`;
const rotuloServico = (s) => `${s.nome} — ${formatarReais(s.valorCentavos)}${s.unidade_cobranca === "fixo" ? " fixo" : `/${cobrancaServico(s.unidade_cobranca)?.curto}`}`;

/** Rótulo da quantidade conforme a forma de cobrança. */
function rotuloQuantidade(unidade, porPeca) {
  const sufixo = porPeca ? " por peça" : "";
  return { ml: `Metros${sufixo}`, m2: `m²${sufixo}`, un: `Quantidade${sufixo}` }[unidade] ?? "Quantidade";
}

function servicoHtml(linha, uidPeca, rotuloPeca) {
  const unidade = linha.servico?.unidade;
  const id = linha.uid;
  const nome = linha.servico?.nome ?? "serviço";
  const quantidade = linha.servico && unidade !== "fixo"
    ? `<div class="campo">
         <label for="${id}-quantidade">${rotuloQuantidade(unidade, Boolean(uidPeca))}</label>
         ${entradaHtml(`${id}-quantidade`, `${id}:quantidade`, linha.quantidade, { modo: unidade === "un" ? "numeric" : "decimal", extra: `data-servico-qtd="${id}"` })}
         <p class="campo-erro" id="${id}-quantidadeErro"></p>
       </div>`
    : `<div class="campo orc-servico-fixo">${linha.servico ? `<span class="muted">${uidPeca ? "Valor fixo por peça" : "Valor fixo"}</span>` : ""}</div>`;
  return `
    <div class="orc-servico" data-servico="${id}" data-peca="${uidPeca ?? ""}">
      <div class="campo">
        <label for="${id}-servico">Serviço${rotuloPeca ? ` <span class="sr-only">da ${escapar(rotuloPeca)}</span>` : ""}</label>
        <select id="${id}-servico" class="entrada" data-chave="${id}:servico" data-escolher="servico" aria-describedby="${id}-servicoErro">
          ${opcoesCadastro(estado.catalogo.servicos, linha.servico, "Escolha o serviço…", rotuloServico)}
        </select>
        <p class="campo-erro" id="${id}-servicoErro"></p>
      </div>
      ${quantidade}
      <output class="orc-servico-valor num" id="${id}-valor" aria-label="Valor de ${escapar(nome)}">${R(0)}</output>
      <button type="button" class="botao botao-icone botao-pequeno botao-icone-perigo" data-acao="removerServico" data-alvo="${id}"
        aria-label="Remover ${escapar(nome)}${rotuloPeca ? ` da ${escapar(rotuloPeca)}` : ""}" title="Remover serviço">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>`;
}

function pecaHtml(peca, indice, total) {
  const u = peca.uid;
  const unidade = peca.material?.unidade ?? "m2";
  const n = indice + 1;
  const rotulo = `Peça ${n}`;
  const icone = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const acoes = `
    <button type="button" class="botao botao-icone botao-pequeno" data-acao="subir" data-alvo="${u}" aria-label="Mover ${rotulo} para cima" title="Mover para cima"${indice === 0 ? " disabled" : ""}>${icone('<path d="m6 15 6-6 6 6"/>')}</button>
    <button type="button" class="botao botao-icone botao-pequeno" data-acao="descer" data-alvo="${u}" aria-label="Mover ${rotulo} para baixo" title="Mover para baixo"${indice === total - 1 ? " disabled" : ""}>${icone('<path d="m6 9 6 6 6-6"/>')}</button>
    <button type="button" class="botao botao-fantasma botao-pequeno" data-acao="duplicar" data-alvo="${u}" aria-label="Duplicar ${rotulo}">${icone('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>')}Duplicar</button>
    <button type="button" class="botao botao-icone botao-pequeno botao-icone-perigo" data-acao="removerPeca" data-alvo="${u}" aria-label="Remover ${rotulo}" title="Remover peça">${icone('<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>')}</button>`;

  const m = peca.material;
  const ajudaMaterial = m
    ? `${m.espessuraMm ? `Espessura ${String(m.espessuraMm).replace(".", ",")} mm · ` : ""}${formatarReais(m.precoCentavos)} por ${unidadeCurta(m.unidade)}. Preço copiado ao escolher.`
    : (estado.catalogo.produtos.length ? "" : 'Nenhum produto ativo nesta empresa. <a href="produtos.html">Cadastre em Produtos</a>.');

  const medidas = unidade === "m2"
    ? campoHtml(`${u}:comprimento`, `${u}-comprimento`, "Comprimento (m)", entradaHtml(`${u}-comprimento`, `${u}:comprimento`, peca.comprimento, { dica: "2,50", extra: 'data-campo="comprimento"' }))
      + campoHtml(`${u}:largura`, `${u}-largura`, "Largura / altura (m)", entradaHtml(`${u}-largura`, `${u}:largura`, peca.largura, { dica: "0,60", extra: 'data-campo="largura"' }))
    : unidade === "ml"
      ? campoHtml(`${u}:comprimento`, `${u}-comprimento`, "Comprimento (m)", entradaHtml(`${u}-comprimento`, `${u}:comprimento`, peca.comprimento, { dica: "0,90", extra: 'data-campo="comprimento"' }), { span: 4 })
      : `<div class="campo span-4 orc-sem-medida"><span class="muted">Vendido por ${unidade === "un" ? "unidade" : "peça"}: sem medidas.</span></div>`;

  const ac = peca.acabamento;
  const quantidadeAcabamento = ac && ac.unidade !== "fixo"
    ? campoHtml(`${u}:acabamentoQuantidade`, `${u}-acabamentoQuantidade`, ac.unidade === "ml" ? "Metros trabalhados por peça" : "Unidades por peça",
      entradaHtml(`${u}-acabamentoQuantidade`, `${u}:acabamentoQuantidade`, peca.acabamentoQuantidade, { modo: ac.unidade === "un" ? "numeric" : "decimal", dica: ac.unidade === "ml" ? "3,10" : "1", extra: 'data-campo="acabamentoQuantidade"', ajuda: ac.unidade === "ml" }),
      { span: 2, ajuda: ac.unidade === "ml" ? "Só as bordas que recebem acabamento." : "" })
    : `<div class="campo span-2 orc-sem-medida">${ac ? '<span class="muted">Valor fixo por peça</span>' : ""}</div>`;

  return `
    <article class="orc-peca" id="peca-${u}" data-peca="${u}" aria-labelledby="${u}-titulo">
      <header class="orc-peca-cabecalho">
        <h3 id="${u}-titulo">${rotulo}<span class="orc-peca-nome" id="${u}-tituloNome">${peca.nome ? ` · ${escapar(peca.nome)}` : ""}</span></h3>
        <div class="orc-peca-acoes">${acoes}</div>
      </header>
      <div class="grade-campos">
        ${campoHtml(`${u}:nome`, `${u}-nome`, "Nome da peça", entradaHtml(`${u}-nome`, `${u}:nome`, peca.nome, { modo: "text", classe: "", dica: "Bancada principal", extra: 'data-campo="nome" maxlength="120"' }), { span: 3 })}
        ${campoHtml(`${u}:tipo`, `${u}-tipo`, "Tipo de peça", entradaHtml(`${u}-tipo`, `${u}:tipo`, peca.tipo, { modo: "text", classe: "", dica: "Bancada, ilha, soleira…", extra: 'data-campo="tipo" list="tiposPeca" maxlength="60"' }), { span: 3 })}
        ${campoHtml(`${u}:material`, `${u}-material`, "Material",
          `<select id="${u}-material" class="entrada" data-chave="${u}:material" data-escolher="material" aria-describedby="${u}-materialAjuda ${u}-materialErro">${opcoesMaterial(m)}</select>`,
          { span: 6, ajuda: ajudaMaterial })}
        ${medidas}
        ${campoHtml(`${u}:quantidade`, `${u}-quantidade`, "Quantidade", entradaHtml(`${u}-quantidade`, `${u}:quantidade`, peca.quantidade, { modo: "numeric", dica: "1", extra: 'data-campo="quantidade"' }))}
        ${campoHtml(`${u}:acabamento`, `${u}-acabamento`, "Acabamento",
          `<select id="${u}-acabamento" class="entrada" data-chave="${u}:acabamento" data-escolher="acabamento" aria-describedby="${u}-acabamentoErro">${opcoesCadastro(estado.catalogo.acabamentos, ac, "Sem acabamento", rotuloAcabamento)}</select>`,
          { span: 4 })}
        ${quantidadeAcabamento}
      </div>

      <div class="orc-peca-servicos">
        <p class="orc-subtitulo">Serviços da peça <span class="muted">(opcional)</span></p>
        <div class="orc-servicos" id="${u}-servicos">${peca.servicos.map((s) => servicoHtml(s, u, rotulo)).join("")}</div>
        <button type="button" class="botao botao-fantasma botao-pequeno" data-acao="adicionarServico" data-alvo="${u}" aria-label="Adicionar serviço à ${rotulo}">+ Adicionar serviço</button>
      </div>

      <div class="campo orc-peca-obs">
        <label for="${u}-observacoes">Observações da peça</label>
        <textarea id="${u}-observacoes" class="entrada" data-chave="${u}:observacoes" data-campo="observacoes" rows="2" maxlength="1000">${escapar(peca.observacoes)}</textarea>
      </div>

      <footer class="orc-peca-resultado" id="${u}-resultado" aria-live="polite"></footer>
    </article>`;
}

function desenharPecas() {
  const { pecas } = estado.orcamento;
  $("pecas").innerHTML = pecas.map((p, i) => pecaHtml(p, i, pecas.length)).join("")
    || `<p class="muted orc-vazio">Nenhuma peça. Use "Adicionar peça".</p>`;
}

function desenharPeca(uid) {
  const i = estado.orcamento.pecas.findIndex((p) => p.uid === uid);
  const atual = $(`peca-${uid}`);
  if (i < 0 || !atual) return desenharPecas();
  atual.outerHTML = pecaHtml(estado.orcamento.pecas[i], i, estado.orcamento.pecas.length);
}

function desenharServicosGerais() {
  $("servicosGerais").innerHTML = estado.orcamento.servicosGerais.map((s) => servicoHtml(s, null, null)).join("");
}

function desenharCliente() {
  const c = estado.orcamento.cliente;
  $("clienteBusca").hidden = Boolean(c);
  $("clienteEscolhido").hidden = !c;
  if (!c) return;
  $("clienteNome").textContent = c.nome;
  $("editarCliente").hidden = !pode(estado.usuario, "clientes.editar", { empresa: empresa() });
  $("clienteDetalhes").textContent = [c.documento ? formatarDocumento(c.documento) : null, [c.cidade, c.uf].filter(Boolean).join("/") || null, c.whatsapp || c.telefone]
    .filter(Boolean).join(" · ");
}

function desenharGerais() {
  for (const campo of editor.querySelectorAll("[data-geral]")) campo.value = estado.orcamento[campo.dataset.geral] ?? "";
}

function desenharTudo() {
  desenharCliente();
  desenharGerais();
  desenharPecas();
  desenharServicosGerais();
  recalcular();
}

// ---------------------------------------------------------------------------
// Recalcular e mostrar resultados/erros (sem redesenhar campos)
// ---------------------------------------------------------------------------
function recalcular() {
  const r = calcularEditor(estado.orcamento);
  estado.resultado = r;
  const o = estado.orcamento;

  let areaTotal = 0;
  for (const p of o.pecas) {
    const rp = r.pecas[p.uid];
    const q = lerInteiro(p.quantidade);
    if (rp.areaMm2 && Number.isSafeInteger(q) && q > 0) areaTotal += rp.areaMm2 * q;
    const partes = [];
    if (rp.areaMm2) partes.push(`<span>Área <strong class="num">${formatarArea(rp.areaMm2)} m²</strong>${q > 1 ? ` <span class="muted">× ${q}</span>` : ""}</span>`);
    partes.push(`<span>Material <strong class="num">${R(rp.valorMaterial)}</strong></span>`);
    if (p.acabamento) partes.push(`<span>Acabamento <strong class="num">${R(rp.valorAcabamento)}</strong></span>`);
    if (p.servicos.some((s) => s.servico)) partes.push(`<span>Serviços <strong class="num">${R(rp.valorServicos)}</strong></span>`);
    const resultado = $(`${p.uid}-resultado`);
    if (resultado) resultado.innerHTML = `${partes.join("")}<span class="orc-peca-subtotal">Subtotal <strong class="num">${R(rp.subtotal)}</strong></span>`;
    for (const s of p.servicos) {
      const saida = $(`${s.uid}-valor`);
      if (saida) saida.textContent = R(rp.servicosPorUid[s.uid] ?? 0);
    }
  }
  for (const s of o.servicosGerais) {
    const saida = $(`${s.uid}-valor`);
    if (saida) saida.textContent = R(r.servicosGerais[s.uid] ?? 0);
  }

  const t = r.totais;
  $("totalMateriais").textContent = R(t.materiais);
  $("totalAcabamentos").textContent = R(t.acabamentos);
  $("totalServicosPecas").textContent = R(t.servicosPecas);
  $("totalServicosGerais").textContent = R(t.servicosGerais);
  $("totalSubtotal").textContent = R(t.subtotal);
  $("totalDescontos").textContent = t.totalDescontos ? `−${R(t.totalDescontos)}` : R(0);
  $("totalAcrescimo").textContent = R(t.acrescimo);
  $("totalGeral").textContent = R(t.total);
  $("barraTotal").textContent = R(t.total);
  const n = o.pecas.length;
  $("contagemPecas").textContent = `${n === 1 ? "1 peça" : `${n} peças`}${areaTotal ? ` · ${formatarArea(areaTotal)} m² de material` : ""}`;

  mostrarErros();
  atualizarAvisoPrecos();
}

// ---------------------------------------------------------------------------
// Preços atuais (só quando o usuário pede)
// ---------------------------------------------------------------------------
function atualizarAvisoPrecos() {
  const dif = diferencasDePreco(estado.orcamento, estado.catalogo);
  $("avisoPrecos").hidden = !dif.length;
  if (dif.length) {
    $("avisoPrecosTexto").textContent = `${dif.length === 1 ? "1 preço mudou" : `${dif.length} preços mudaram`} no cadastro desde que este orçamento foi feito. O orçamento continua com os preços copiados até você decidir.`;
  }
}

const ROTULO_TIPO = { material: "Material", acabamento: "Acabamento", servico: "Serviço" };

$("usarPrecosAtuais").addEventListener("click", async () => {
  const o = estado.orcamento;
  const dif = diferencasDePreco(o, estado.catalogo);
  if (!dif.length) return;
  const novo = aplicarPrecosAtuais(o, estado.catalogo);
  const antes = calcularEditor(o).totais.total;
  const depois = calcularEditor(novo).totais.total;
  const ondePeca = (d) => (d.uidPeca === null ? "Serviços do orçamento" : `Peça ${o.pecas.findIndex((p) => p.uid === d.uidPeca) + 1}`);
  const ok = await confirmar({
    titulo: "Usar os preços atuais do cadastro?",
    mensagem: `Total: ${R(antes)} → ${R(depois)}. Medidas e quantidades não mudam.`,
    itens: dif.map((d) => `${ondePeca(d)} · ${ROTULO_TIPO[d.tipo]} ${d.nome}: ${R(d.de)} → ${R(d.para)}${d.unidadeMudou ? " (a forma de cobrança mudou: confira as medidas)" : ""}`),
    confirmar: "Usar preços atuais",
  });
  if (!ok) return;
  estado.orcamento = novo;
  desenharTudo();
  avisar(`Preços atualizados. Novo total: ${R(depois)}. Confira e salve.`);
  $("salvar").focus();
});

/** Mostra o erro de cada campo já visitado (ou de todos, depois de "Conferir"). */
function mostrarErros() {
  const { erros } = estado.resultado;
  const visivel = (chave) => estado.conferido || estado.tocados.has(chave);
  for (const campo of editor.querySelectorAll("[data-chave]")) {
    const chave = campo.dataset.chave;
    const mensagem = visivel(chave) ? erros[chave] ?? "" : "";
    const alvo = $(`${campo.id}Erro`);
    if (alvo) alvo.textContent = mensagem;
    if (mensagem) campo.setAttribute("aria-invalid", "true");
    else campo.removeAttribute("aria-invalid");
  }
  // Campos gerais (fora das peças)
  for (const chave of ["data", "validade", "descontoPercentual", "descontoValor", "acrescimo"]) {
    const mensagem = visivel(chave) ? erros[chave] ?? "" : "";
    $(`${chave}Erro`).textContent = mensagem;
    $(chave).toggleAttribute("aria-invalid", Boolean(mensagem));
  }
  $("clienteErro").textContent = visivel("cliente") ? erros.cliente ?? "" : "";
  $("pecasErro").textContent = visivel("pecas") ? erros.pecas ?? "" : "";
  if (estado.conferido) desenharPendencias();
}

function rotuloDoCampo(chave) {
  if (chave === "cliente") return { texto: "Cliente", alvo: $("buscaCliente") };
  if (chave === "pecas") return { texto: "Peças", alvo: $("adicionarPeca") };
  if (["data", "validade", "descontoPercentual", "descontoValor", "acrescimo", "total"].includes(chave)) {
    const alvo = $(chave === "total" ? "descontoValor" : chave);
    return { texto: editor.querySelector(`label[for="${alvo.id}"]`)?.textContent.replace("*", "").trim(), alvo };
  }
  const alvo = editor.querySelector(`[data-chave="${CSS.escape(chave)}"]`);
  const peca = alvo?.closest(".orc-peca")?.querySelector("h3")?.firstChild?.textContent;
  const label = alvo ? editor.querySelector(`label[for="${alvo.id}"]`)?.textContent.trim() : "";
  const servicoGeral = alvo?.closest("#servicosGerais") ? "Serviços do orçamento" : null;
  return { texto: [peca ?? servicoGeral, label].filter(Boolean).join(" · "), alvo };
}

function desenharPendencias() {
  const { erros } = estado.resultado;
  const chaves = Object.keys(erros);
  $("pendencias").hidden = false;
  $("pendencias").classList.toggle("ok", !chaves.length);
  $("pendenciasTitulo").textContent = chaves.length
    ? `${chaves.length === 1 ? "1 pendência" : `${chaves.length} pendências`}`
    : "Tudo certo: o orçamento está completo.";
  $("pendenciasLista").innerHTML = chaves.map((chave, i) => {
    const { texto } = rotuloDoCampo(chave);
    return `<li><button type="button" class="link-pendencia" data-pendencia="${escapar(chave)}"><strong>${escapar(texto ?? "")}</strong>: ${escapar(erros[chave])}</button></li>`;
  }).join("");
}

// ---------------------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------------------
function escolherCliente(c) {
  estado.orcamento = { ...estado.orcamento, cliente: { id: c.id, nome: c.nome, documento: c.documento, cidade: c.cidade, uf: c.uf, telefone: c.telefone, whatsapp: c.whatsapp } };
  estado.tocados.add("cliente");
  desenharCliente();
  recalcular();
  $("trocarCliente").focus();
}

async function cadastrarCliente(termo) {
  const salvo = await estado.dialogoCliente.abrir(null, { nomeInicial: /\d{3}/.test(termo) ? "" : termo });
  if (salvo) escolherCliente(salvo);
  else $("buscaCliente").focus();
}

$("trocarCliente").addEventListener("click", () => {
  estado.orcamento = { ...estado.orcamento, cliente: null };
  desenharCliente();
  recalcular();
  $("buscaCliente").value = "";
  $("buscaCliente").focus();
});

$("editarCliente").addEventListener("click", async () => {
  try {
    const completo = await estado.repos.clientes.buscar(estado.orcamento.cliente.id);
    if (!completo) throw new Error("Cliente não encontrado. Ele pode ter sido excluído.");
    const salvo = await estado.dialogoCliente.abrir(completo);
    if (salvo) escolherCliente(salvo);
  } catch (erro) {
    avisar(erro.message, "erro");
  }
});

// ---------------------------------------------------------------------------
// Eventos do editor (delegação: um ouvinte para todos os campos)
// ---------------------------------------------------------------------------
const pecaDo = (el) => el.closest("[data-peca]")?.dataset.peca ?? null;

editor.addEventListener("input", (e) => {
  const el = e.target;
  const o = estado.orcamento;
  if (el.dataset.geral) {
    estado.orcamento = { ...o, [el.dataset.geral]: el.value };
    if (el.type === "date") estado.tocados.add(el.dataset.geral);
  } else if (el.dataset.servicoQtd) {
    const linha = el.closest(".orc-servico");
    estado.orcamento = atualizarServico(o, linha.dataset.peca || null, el.dataset.servicoQtd, { quantidade: el.value });
  } else if (el.dataset.campo && pecaDo(el)) {
    const uid = pecaDo(el);
    estado.orcamento = atualizarPeca(o, uid, { [el.dataset.campo]: el.value });
    if (el.dataset.campo === "nome") $(`${uid}-tituloNome`).textContent = el.value.trim() ? ` · ${el.value.trim()}` : "";
  } else {
    return;
  }
  recalcular();
});

editor.addEventListener("change", (e) => {
  const el = e.target;
  const tipo = el.dataset.escolher;
  if (!tipo) return;
  const item = el.value ? estado.catalogo.porId.get(el.value) : null;
  if (el.value && !item) return; // opção "(preço copiado)": mantém a cópia
  const idFoco = el.id;
  if (tipo === "material" || tipo === "acabamento") {
    const uid = pecaDo(el);
    estado.orcamento = tipo === "material" ? escolherMaterial(estado.orcamento, uid, item) : escolherAcabamento(estado.orcamento, uid, item);
    desenharPeca(uid);
  } else {
    const linha = el.closest(".orc-servico");
    const uidPeca = linha.dataset.peca || null;
    estado.orcamento = escolherServico(estado.orcamento, uidPeca, linha.dataset.servico, item);
    if (uidPeca) desenharPeca(uidPeca);
    else desenharServicosGerais();
  }
  estado.tocados.add(el.dataset.chave);
  recalcular();
  $(idFoco)?.focus();
});

// Ao sair de um campo: marca como visitado e mostra o valor no formato brasileiro.
editor.addEventListener("focusout", (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;
  const chave = el.dataset.chave ?? el.dataset.geral;
  if (!chave) return;
  estado.tocados.add(chave);

  let formatado = null;
  const campo = el.dataset.campo;
  if (campo === "comprimento" || campo === "largura") {
    const mm = lerMetros(el.value);
    if (Number.isSafeInteger(mm) && mm > 0) formatado = formatarMetros(mm);
  } else if (campo === "acabamentoQuantidade" || el.dataset.servicoQtd) {
    const q = lerQuantidadeDecimal(el.value);
    const inteiro = el.inputMode === "numeric";
    if (Number.isSafeInteger(q) && q > 0) formatado = inteiro ? (q % 1000 === 0 ? String(q / 1000) : null) : formatarQuantidade(q);
  } else if (el.hasAttribute("data-moeda")) {
    const c = lerReais(el.value);
    if (c !== null && c >= 0) formatado = formatarReais(c, { simbolo: false });
  }
  if (formatado !== null && formatado !== el.value) {
    el.value = formatado;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    mostrarErros();
  }
});

editor.addEventListener("click", async (e) => {
  const botao = e.target.closest("[data-acao], [data-pendencia]");
  if (!botao) return;
  if (botao.dataset.pendencia) {
    const { alvo } = rotuloDoCampo(botao.dataset.pendencia);
    alvo?.scrollIntoView({ block: "center" });
    alvo?.focus();
    return;
  }
  const alvo = botao.dataset.alvo;
  const o = estado.orcamento;
  switch (botao.dataset.acao) {
    case "adicionarServico": {
      estado.orcamento = adicionarServico(o, alvo);
      desenharPeca(alvo);
      const nova = estado.orcamento.pecas.find((p) => p.uid === alvo).servicos.at(-1);
      recalcular();
      $(`${nova.uid}-servico`).focus();
      break;
    }
    case "removerServico": {
      const linha = botao.closest(".orc-servico");
      const uidPeca = linha.dataset.peca || null;
      estado.orcamento = removerServico(o, uidPeca, alvo);
      if (uidPeca) {
        desenharPeca(uidPeca);
        recalcular();
        editor.querySelector(`[data-acao="adicionarServico"][data-alvo="${uidPeca}"]`).focus();
      } else {
        desenharServicosGerais();
        recalcular();
        $("adicionarServicoGeral").focus();
      }
      break;
    }
    case "duplicar": {
      estado.orcamento = duplicarPeca(o, alvo);
      const i = estado.orcamento.pecas.findIndex((p) => p.uid === alvo);
      desenharPecas();
      recalcular();
      const copia = estado.orcamento.pecas[i + 1];
      $(`${copia.uid}-nome`).focus();
      avisar(`Peça ${i + 1} duplicada como peça ${i + 2}.`);
      break;
    }
    case "removerPeca": {
      const i = o.pecas.findIndex((p) => p.uid === alvo);
      const p = o.pecas[i];
      const preenchida = p.nome.trim() || p.material || p.comprimento || p.servicos.length;
      if (preenchida && !(await confirmar({ titulo: `Remover a peça ${i + 1}?`, mensagem: `${p.nome.trim() || "A peça"} e os serviços dela saem do orçamento.`, confirmar: "Remover peça", perigo: true }))) return;
      estado.orcamento = removerPeca(estado.orcamento, alvo);
      desenharPecas();
      recalcular();
      const proxima = estado.orcamento.pecas[Math.min(i, estado.orcamento.pecas.length - 1)];
      (proxima ? $(`${proxima.uid}-nome`) : $("adicionarPeca")).focus();
      break;
    }
    case "subir":
    case "descer": {
      estado.orcamento = moverPeca(o, alvo, botao.dataset.acao === "subir" ? -1 : 1);
      desenharPecas();
      recalcular();
      const mesmo = editor.querySelector(`[data-acao="${botao.dataset.acao}"][data-alvo="${alvo}"]`);
      (mesmo && !mesmo.disabled ? mesmo : $(`${alvo}-nome`)).focus();
      break;
    }
    default:
  }
});

$("adicionarPeca").addEventListener("click", () => {
  estado.orcamento = adicionarPeca(estado.orcamento);
  desenharPecas();
  recalcular();
  $(`${estado.orcamento.pecas.at(-1).uid}-nome`).focus();
});

$("adicionarServicoGeral").addEventListener("click", () => {
  estado.orcamento = adicionarServico(estado.orcamento, null);
  desenharServicosGerais();
  recalcular();
  $(`${estado.orcamento.servicosGerais.at(-1).uid}-servico`).focus();
});

/** Mostra todas as pendências e leva o foco à primeira. Devolve true se não houver nenhuma. */
function conferir() {
  estado.conferido = true;
  recalcular();
  $("pendencias").scrollIntoView({ block: "nearest" });
  const primeira = $("pendenciasLista").querySelector("button");
  (primeira ?? $("pendencias")).focus();
  return !primeira;
}

$("conferir").addEventListener("click", () => {
  if (conferir()) avisar("Orçamento completo. Já pode salvar.");
});

$("salvar").addEventListener("click", async () => {
  if (estado.salvando) return;
  $("erroSalvar").hidden = true;
  if (!conferir()) {
    avisar("Resolva as pendências antes de salvar.", "erro");
    return;
  }
  const botao = $("salvar");
  estado.salvando = true;
  botao.disabled = true;
  const rotulo = botao.textContent;
  botao.textContent = "Salvando…";
  editor.setAttribute("aria-busy", "true");
  try {
    const dados = montarDadosSalvar(estado.orcamento, { empresa: empresa() });
    if (MODO === "editar") {
      await estado.repos.orcamentos.atualizar(estado.base.id, estado.base.versao, dados);
      estado.salvo = true;
      location.assign(`orcamento-ver.html?id=${encodeURIComponent(estado.base.id)}&salvo=editado`);
      return;
    }
    const salvo = await estado.repos.orcamentos.salvar(dados);
    estado.salvo = true;
    location.assign(`orcamento-ver.html?id=${encodeURIComponent(salvo.id)}&salvo=${MODO === "duplicar" ? "copia" : "1"}${salvo.repetido ? "&repetido=1" : ""}`);
  } catch (erro) {
    // Os dados continuam na tela. Tentar de novo usa a mesma chave: se a primeira
    // tentativa chegou ao banco, ele devolve o orçamento já salvo em vez de criar outro.
    $("erroSalvar").innerHTML = `<p><strong>Não foi possível salvar.</strong> <span></span></p>`;
    $("erroSalvar").querySelector("span").textContent = erro.tipo === "conflito"
      ? `${erro.message} Suas alterações continuam na tela, mas não podem ser salvas sobre a versão nova.`
      : `${erro.message} Seus dados continuam na tela: corrija ou tente salvar de novo.`;
    if (erro.tipo === "conflito") {
      $("erroSalvar").insertAdjacentHTML("beforeend", '<button type="button" class="botao botao-secundario botao-pequeno" id="recarregarVersao">Descartar e abrir a versão atual</button>');
      $("recarregarVersao").addEventListener("click", () => { estado.salvo = true; location.reload(); });
    }
    $("erroSalvar").hidden = false;
    $("erroSalvar").scrollIntoView({ block: "nearest" });
    estado.salvando = false;
    botao.disabled = false;
    botao.textContent = rotulo;
    editor.setAttribute("aria-busy", "false");
    botao.focus();
  }
});

$("limpar").addEventListener("click", async () => {
  if (temConteudo(estado.orcamento) && !(await confirmar({ titulo: "Limpar o orçamento?", mensagem: "Tudo o que foi preenchido será apagado.", confirmar: "Limpar", perigo: true }))) return;
  novoEditor();
  desenharTudo();
  $("pendencias").hidden = true;
  $("buscaCliente").value = "";
  $("buscaCliente").focus();
});

// Avisa antes de sair da página com um orçamento em montagem que ainda não foi salvo.
window.addEventListener("beforeunload", (e) => {
  if (alterado()) {
    e.preventDefault();
    e.returnValue = "";
  }
});

iniciar();
