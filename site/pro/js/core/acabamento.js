/**
 * Regras do cadastro de acabamentos. Mesmas restrições do banco, com mensagens
 * em português. Arquivo puro.
 *
 * Formas de cobrança (iguais às do banco):
 *   ml    por metro linear TRABALHADO: no orçamento o usuário informa quantos
 *         metros recebem o acabamento (nunca é presumido o perímetro da peça)
 *   un    por unidade
 *   fixo  valor fixo por peça
 */
import { lerReais } from "./dinheiro.js";

export const COBRANCAS_ACABAMENTO = Object.freeze([
  { valor: "ml", rotulo: "Por metro linear", curto: "m", explicacao: "No orçamento, você informa quantos metros da peça recebem este acabamento." },
  { valor: "un", rotulo: "Por unidade", curto: "un", explicacao: "No orçamento, você informa a quantidade." },
  { valor: "fixo", rotulo: "Valor fixo", curto: "fixo", explicacao: "Cobrado uma vez por peça, sem medida." },
]);

export const cobrancaAcabamento = (v) => COBRANCAS_ACABAMENTO.find((c) => c.valor === v);

const texto = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

export function validarAcabamento(entrada) {
  const erros = {};
  const acabamento = {
    nome: texto(entrada.nome),
    descricao: texto(entrada.descricao),
    unidade_cobranca: entrada.unidade_cobranca,
    valorCentavos: lerReais(entrada.valor),
  };

  if (!acabamento.nome) erros.nome = "Informe o nome do acabamento.";
  else if (acabamento.nome.length > 120) erros.nome = "Use no máximo 120 caracteres.";
  if (acabamento.descricao && acabamento.descricao.length > 1000) erros.descricao = "Use no máximo 1.000 caracteres.";
  if (!cobrancaAcabamento(acabamento.unidade_cobranca)) erros.unidade_cobranca = "Escolha a forma de cobrança.";

  if (!texto(entrada.valor)) erros.valor = "Informe o valor.";
  else if (acabamento.valorCentavos === null) erros.valor = "Valor inválido. Exemplo: 35,00";
  else if (acabamento.valorCentavos < 0) erros.valor = "O valor não pode ser negativo.";

  return { valido: Object.keys(erros).length === 0, erros, acabamento };
}
