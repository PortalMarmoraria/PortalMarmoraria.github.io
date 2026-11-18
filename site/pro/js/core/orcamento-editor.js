/**
 * Estado do EDITOR de orçamento e conversão para o motor de cálculo.
 * Arquivo puro (sem DOM, sem banco): testado em testes/unidade/orcamento-editor.test.js.
 *
 * O editor guarda os campos como TEXTO, do jeito que o usuário digitou
 * ("2,5", "0,60"), para não reformatar enquanto ele digita. A conversão para
 * inteiros (mm, centavos) acontece em montarEntradaCalculo().
 *
 * PRESERVAÇÃO DE PREÇOS: ao escolher um material, acabamento ou serviço, o
 * editor copia para a peça o nome, a unidade e o preço daquele momento
 * (snapshot). O cálculo usa essa cópia, nunca o cadastro atual. É essa cópia
 * que é salva (Etapa 10) e que mantém orçamentos antigos inalterados.
 *
 * SALVAMENTO: montarDadosSalvar() converte o editor no formato da função
 * mpro.salvar_orcamento (inteiros: centavos, mm, milésimos). O banco recalcula
 * tudo e recusa a gravação se o total for diferente do mostrado na tela.
 */
import { lerReais, formatarReais } from "./dinheiro.js";
import { lerMetros, lerQuantidadeDecimal, lerInteiro, lerDecimal, formatarMetros, formatarQuantidade } from "./medidas.js";
import { calcularOrcamento } from "./calculo.js";

export const TIPOS_PECA = Object.freeze([
  "Bancada", "Ilha", "Pia", "Lavatório", "Soleira", "Peitoril", "Escada", "Degrau", "Rodabanca", "Saia", "Nicho", "Mesa", "Outro",
]);

let contador = 0;
/** Identificador local (só no navegador) para cada peça e serviço. */
export const novoUid = () => `u${Date.now().toString(36)}${(contador++).toString(36)}`;

/** Data de hoje no formato do campo date (AAAA-MM-DD), no fuso do usuário. */
export function hojeIso(agora = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}

/**
 * uuid v4 com crypto.getRandomValues (funciona também fora de HTTPS, ex.:
 * http://192.168.0.10, onde crypto.randomUUID não existe).
 */
export function novoUuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function novoServicoLinha() {
  return { uid: novoUid(), servico: null, quantidade: "1" };
}

export function novaPeca() {
  return {
    uid: novoUid(), nome: "", tipo: "", material: null, comprimento: "", largura: "", quantidade: "1",
    acabamento: null, acabamentoQuantidade: "", servicos: [], observacoes: "",
  };
}

export function novoOrcamento({ hoje = hojeIso() } = {}) {
  return {
    chave: novoUuid(),   // identifica este orçamento em montagem: salvar duas vezes não cria dois
    cliente: null, data: hoje, validade: "", descricao: "", condicoesPagamento: "", observacoes: "",
    pecas: [novaPeca()], servicosGerais: [], descontoPercentual: "", descontoValor: "", acrescimo: "",
  };
}

// ---------------------------------------------------------------------------
// Cópias (snapshots) dos cadastros
// ---------------------------------------------------------------------------
export const copiaMaterial = (p) => ({
  id: p.id, codigo: p.codigo, nome: p.nome, categoria: p.categoria, unidade: p.unidade,
  espessuraMm: p.espessura_mm ?? null, precoCentavos: p.vendaCentavos,
});
export const copiaAcabamento = (a) => ({ id: a.id, nome: a.nome, unidade: a.unidade_cobranca, valorCentavos: a.valorCentavos });
export const copiaServico = (s) => ({ id: s.id, nome: s.nome, unidade: s.unidade_cobranca, valorCentavos: s.valorCentavos });

// ---------------------------------------------------------------------------
// Operações com peças (todas devolvem um NOVO orçamento; o original não muda)
// ---------------------------------------------------------------------------
export function adicionarPeca(orcamento) {
  return { ...orcamento, pecas: [...orcamento.pecas, novaPeca()] };
}

/** Duplica a peça logo abaixo dela, com novos identificadores. */
export function duplicarPeca(orcamento, uid) {
  const i = orcamento.pecas.findIndex((p) => p.uid === uid);
  if (i < 0) return orcamento;
  const original = orcamento.pecas[i];
  const copia = {
    ...structuredClone(original),
    uid: novoUid(),
    nome: original.nome ? `${original.nome} (cópia)` : "",
    servicos: original.servicos.map((s) => ({ ...structuredClone(s), uid: novoUid() })),
  };
  const pecas = [...orcamento.pecas];
  pecas.splice(i + 1, 0, copia);
  return { ...orcamento, pecas };
}

export function removerPeca(orcamento, uid) {
  return { ...orcamento, pecas: orcamento.pecas.filter((p) => p.uid !== uid) };
}

/** Move a peça uma posição para cima (-1) ou para baixo (+1). */
export function moverPeca(orcamento, uid, direcao) {
  const i = orcamento.pecas.findIndex((p) => p.uid === uid);
  const j = i + direcao;
  if (i < 0 || j < 0 || j >= orcamento.pecas.length) return orcamento;
  const pecas = [...orcamento.pecas];
  [pecas[i], pecas[j]] = [pecas[j], pecas[i]];
  return { ...orcamento, pecas };
}

export function atualizarPeca(orcamento, uid, campos) {
  return { ...orcamento, pecas: orcamento.pecas.map((p) => (p.uid === uid ? { ...p, ...campos } : p)) };
}

/** Escolhe o material: copia preço e unidade; limpa medidas que a nova unidade não usa. */
export function escolherMaterial(orcamento, uid, produto) {
  const material = produto ? copiaMaterial(produto) : null;
  const unidade = material?.unidade;
  return atualizarPeca(orcamento, uid, {
    material,
    ...(unidade === "ml" ? { largura: "" } : {}),
    ...(unidade === "un" || unidade === "pc" ? { comprimento: "", largura: "" } : {}),
  });
}

export function escolherAcabamento(orcamento, uid, acabamento) {
  const copia = acabamento ? copiaAcabamento(acabamento) : null;
  return atualizarPeca(orcamento, uid, {
    acabamento: copia,
    acabamentoQuantidade: copia?.unidade === "un" ? "1" : copia?.unidade === "ml" ? orcamento.pecas.find((p) => p.uid === uid)?.acabamentoQuantidade ?? "" : "",
  });
}

// Serviços (da peça ou gerais). `uidPeca` null = serviço geral do orçamento.
function alterarListaServicos(orcamento, uidPeca, alterar) {
  if (uidPeca === null) return { ...orcamento, servicosGerais: alterar(orcamento.servicosGerais) };
  return { ...orcamento, pecas: orcamento.pecas.map((p) => (p.uid === uidPeca ? { ...p, servicos: alterar(p.servicos) } : p)) };
}
export const adicionarServico = (orcamento, uidPeca) => alterarListaServicos(orcamento, uidPeca, (lista) => [...lista, novoServicoLinha()]);
export const removerServico = (orcamento, uidPeca, uidServico) => alterarListaServicos(orcamento, uidPeca, (lista) => lista.filter((s) => s.uid !== uidServico));
export function atualizarServico(orcamento, uidPeca, uidServico, campos) {
  return alterarListaServicos(orcamento, uidPeca, (lista) => lista.map((s) => (s.uid === uidServico ? { ...s, ...campos } : s)));
}
export function escolherServico(orcamento, uidPeca, uidServico, servico) {
  const copia = servico ? copiaServico(servico) : null;
  return atualizarServico(orcamento, uidPeca, uidServico, { servico: copia, quantidade: "1" });
}

// ---------------------------------------------------------------------------
// Conversão para o motor de cálculo e validação do editor
// ---------------------------------------------------------------------------
const quantidadeServico = (s) => (s.servico?.unidade === "fixo" ? 1000 : lerQuantidadeDecimal(s.quantidade));

/** Converte o estado do editor (textos) na entrada do motor (inteiros). */
export function montarEntradaCalculo(orcamento) {
  return {
    pecas: orcamento.pecas.map((p) => ({
      material: p.material ? { unidade: p.material.unidade, precoCentavos: p.material.precoCentavos } : null,
      comprimentoMm: lerMetros(p.comprimento),
      larguraMm: lerMetros(p.largura),
      quantidade: lerInteiro(p.quantidade),
      acabamento: p.acabamento
        ? { unidade: p.acabamento.unidade, valorCentavos: p.acabamento.valorCentavos, quantidadeMil: p.acabamento.unidade === "fixo" ? 1000 : lerQuantidadeDecimal(p.acabamentoQuantidade) }
        : null,
      // Linhas de serviço ainda sem serviço escolhido são ignoradas (serviços são opcionais).
      servicos: p.servicos.filter((s) => s.servico).map((s) => ({ unidade: s.servico.unidade, valorCentavos: s.servico.valorCentavos, quantidadeMil: quantidadeServico(s) })),
    })),
    servicosGerais: orcamento.servicosGerais.filter((s) => s.servico).map((s) => ({ unidade: s.servico.unidade, valorCentavos: s.servico.valorCentavos, quantidadeMil: quantidadeServico(s) })),
    descontoPercentual: orcamento.descontoPercentual.trim() === "" ? 0 : lerDecimal(orcamento.descontoPercentual, 2),
    descontoValorCentavos: orcamento.descontoValor.trim() === "" ? 0 : (lerReais(orcamento.descontoValor) ?? Number.NaN),
    acrescimoCentavos: orcamento.acrescimo.trim() === "" ? 0 : (lerReais(orcamento.acrescimo) ?? Number.NaN),
  };
}

/**
 * Calcula e devolve os resultados indexados pelos identificadores do editor.
 * erros: { "<chave do campo>": "mensagem" }, com chaves como:
 *   "cliente", "data", "validade", "pecas", "<uidPeça>:nome", "<uidPeça>:comprimento",
 *   "<uidPeça>:acabamentoQuantidade", "<uidServiço>:quantidade", "descontoPercentual"…
 */
export function calcularEditor(orcamento, opcoes = {}) {
  const resultado = calcularOrcamento(montarEntradaCalculo(orcamento), opcoes);
  const erros = {};
  const definir = (chave, mensagem) => { if (!erros[chave]) erros[chave] = mensagem; };

  // Erros do motor → campos do editor
  const mapaCampo = { material: "material", comprimento: "comprimento", largura: "largura", quantidade: "quantidade", acabamento: "acabamento", "acabamento.quantidade": "acabamentoQuantidade", subtotal: "quantidade" };
  for (const e of resultado.erros) {
    if (e.peca !== undefined) {
      const peca = orcamento.pecas[e.peca];
      const servicos = peca.servicos.filter((s) => s.servico);
      const m = /^servicos\.(\d+)(\.quantidade)?$/.exec(e.campo);
      if (m) definir(`${servicos[Number(m[1])].uid}:${m[2] ? "quantidade" : "servico"}`, e.mensagem);
      else definir(`${peca.uid}:${mapaCampo[e.campo] ?? "material"}`, e.mensagem);
    } else if (e.servicoGeral !== undefined) {
      const linha = orcamento.servicosGerais.filter((s) => s.servico)[e.servicoGeral];
      definir(`${linha.uid}:quantidade`, e.mensagem);
    } else {
      definir({ descontoPercentual: "descontoPercentual", descontoValor: "descontoValor", acrescimo: "acrescimo" }[e.campo] ?? "total", e.mensagem);
    }
  }
  if (Number.isNaN(montarEntradaCalculo(orcamento).descontoValorCentavos)) erros.descontoValor = "Valor inválido. Exemplo: 50,00";
  if (Number.isNaN(montarEntradaCalculo(orcamento).acrescimoCentavos)) erros.acrescimo = "Valor inválido. Exemplo: 50,00";

  // Regras do editor (não são de cálculo)
  if (!orcamento.cliente) definir("cliente", "Escolha ou cadastre o cliente.");
  if (!orcamento.data) definir("data", "Informe a data do orçamento.");
  if (orcamento.validade && orcamento.data && orcamento.validade < orcamento.data) definir("validade", "A validade não pode ser anterior à data do orçamento.");
  if (!orcamento.pecas.length) definir("pecas", "Adicione pelo menos uma peça.");
  for (const p of orcamento.pecas) {
    if (!p.nome.trim()) definir(`${p.uid}:nome`, "Informe o nome da peça (ex.: Bancada principal).");
  }

  // Resultados por identificador
  const pecas = Object.fromEntries(orcamento.pecas.map((p, i) => {
    const r = resultado.pecas[i];
    const servicos = p.servicos.filter((s) => s.servico);
    return [p.uid, { ...r, servicosPorUid: Object.fromEntries(servicos.map((s, j) => [s.uid, r.servicos[j]?.valorTotal ?? 0])) }];
  }));
  const servicosGerais = Object.fromEntries(orcamento.servicosGerais.filter((s) => s.servico).map((s, j) => [s.uid, resultado.servicosGerais[j].valorTotal]));

  return { valido: Object.keys(erros).length === 0, erros, totais: resultado.totais, pecas, servicosGerais };
}

/** O usuário já começou a preencher? (para avisar antes de sair da página ou trocar de empresa) */
export function temConteudo(orcamento) {
  return Boolean(
    orcamento.cliente || orcamento.descricao.trim() || orcamento.observacoes.trim() || orcamento.condicoesPagamento.trim()
    || orcamento.servicosGerais.length || orcamento.pecas.length > 1
    || orcamento.pecas.some((p) => p.nome.trim() || p.material || p.comprimento || p.largura || p.acabamento || p.servicos.length),
  );
}

// ---------------------------------------------------------------------------
// Salvamento
// ---------------------------------------------------------------------------
const textoOuNulo = (t) => (String(t ?? "").trim() === "" ? null : String(t).trim());
const servicoParaSalvar = (s) => ({
  id: s.servico.id, unidade: s.servico.unidade, valor: s.servico.valorCentavos,
  quantidade_mil: s.servico.unidade === "fixo" ? 1000 : lerQuantidadeDecimal(s.quantidade),
});

/**
 * Dados para mpro.salvar_orcamento. Só funciona com o orçamento válido
 * (sem nenhuma pendência); caso contrário lança erro com as pendências.
 * @returns {object} p_dados
 */
export function montarDadosSalvar(orcamento, { empresa }) {
  const calculo = calcularEditor(orcamento);
  if (!calculo.valido) {
    const erro = new Error("O orçamento tem pendências. Use \"Conferir pendências\" para ver a lista.");
    erro.pendencias = calculo.erros;
    throw erro;
  }
  const entrada = montarEntradaCalculo(orcamento);
  return {
    empresa,
    chave: orcamento.chave,
    origem_id: orcamento.origemId ?? null,
    cliente_id: orcamento.cliente.id,
    data: orcamento.data,
    validade: orcamento.validade || null,
    descricao: textoOuNulo(orcamento.descricao),
    observacoes: textoOuNulo(orcamento.observacoes),
    condicoes_pagamento: textoOuNulo(orcamento.condicoesPagamento),
    desconto_percentual: entrada.descontoPercentual,
    desconto_valor: entrada.descontoValorCentavos,
    acrescimo: entrada.acrescimoCentavos,
    total_esperado: calculo.totais.total,
    pecas: orcamento.pecas.map((p, i) => {
      const e = entrada.pecas[i];
      const unidade = p.material.unidade;
      return {
        nome: p.nome.trim(),
        tipo: textoOuNulo(p.tipo),
        observacoes: textoOuNulo(p.observacoes),
        produto_id: p.material.id,
        unidade,
        preco: p.material.precoCentavos,
        comprimento_mm: unidade === "m2" || unidade === "ml" ? e.comprimentoMm : null,
        largura_mm: unidade === "m2" ? e.larguraMm : null,
        quantidade: e.quantidade,
        acabamento: p.acabamento
          ? { id: p.acabamento.id, unidade: p.acabamento.unidade, valor: p.acabamento.valorCentavos, quantidade_mil: e.acabamento.quantidadeMil }
          : null,
        servicos: p.servicos.filter((s) => s.servico).map(servicoParaSalvar),
      };
    }),
    servicos_gerais: orcamento.servicosGerais.filter((s) => s.servico).map(servicoParaSalvar),
  };
}

// ---------------------------------------------------------------------------
// Etapa 11: abrir um orçamento salvo no editor (editar ou duplicar)
// ---------------------------------------------------------------------------

/** "2026-11-11" + 15 → "2026-11-26" (calendário, sem fuso). */
export function somarDias(iso, dias) {
  const [a, m, d] = iso.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d + dias));
  return data.toISOString().slice(0, 10);
}
/** Dias entre duas datas AAAA-MM-DD. */
export function diasEntre(de, ate) {
  const utc = (iso) => { const [a, m, d] = iso.split("-").map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((utc(ate) - utc(de)) / 86_400_000);
}

const textoPercentual = (c) => {
  if (!c) return "";
  const resto = c % 100;
  return resto ? `${Math.trunc(c / 100)},${String(resto).padStart(2, "0").replace(/0$/, "")}` : String(c / 100);
};
const textoReais = (c) => (c ? formatarReais(c, { simbolo: false }) : "");
const textoQuantidade = (unidade, mil) => {
  if (unidade === "fixo" || mil === null || mil === undefined) return "";
  return unidade === "un" ? String(mil / 1000) : formatarQuantidade(mil);
};
const linhaSalva = (s) => ({
  uid: novoUid(),
  servico: { id: s.servicoId, nome: s.nome, unidade: s.unidade, valorCentavos: s.valorCentavos },
  quantidade: s.unidade === "fixo" ? "1" : textoQuantidade(s.unidade, s.quantidadeMil),
});

/**
 * Orçamento salvo (repositório, buscar()) → estado do editor.
 * Os preços são as CÓPIAS gravadas; nada é lido dos cadastros atuais.
 *   modo "editar":   mesma data; a tela grava com atualizar_orcamento.
 *   modo "duplicar": nova chave, data de hoje, mesma duração de validade,
 *                    ligado ao original (origemId); grava como novo rascunho.
 */
export function deOrcamentoSalvo(salvo, { modo = "editar", hoje = hojeIso() } = {}) {
  const duplicar = modo === "duplicar";
  const data = duplicar ? hoje : salvo.data;
  const validade = salvo.validade ? (duplicar ? somarDias(hoje, diasEntre(salvo.data, salvo.validade)) : salvo.validade) : "";
  const c = salvo.cliente ?? {};
  return {
    chave: novoUuid(),
    origemId: duplicar ? salvo.id : null,
    cliente: { id: c.id, nome: c.nome, documento: c.documento ?? null, cidade: c.cidade ?? null, uf: c.uf ?? null, telefone: c.telefone ?? null, whatsapp: c.whatsapp ?? null },
    data, validade,
    descricao: salvo.descricao ?? "", condicoesPagamento: salvo.condicoesPagamento ?? "", observacoes: salvo.observacoes ?? "",
    pecas: salvo.pecas.map((p) => ({
      uid: novoUid(),
      nome: p.nome, tipo: p.tipo ?? "",
      material: { ...p.produto },
      comprimento: p.comprimentoMm ? formatarMetros(p.comprimentoMm) : "",
      largura: p.larguraMm ? formatarMetros(p.larguraMm) : "",
      quantidade: String(p.quantidade),
      acabamento: p.acabamento ? { id: p.acabamento.id, nome: p.acabamento.nome, unidade: p.acabamento.unidade, valorCentavos: p.acabamento.valorCentavos } : null,
      acabamentoQuantidade: p.acabamento ? textoQuantidade(p.acabamento.unidade, p.acabamento.quantidadeMil) : "",
      servicos: p.servicos.map(linhaSalva),
      observacoes: p.observacoes ?? "",
    })),
    servicosGerais: salvo.servicosGerais.map(linhaSalva),
    descontoPercentual: textoPercentual(salvo.descontoPercentual),
    descontoValor: textoReais(salvo.descontoValorCentavos),
    acrescimo: textoReais(salvo.acrescimoCentavos),
  };
}

// ---------------------------------------------------------------------------
// Etapa 11: preços atuais (somente por ação explícita do usuário)
// ---------------------------------------------------------------------------
const indexar = (lista) => new Map((lista ?? []).map((x) => [x.id, x]));

/**
 * Itens cujo preço copiado é diferente do cadastro ATIVO de hoje.
 * Itens que saíram do cadastro (inativos) não entram: continuam com o preço copiado.
 * @returns {{tipo:"material"|"acabamento"|"servico", uidPeca:string|null, uidServico?:string, nome:string, de:number, para:number, unidadeMudou:boolean}[]}
 */
export function diferencasDePreco(orcamento, catalogo) {
  const produtos = indexar(catalogo.produtos), acabamentos = indexar(catalogo.acabamentos), servicos = indexar(catalogo.servicos);
  const lista = [];
  const comparar = (tipo, copia, atual, precoAtual, unidadeAtual, uidPeca, uidServico) => {
    if (!copia || !atual) return;
    if (precoAtual !== (copia.precoCentavos ?? copia.valorCentavos) || unidadeAtual !== copia.unidade) {
      lista.push({ tipo, uidPeca, ...(uidServico ? { uidServico } : {}), nome: atual.nome, de: copia.precoCentavos ?? copia.valorCentavos, para: precoAtual, unidadeMudou: unidadeAtual !== copia.unidade });
    }
  };
  for (const p of orcamento.pecas) {
    const prod = p.material && produtos.get(p.material.id);
    comparar("material", p.material, prod, prod?.vendaCentavos, prod?.unidade, p.uid);
    const ac = p.acabamento && acabamentos.get(p.acabamento.id);
    comparar("acabamento", p.acabamento, ac, ac?.valorCentavos, ac?.unidade_cobranca, p.uid);
    for (const s of p.servicos) {
      const sv = s.servico && servicos.get(s.servico.id);
      comparar("servico", s.servico, sv, sv?.valorCentavos, sv?.unidade_cobranca, p.uid, s.uid);
    }
  }
  for (const s of orcamento.servicosGerais) {
    const sv = s.servico && servicos.get(s.servico.id);
    comparar("servico", s.servico, sv, sv?.valorCentavos, sv?.unidade_cobranca, null, s.uid);
  }
  return lista;
}

/**
 * Troca as cópias pelos preços (e nomes) atuais do cadastro, só nos itens de
 * diferencasDePreco(). Medidas e quantidades são mantidas; se a UNIDADE mudou,
 * os campos que a nova unidade não usa são limpos (como ao escolher de novo).
 */
export function aplicarPrecosAtuais(orcamento, catalogo) {
  const produtos = indexar(catalogo.produtos), acabamentos = indexar(catalogo.acabamentos), servicos = indexar(catalogo.servicos);
  let o = orcamento;
  for (const d of diferencasDePreco(orcamento, catalogo)) {
    const peca = o.pecas.find((p) => p.uid === d.uidPeca);
    if (d.tipo === "material") {
      o = d.unidadeMudou ? escolherMaterial(o, d.uidPeca, produtos.get(peca.material.id)) : atualizarPeca(o, d.uidPeca, { material: copiaMaterial(produtos.get(peca.material.id)) });
    } else if (d.tipo === "acabamento") {
      o = d.unidadeMudou ? escolherAcabamento(o, d.uidPeca, acabamentos.get(peca.acabamento.id)) : atualizarPeca(o, d.uidPeca, { acabamento: copiaAcabamento(acabamentos.get(peca.acabamento.id)) });
    } else {
      const lista = d.uidPeca === null ? o.servicosGerais : peca.servicos;
      const linha = lista.find((s) => s.uid === d.uidServico);
      const atual = servicos.get(linha.servico.id);
      o = d.unidadeMudou ? escolherServico(o, d.uidPeca, d.uidServico, atual) : atualizarServico(o, d.uidPeca, d.uidServico, { servico: copiaServico(atual) });
    }
  }
  return o;
}

