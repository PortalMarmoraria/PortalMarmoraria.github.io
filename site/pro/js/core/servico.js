/**
 * Regras do cadastro de serviços adicionais (furos, recortes, instalação,
 * frete...). Mesmas restrições do banco, com mensagens em português. Arquivo puro.
 *
 * No orçamento: valor do serviço = quantidade × valor unitário.
 * A forma de cobrança diz o que é a "quantidade":
 *   un    unidades (ex.: 2 furos de torneira)
 *   ml    metros lineares (ex.: 3,20 m de rodabanca)
 *   m2    metros quadrados (ex.: 0,45 m² de rebaixo)
 *   fixo  valor fixo (quantidade 1)
 */
import { lerReais } from "./dinheiro.js";

export const COBRANCAS_SERVICO = Object.freeze([
  { valor: "un", rotulo: "Por unidade", curto: "un", explicacao: "No orçamento, você informa a quantidade (ex.: 2 furos)." },
  { valor: "ml", rotulo: "Por metro linear", curto: "m", explicacao: "No orçamento, você informa os metros lineares (ex.: 3,20 m de rodabanca)." },
  { valor: "m2", rotulo: "Por metro quadrado", curto: "m²", explicacao: "No orçamento, você informa a área em m²." },
  { valor: "fixo", rotulo: "Valor fixo", curto: "fixo", explicacao: "Cobrado uma vez, sem quantidade (ex.: frete para uma região)." },
]);

export const cobrancaServico = (v) => COBRANCAS_SERVICO.find((c) => c.valor === v);

const texto = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

export function validarServico(entrada) {
  const erros = {};
  const servico = {
    nome: texto(entrada.nome),
    descricao: texto(entrada.descricao),
    unidade_cobranca: entrada.unidade_cobranca,
    valorCentavos: lerReais(entrada.valor),
  };

  if (!servico.nome) erros.nome = "Informe o nome do serviço.";
  else if (servico.nome.length > 120) erros.nome = "Use no máximo 120 caracteres.";
  if (servico.descricao && servico.descricao.length > 1000) erros.descricao = "Use no máximo 1.000 caracteres.";
  if (!cobrancaServico(servico.unidade_cobranca)) erros.unidade_cobranca = "Escolha a forma de cobrança.";

  if (!texto(entrada.valor)) erros.valor = "Informe o valor.";
  else if (servico.valorCentavos === null) erros.valor = "Valor inválido. Exemplo: 40,00";
  else if (servico.valorCentavos < 0) erros.valor = "O valor não pode ser negativo.";

  return { valido: Object.keys(erros).length === 0, erros, servico };
}
