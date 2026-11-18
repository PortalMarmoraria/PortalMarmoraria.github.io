/**
 * Repositório de orçamentos.
 *
 * salvar()  chama a função mpro.salvar_orcamento: cabeçalho, peças e serviços
 *           numa única transação, com os totais recalculados e conferidos pelo banco.
 * listar()  lê a visão mpro.historico_orcamentos (filtros do Histórico).
 * buscar()  orçamento completo, com as CÓPIAS de preço gravadas (não lê os cadastros).
 *
 * Dinheiro sai em centavos, medidas em mm, quantidades decimais em milésimos.
 */
import { deBanco, percentualDeBanco } from "../core/dinheiro.js";
import { lerDecimal } from "../core/medidas.js";
import { somenteDigitos } from "../core/documentos.js";
import { ErroDados } from "./erros.js";
import { executar, limparBusca } from "./base.js";

import { rotuloStatus } from "../core/status.js";

export { STATUS_ORCAMENTO, rotuloStatus } from "../core/status.js";

/** numeric(10,3) do banco (número ou texto) → milésimos inteiros. */
const milesimos = (v) => (v === null || v === undefined ? null : lerDecimal(String(v), 3));

const deServico = (s) => ({
  id: s.id, servicoId: s.servico_id, nome: s.servico_nome, unidade: s.servico_unidade,
  valorCentavos: deBanco(s.valor_unitario), quantidadeMil: milesimos(s.quantidade), totalCentavos: deBanco(s.valor_total),
});

function deItem(i, servicos) {
  return {
    id: i.id, ordem: i.ordem, nome: i.nome_peca, tipo: i.tipo_peca, observacoes: i.observacoes,
    produto: {
      id: i.produto_id, codigo: i.produto_codigo, nome: i.produto_nome, categoria: i.produto_categoria,
      unidade: i.produto_unidade, espessuraMm: i.espessura_mm, precoCentavos: deBanco(i.preco_unitario),
    },
    comprimentoMm: i.comprimento_mm, larguraMm: i.largura_mm, quantidade: i.quantidade,
    acabamento: i.acabamento_id
      ? { id: i.acabamento_id, nome: i.acabamento_nome, unidade: i.acabamento_unidade, valorCentavos: deBanco(i.acabamento_valor), quantidadeMil: milesimos(i.acabamento_quantidade) }
      : null,
    valorMaterialCentavos: deBanco(i.valor_material),
    valorAcabamentoCentavos: deBanco(i.valor_acabamento),
    valorServicosCentavos: deBanco(i.valor_servicos),
    subtotalCentavos: deBanco(i.subtotal),
    servicos,
  };
}

function deCabecalho(o) {
  const { clientes: cliente, ...resto } = o;
  return {
    id: resto.id, empresa: resto.empresa, numero: resto.numero, status: resto.status,
    data: resto.data, validade: resto.validade, descricao: resto.descricao,
    observacoes: resto.observacoes, condicoesPagamento: resto.condicoes_pagamento,
    descontoPercentual: percentualDeBanco(resto.desconto_percentual),
    descontoValorCentavos: deBanco(resto.desconto_valor),
    acrescimoCentavos: deBanco(resto.acrescimo_valor),
    totais: {
      materiais: deBanco(resto.total_materiais), acabamentos: deBanco(resto.total_acabamentos),
      servicos: deBanco(resto.total_servicos), subtotal: deBanco(resto.subtotal),
      descontos: deBanco(resto.total_descontos), total: deBanco(resto.total),
    },
    origemId: resto.origem_id,
    versao: resto.versao, criadoPor: resto.criado_por, criadoEm: resto.criado_em, atualizadoEm: resto.atualizado_em, statusAlteradoEm: resto.status_alterado_em,
    cliente,
  };
}

const deLinhaLista = (l) => ({
  id: l.id, numero: l.numero, data: l.data, validade: l.validade, status: l.status, descricao: l.descricao,
  totalCentavos: deBanco(l.total), clienteId: l.cliente_id, clienteNome: l.cliente_nome, clienteDocumento: l.cliente_documento,
  pecas: l.total_pecas, materiais: l.materiais, criadoEm: l.criado_em,
});

export function criarRepositorioOrcamentos(cliente) {
  return {
    /**
     * @param {object} dados  resultado de montarDadosSalvar() (core/orcamento-editor.js)
     * @returns {Promise<{id: string, numero: string, total: number, repetido: boolean}>}
     */
    async salvar(dados) {
      const { data } = await executar(cliente.rpc("salvar_orcamento", { p_dados: dados }));
      return { id: data.id, numero: data.numero, total: Number(data.total), repetido: Boolean(data.repetido) };
    },

    /**
     * Histórico paginado, do mais recente para o mais antigo.
     * busca: número (ex.: 0012 ou MS-2026-0012), nome do cliente ou CPF/CNPJ.
     */
    async listar({ empresa, busca = "", status = "", produtoId = "", de = "", ate = "", pagina = 1, porPagina = 25 }) {
      if (!empresa) throw new ErroDados("Escolha a empresa.", { tipo: "invalido" });
      if (de && ate && ate < de) throw new ErroDados("A data final do filtro é anterior à data inicial.", { tipo: "invalido", campo: "ate" });
      const inicio = (pagina - 1) * porPagina;
      let consulta = cliente.from("historico_orcamentos").select("*", { count: "exact" })
        .eq("empresa", empresa)
        .order("data", { ascending: false }).order("numero", { ascending: false })
        .range(inicio, inicio + porPagina - 1);
      if (status) consulta = consulta.eq("status", status);
      if (produtoId) consulta = consulta.contains("produtos_ids", [produtoId]);
      if (de) consulta = consulta.gte("data", de);
      if (ate) consulta = consulta.lte("data", ate);
      const termo = limparBusca(busca);
      if (termo) {
        const condicoes = [`numero.ilike."*${termo}*"`, `cliente_nome.ilike."*${termo}*"`];
        const digitos = somenteDigitos(termo);
        if (digitos.length >= 3) condicoes.push(`cliente_documento.like."*${digitos}*"`);
        consulta = consulta.or(condicoes.join(","));
      }
      const { data, count } = await executar(consulta);
      return { itens: data.map(deLinhaLista), total: count ?? data.length };
    },

    /** Orçamento completo (cabeçalho, cliente, peças e serviços), ou null se não existir. */
    async buscar(id) {
      const [cab, itens, servicos] = await Promise.all([
        executar(cliente.from("orcamentos").select("*, clientes(id, nome, documento, telefone, whatsapp, email, cidade, uf)").eq("id", id).maybeSingle()),
        executar(cliente.from("orcamento_itens").select("*").eq("orcamento_id", id).order("ordem")),
        executar(cliente.from("orcamento_servicos").select("*").eq("orcamento_id", id).order("ordem")),
      ]);
      if (!cab.data) return null;
      const daPeca = (itemId) => servicos.data.filter((s) => s.item_id === itemId).map(deServico);
      return {
        ...deCabecalho(cab.data),
        pecas: itens.data.map((i) => deItem(i, daPeca(i.id))),
        servicosGerais: daPeca(null),
      };
    },

    /**
     * Números do dashboard (contagens e VALOR ORÇADO em centavos) no período.
     * `hoje` (AAAA-MM-DD, fuso do usuário) define os enviados que vencem nos próximos 7 dias.
     */
    async painel({ empresa, de, ate, hoje }) {
      const { data } = await executar(cliente.rpc("painel_orcamentos", { p_empresa: empresa, p_de: de, p_ate: ate, p_hoje: hoje }));
      return data;
    },

    /** Mudanças de status, da mais antiga para a mais recente. */
    async historicoStatus(id) {
      const { data } = await executar(cliente.from("orcamento_status_historico").select("status_anterior, status_novo, alterado_em").eq("orcamento_id", id).order("id"));
      return data.map((h) => ({ de: h.status_anterior, para: h.status_novo, em: h.alterado_em }));
    },

    /** Número de um orçamento (para "Duplicado de ..."), ou null se não existir mais. */
    async numeroDe(id) {
      const { data } = await executar(cliente.from("orcamentos").select("id, numero").eq("id", id).maybeSingle());
      return data?.numero ?? null;
    },

    /**
     * Edita um orçamento (rascunho ou enviado). `versao` é a que a tela abriu:
     * se outra pessoa salvou antes, lança ErroDados com tipo "conflito".
     * @returns {Promise<{id: string, numero: string, total: number, versao: number}>}
     */
    async atualizar(id, versao, dados) {
      const { data } = await executar(cliente.rpc("atualizar_orcamento", { p_id: id, p_versao: versao, p_dados: dados }));
      return { id: data.id, numero: data.numero, total: Number(data.total), versao: data.versao };
    },

    /** @returns {Promise<{status: string, versao: number}>} */
    async alterarStatus(id, versao, status) {
      const { data } = await executar(cliente.rpc("alterar_status_orcamento", { p_id: id, p_versao: versao, p_status: status }));
      return { status: data.status, versao: data.versao };
    },

    /** Só rascunhos podem ser excluídos (regra do banco). */
    async excluir(id) {
      const { data } = await executar(cliente.from("orcamentos").delete().eq("id", id).select("id"));
      if (data.length) return;
      const atual = await this.buscar(id);
      if (!atual) throw new ErroDados("Orçamento não encontrado. Ele pode já ter sido excluído.", { tipo: "nao_encontrado" });
      throw new ErroDados(`Só rascunhos podem ser excluídos. O orçamento ${atual.numero} está como "${rotuloStatus(atual.status).toLowerCase()}"; você pode cancelá-lo.`, { tipo: "invalido" });
    },
  };
}
