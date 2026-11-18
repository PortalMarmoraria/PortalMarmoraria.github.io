/**
 * Tela de um orçamento salvo (orcamento-ver.html?id=...).
 *
 * Mostra SOMENTE o que foi gravado: nome, código, unidade e preço de cada
 * material, acabamento e serviço do dia em que o orçamento foi salvo. Não lê
 * os cadastros atuais, então reajustes posteriores não aparecem aqui.
 *
 * Ações (Etapa 11): editar (só rascunho e enviado), duplicar, mudar o status
 * (regras em core/status.js, conferidas também pelo banco) e excluir rascunho.
 */
import { formatarReais, formatarPercentual } from "../core/dinheiro.js";
import { formatarArea, formatarMetros, formatarQuantidade } from "../core/medidas.js";
import { unidadeCurta, rotuloCategoria } from "../core/produto.js";
import { cobrancaServico } from "../core/servico.js";
import { cobrancaAcabamento } from "../core/acabamento.js";
import { formatarDocumento } from "../core/documentos.js";
import { obterCliente } from "../dados/supabase.js";
import { exigir } from "../ui/acesso.js";
import { pode } from "../core/permissoes.js";
import { criarRepositorioOrcamentos } from "../dados/orcamentos.js";
import { rotuloStatus, classeStatus, podeEditar, podeExcluir, transicoesDe, ACAO_STATUS } from "../core/status.js";
import { escapar, formatarDataIso, formatarDataHora } from "../ui/formatos.js";
import { confirmar } from "../ui/dialogo.js";
import { avisar } from "../ui/aviso.js";

const $ = (id) => document.getElementById(id);
const R = (c) => formatarReais(c ?? 0);
const estado = { repo: null, orcamento: null, ocupado: false };
const parametros = new URLSearchParams(location.search);

// "Voltar" mantém os filtros do Histórico de onde o usuário veio.
try {
  const origem = new URL(document.referrer);
  if (origem.origin === location.origin && origem.pathname.endsWith("/historico.html")) $("voltar").href = origem.href;
} catch { /* sem página de origem */ }

function mostrarErro(mensagem, { tentar = true } = {}) {
  $("erroGeral").innerHTML = `<p></p>${tentar ? '<button type="button" class="botao botao-secundario botao-pequeno">Tentar novamente</button>' : ""}`;
  $("erroGeral").querySelector("p").textContent = mensagem;
  $("erroGeral").querySelector("button")?.addEventListener("click", iniciar, { once: true });
  $("erroGeral").hidden = false;
  $("detalhe").hidden = true;
}

async function iniciar() {
  $("erroGeral").hidden = true;
  const id = parametros.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    mostrarErro("Orçamento não informado. Abra-o a partir do Histórico.", { tentar: false });
    return;
  }
  let orcamento;
  try {
    estado.repo ??= criarRepositorioOrcamentos(await obterCliente());
    estado.usuario = exigir("verOrcamentos");   // o banco só entrega o orçamento se a conta puder lê-lo
    if (!estado.usuario) return;
    orcamento = await carregar(id);
  } catch (erro) {
    mostrarErro(erro.message);
    return;
  }
  if (!orcamento) {
    mostrarErro("Orçamento não encontrado. Ele pode ter sido excluído ou ser de uma empresa que você não acessa.", { tentar: false });
    return;
  }
  desenhar(orcamento);
}

/** Orçamento + histórico de status + número do original (se for cópia). */
async function carregar(id) {
  const orcamento = await estado.repo.buscar(id);
  if (!orcamento) return null;
  const [historico, origem] = await Promise.all([
    estado.repo.historicoStatus(id),
    orcamento.origemId ? estado.repo.numeroDe(orcamento.origemId) : null,
  ]);
  return { ...orcamento, historicoStatus: historico, origemNumero: origem };
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
const item = (rotulo, valor, { largo = false, texto = false } = {}) =>
  valor ? `<div${largo ? ' class="ver-largo"' : ""}><dt>${rotulo}</dt><dd${texto ? ' class="ver-texto"' : ""}>${valor}</dd></div>` : "";

function dadosHtml(o) {
  const c = o.cliente ?? {};
  const contato = [c.whatsapp || c.telefone, c.email].filter(Boolean).map(escapar).join(" · ");
  const local = [c.cidade, c.uf].filter(Boolean).map(escapar).join("/");
  return [
    item("Cliente", `<strong>${escapar(c.nome)}</strong>${c.documento ? `<span class="ver-linha-detalhe num">${escapar(formatarDocumento(c.documento))}</span>` : ""}`),
    item("Contato", [contato, local].filter(Boolean).join("<br>")),
    item("Data", `<span class="num">${formatarDataIso(o.data)}</span>`),
    item("Validade", o.validade ? `<span class="num">${formatarDataIso(o.validade)}</span>` : "Não informada"),
    item("Empresa", escapar(o.empresa)),
    item("Descrição do serviço", o.descricao ? escapar(o.descricao) : "", { largo: true }),
    item("Duplicado de", o.origemId && o.origemNumero ? `<a href="orcamento-ver.html?id=${encodeURIComponent(o.origemId)}" class="num">${escapar(o.origemNumero)}</a>` : ""),
  ].join("");
}

/** Uma linha de cobrança: título, detalhe do cálculo e valor à direita. */
const linhaHtml = (titulo, detalhe, valor) => `
  <li>
    <div class="ver-linha-texto">
      <span class="ver-linha-titulo">${titulo}</span>
      ${detalhe ? `<span class="ver-linha-detalhe">${detalhe}</span>` : ""}
    </div>
    <span class="ver-linha-valor num">${R(valor)}</span>
  </li>`;

const pecas = (q) => (q === 1 ? "1 peça" : `${q} peças`);
const nr = (texto) => `<span class="nr">${texto}</span>`;   // não quebra no meio ("R$ 35,00")

/** Como o material foi calculado, com os números gravados. */
function calculoMaterial(p) {
  const { unidade, precoCentavos } = p.produto;
  const preco = nr(`${R(precoCentavos)}/${unidadeCurta(unidade)}`);
  if (unidade === "m2") {
    return `${nr(`${formatarMetros(p.comprimentoMm)} × ${formatarMetros(p.larguraMm)} m`)} = ${nr(`${formatarArea(p.comprimentoMm * p.larguraMm)} m²`)} × ${pecas(p.quantidade)} × ${preco}`;
  }
  if (unidade === "ml") return `${nr(`${formatarMetros(p.comprimentoMm)} m`)} × ${pecas(p.quantidade)} × ${preco}`;
  return `${nr(`${p.quantidade} ${unidadeCurta(unidade)}`)} × ${preco}`;
}

/** "3,10 m por peça × 2 peças × R$ 35,00" / "R$ 180,00 fixo" */
function calculoCobranca(unidade, quantidadeMil, valorCentavos, quantidadePecas, curto) {
  const valor = nr(R(valorCentavos));
  const porPeca = quantidadePecas === null ? "" : ` × ${pecas(quantidadePecas)}`;
  if (unidade === "fixo") return `${valor} fixo${quantidadePecas === null ? "" : " por peça"}${porPeca}`;
  const qtd = unidade === "un" ? String(quantidadeMil / 1000) : formatarQuantidade(quantidadeMil);
  return `${nr(`${qtd} ${curto}`)}${quantidadePecas === null ? "" : " por peça"}${porPeca} × ${valor}`;
}

function pecaHtml(p) {
  const m = p.produto;
  const espessura = m.espessuraMm ? ` · ${String(m.espessuraMm).replace(".", ",")} mm` : "";
  const linhas = [
    linhaHtml(`${escapar(m.codigo)} · ${escapar(m.nome)}`, `${escapar(rotuloCategoria(m.categoria))}${espessura} · ${calculoMaterial(p)}`, p.valorMaterialCentavos),
  ];
  if (p.acabamento) {
    const a = p.acabamento;
    linhas.push(linhaHtml(`Acabamento · ${escapar(a.nome)}`, calculoCobranca(a.unidade, a.quantidadeMil, a.valorCentavos, p.quantidade, cobrancaAcabamento(a.unidade)?.curto ?? a.unidade), p.valorAcabamentoCentavos));
  }
  for (const s of p.servicos) {
    linhas.push(linhaHtml(`Serviço · ${escapar(s.nome)}`, calculoCobranca(s.unidade, s.quantidadeMil, s.valorCentavos, p.quantidade, cobrancaServico(s.unidade)?.curto ?? s.unidade), s.totalCentavos));
  }
  return `
    <article class="ver-peca" aria-labelledby="peca-${p.id}">
      <header class="ver-peca-cabecalho">
        <h3 id="peca-${p.id}">${p.ordem}. ${escapar(p.nome)}${p.tipo ? ` <span class="ver-peca-tipo">· ${escapar(p.tipo)}</span>` : ""}</h3>
        <span class="ver-peca-subtotal">Subtotal <strong class="num">${R(p.subtotalCentavos)}</strong></span>
      </header>
      <ul class="ver-linhas">${linhas.join("")}</ul>
      ${p.observacoes ? `<p class="ver-peca-obs ver-texto">${escapar(p.observacoes)}</p>` : ""}
    </article>`;
}

const geralHtml = (s) => linhaHtml(escapar(s.nome), calculoCobranca(s.unidade, s.quantidadeMil, s.valorCentavos, null, cobrancaServico(s.unidade)?.curto ?? s.unidade), s.totalCentavos);

function totaisHtml(o) {
  const t = o.totais;
  const descontoPercentual = t.descontos - o.descontoValorCentavos;
  const linha = (rotulo, valor, classe = "") => `<div${classe ? ` class="${classe}"` : ""}><dt>${rotulo}</dt><dd class="num">${valor}</dd></div>`;
  return [
    linha("Materiais", R(t.materiais)),
    linha("Acabamentos", R(t.acabamentos)),
    linha("Serviços", R(t.servicos)),
    linha("Subtotal", R(t.subtotal), "orc-subtotal"),
    o.descontoPercentual ? linha(`Desconto de ${formatarPercentual(o.descontoPercentual)}`, `−${R(descontoPercentual)}`) : "",
    o.descontoValorCentavos ? linha("Desconto em reais", `−${R(o.descontoValorCentavos)}`) : "",
    o.acrescimoCentavos ? linha("Acréscimo", R(o.acrescimoCentavos)) : "",
    linha("Total", R(t.total), "orc-total"),
  ].join("");
}

function desenhar(o) {
  document.title = `Orçamento ${o.numero} · Portal Marmoraria`;
  $("numero").textContent = o.numero;
  $("status").textContent = rotuloStatus(o.status);
  $("status").className = `selo ${classeStatus(o.status)}`;
  $("cabecalhoNumero").hidden = false;

  $("dados").innerHTML = dadosHtml(o);
  $("pecas").innerHTML = o.pecas.map(pecaHtml).join("");
  $("secaoGerais").hidden = !o.servicosGerais.length;
  $("gerais").innerHTML = o.servicosGerais.map(geralHtml).join("");
  const condicoes = [
    item("Condições de pagamento", o.condicoesPagamento ? escapar(o.condicoesPagamento) : "", { largo: true, texto: true }),
    item("Observações", o.observacoes ? escapar(o.observacoes) : "", { largo: true, texto: true }),
  ].join("");
  $("secaoCondicoes").hidden = !condicoes;
  $("condicoes").innerHTML = condicoes;
  $("totais").innerHTML = totaisHtml(o);
  const alteradoDepois = o.atualizadoEm && o.versao > 1;
  $("preservado").innerHTML = `<strong>Criado em ${formatarDataHora(o.criadoEm)}${alteradoDepois ? `; última alteração em ${formatarDataHora(o.atualizadoEm)}` : ""}.</strong> Os preços são os copiados ao montar o orçamento; reajustes feitos depois nos cadastros não o alteram.`;

  desenharAcoes(o);
  $("historicoStatus").innerHTML = o.historicoStatus.map((h) => `<li>
      <span>${h.de ? `${escapar(rotuloStatus(h.de))} → <strong>${escapar(rotuloStatus(h.para))}</strong>` : `Criado como <strong>${escapar(rotuloStatus(h.para))}</strong>`}</span>
      <span class="num">${formatarDataHora(h.em)}</span></li>`).join("");

  const salvo = parametros.get("salvo");
  if (salvo) {
    const n = `<strong>${escapar(o.numero)}</strong>`;
    $("salvo").innerHTML = parametros.get("repetido") === "1"
      ? `<p>Este orçamento já tinha sido salvo antes como ${n} (a primeira tentativa chegou ao banco). Nenhuma cópia foi criada. Confira os dados abaixo.</p>`
      : salvo === "editado" ? `<p>Alterações salvas no orçamento ${n}.</p>`
        : salvo === "copia" ? `<p>Cópia salva como ${n} (rascunho). O original não mudou.</p>`
          : `<p>Orçamento ${n} salvo como rascunho.</p>`;
    $("salvo").hidden = false;
    // Recarregar a página não repete a mensagem.
    history.replaceState(null, "", `?id=${encodeURIComponent(o.id)}`);
  }
  $("detalhe").hidden = false;
  $("detalhe").setAttribute("aria-busy", "false");
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------
const CONFIRMACAO = {
  aprovado: "O orçamento fica travado para edição. Para mudar depois, será preciso duplicá-lo.",
  recusado: "O orçamento fica travado para edição. Se o cliente voltar a negociar, ele pode voltar para enviado.",
  cancelado: "O orçamento fica travado e o status não muda mais. Para retomar, será preciso duplicá-lo.",
};

function desenharAcoes(o) {
  estado.orcamento = o;
  const id = encodeURIComponent(o.id);
  // Permissões da conta na empresa do orçamento: editar/mudar status, duplicar e excluir (o banco confere de novo).
  const u = estado.usuario;
  const alvo = { empresa: o.empresa };
  const editavel = pode(u, "orcamentos.editar", alvo);
  const duplicavel = pode(u, "orcamentos.criar", alvo);
  $("editar").hidden = !(podeEditar(o.status) && editavel);
  $("duplicar").hidden = !duplicavel;
  $("editar").href = `orcamento.html?editar=${id}`;
  $("duplicar").href = `orcamento.html?duplicar=${id}`;
  $("resumo").href = `resumo.html?id=${id}`;
  $("duplicar").className = `botao ${podeEditar(o.status) ? "botao-secundario" : "botao-primario"}`;
  $("travado").hidden = podeEditar(o.status);
  $("travado").textContent = `Orçamento ${rotuloStatus(o.status).toLowerCase()}: não pode ser editado. Para mudar, duplique-o.`;
  const destinos = editavel ? transicoesDe(o.status) : [];
  $("tituloStatus").closest(".ver-status").hidden = !editavel;
  if (!editavel) {
    $("travado").hidden = false;
    $("travado").textContent = "Sua conta pode consultar este orçamento, mas não editá-lo nem mudar o status.";
  }
  $("botoesStatus").innerHTML = destinos.map((s) =>
    `<button type="button" class="botao botao-secundario botao-pequeno" data-status="${s}">${escapar(ACAO_STATUS[s])}</button>`).join("");
  $("semTransicao").hidden = destinos.length > 0;
  $("excluir").hidden = !(podeExcluir(o.status) && pode(u, "orcamentos.excluir", alvo));
}

function mostrarErroAcao(erro) {
  $("erroAcao").innerHTML = "<p></p>";
  $("erroAcao").querySelector("p").textContent = erro.message;
  if (erro.tipo === "conflito") {
    $("erroAcao").insertAdjacentHTML("beforeend", '<button type="button" class="botao botao-secundario botao-pequeno" id="recarregar">Ver a versão atual</button>');
    $("recarregar").addEventListener("click", () => location.reload());
  }
  $("erroAcao").hidden = false;
}

async function executarAcao(fn) {
  if (estado.ocupado) return;
  estado.ocupado = true;
  $("erroAcao").hidden = true;
  $("detalhe").setAttribute("aria-busy", "true");
  try {
    await fn();
  } catch (erro) {
    mostrarErroAcao(erro);
  } finally {
    estado.ocupado = false;
    $("detalhe").setAttribute("aria-busy", "false");
  }
}

$("botoesStatus").addEventListener("click", (e) => {
  const botao = e.target.closest("[data-status]");
  if (!botao) return;
  const o = estado.orcamento;
  const novo = botao.dataset.status;
  executarAcao(async () => {
    if (CONFIRMACAO[novo] && !(await confirmar({
      titulo: `${ACAO_STATUS[novo]}: ${o.numero}?`,
      mensagem: CONFIRMACAO[novo],
      confirmar: ACAO_STATUS[novo],
      perigo: novo === "cancelado",
    }))) return;
    await estado.repo.alterarStatus(o.id, o.versao, novo);
    const atualizado = await carregar(o.id);
    desenhar(atualizado);
    avisar(`Orçamento ${o.numero}: ${rotuloStatus(novo).toLowerCase()}.`);
    $("tituloStatus").scrollIntoView({ block: "nearest" });
  });
});

$("excluir").addEventListener("click", () => {
  const o = estado.orcamento;
  executarAcao(async () => {
    const ok = await confirmar({
      titulo: `Excluir o rascunho ${o.numero}?`,
      mensagem: "O orçamento, as peças e os serviços dele serão apagados definitivamente. O número não será reaproveitado.",
      confirmar: "Excluir definitivamente",
      perigo: true,
    });
    if (!ok) return;
    await estado.repo.excluir(o.id);
    location.assign(`historico.html?excluido=${encodeURIComponent(o.numero)}`);
  });
});

iniciar();
