/**
 * Status do orçamento e regras de mudança (aprovadas na Etapa 11).
 * As MESMAS regras estão no banco (mpro.transicao_permitida e mpro.status_editavel);
 * testes/integracao/orcamentos-edicao.test.js confere que as duas listas são iguais.
 */
export const STATUS_ORCAMENTO = Object.freeze([
  { valor: "rascunho", rotulo: "Rascunho", classe: "" },
  { valor: "enviado", rotulo: "Enviado", classe: "is-info" },
  { valor: "aprovado", rotulo: "Aprovado", classe: "is-sucesso" },
  { valor: "recusado", rotulo: "Recusado", classe: "is-perigo" },
  { valor: "cancelado", rotulo: "Cancelado", classe: "is-apagado" },
]);

/** De → para permitidos. */
export const TRANSICOES = Object.freeze({
  rascunho: Object.freeze(["enviado", "aprovado", "recusado", "cancelado"]),
  enviado: Object.freeze(["rascunho", "aprovado", "recusado", "cancelado"]),
  aprovado: Object.freeze(["cancelado"]),
  recusado: Object.freeze(["enviado"]),
  cancelado: Object.freeze([]),
});

/** Texto do botão que leva a cada status. */
export const ACAO_STATUS = Object.freeze({
  rascunho: "Voltar para rascunho",
  enviado: "Marcar como enviado",
  aprovado: "Marcar como aprovado",
  recusado: "Marcar como recusado",
  cancelado: "Cancelar orçamento",
});

export const rotuloStatus = (v) => STATUS_ORCAMENTO.find((s) => s.valor === v)?.rotulo ?? v;
export const classeStatus = (v) => STATUS_ORCAMENTO.find((s) => s.valor === v)?.classe ?? "";
export const podeEditar = (status) => status === "rascunho" || status === "enviado";
export const podeExcluir = (status) => status === "rascunho";
export const transicoesDe = (status) => TRANSICOES[status] ?? [];
export const transicaoPermitida = (de, para) => transicoesDe(de).includes(para);
