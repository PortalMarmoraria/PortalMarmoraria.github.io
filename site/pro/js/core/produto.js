/**
 * Regras do produto que valem tanto na tela quanto nos testes.
 * As mesmas regras existem no banco (constraints); aqui elas servem para
 * avisar o usuário ANTES de enviar, com mensagens claras em português.
 *
 * Arquivo puro: sem DOM, sem banco.
 */
import { lerReais } from "./dinheiro.js";

export const CATEGORIAS = Object.freeze([
  { valor: "granito", rotulo: "Granito" },
  { valor: "marmore", rotulo: "Mármore" },
  { valor: "quartzo", rotulo: "Quartzo" },
  { valor: "quartzito", rotulo: "Quartzito" },
  { valor: "porcelanato", rotulo: "Porcelanato" },
  { valor: "outro", rotulo: "Outro" },
]);

export const UNIDADES = Object.freeze([
  { valor: "m2", rotulo: "Metro quadrado", curto: "m²" },
  { valor: "ml", rotulo: "Metro linear", curto: "m" },
  { valor: "un", rotulo: "Unidade", curto: "un" },
  { valor: "pc", rotulo: "Peça", curto: "pç" },
]);

export const rotuloCategoria = (v) => CATEGORIAS.find((c) => c.valor === v)?.rotulo ?? v;
export const unidadeCurta = (v) => UNIDADES.find((u) => u.valor === v)?.curto ?? v;

const CODIGO = /^[A-Z0-9][A-Z0-9._-]{0,29}$/;

/** Normaliza o código como o banco faz: sem espaços nas pontas e em maiúsculas. */
export function normalizarCodigo(texto) {
  return String(texto ?? "").trim().toUpperCase();
}

/** Lê espessura em mm ("30", "12,5"). Retorna null se vazio, NaN se inválida. */
export function lerEspessura(texto) {
  const s = String(texto ?? "").trim().replace(",", ".");
  if (s === "") return null;
  if (!/^\d{1,4}(\.\d)?$/.test(s)) return Number.NaN;
  return Number(s);
}

const textoOpcional = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

/**
 * Valida os dados digitados no formulário.
 * Entrada: textos como vieram dos campos.
 * Saída: { valido, erros: { campo: mensagem }, produto: valores prontos (centavos, mm) }.
 */
export function validarProduto(entrada) {
  const erros = {};
  const produto = {
    codigo: normalizarCodigo(entrada.codigo),
    nome: String(entrada.nome ?? "").trim(),
    categoria: entrada.categoria,
    unidade: entrada.unidade,
    espessura_mm: lerEspessura(entrada.espessura_mm),
    cor: textoOpcional(entrada.cor),
    descricao: textoOpcional(entrada.descricao),
    observacoes: textoOpcional(entrada.observacoes),
    custoCentavos: lerReais(entrada.preco_custo),
    vendaCentavos: lerReais(entrada.preco_venda),
  };

  if (!produto.codigo) erros.codigo = "Informe o código.";
  else if (!CODIGO.test(produto.codigo)) erros.codigo = "Use até 30 letras, números, ponto, hífen ou sublinhado, sem espaços.";

  if (!produto.nome) erros.nome = "Informe o nome.";
  else if (produto.nome.length > 160) erros.nome = "Use no máximo 160 caracteres.";

  if (!CATEGORIAS.some((c) => c.valor === produto.categoria)) erros.categoria = "Escolha a categoria.";
  if (!UNIDADES.some((u) => u.valor === produto.unidade)) erros.unidade = "Escolha a unidade.";

  if (Number.isNaN(produto.espessura_mm)) erros.espessura_mm = "Use um número em milímetros, ex.: 20 ou 12,5.";
  else if (produto.espessura_mm === 0) erros.espessura_mm = "A espessura deve ser maior que zero.";

  if (produto.cor && produto.cor.length > 80) erros.cor = "Use no máximo 80 caracteres.";
  if (produto.descricao && produto.descricao.length > 2000) erros.descricao = "Use no máximo 2.000 caracteres.";
  if (produto.observacoes && produto.observacoes.length > 2000) erros.observacoes = "Use no máximo 2.000 caracteres.";

  const preco = (centavos, texto, campo, nome) => {
    if (String(texto ?? "").trim() === "") erros[campo] = `Informe o ${nome}.`;
    else if (centavos === null) erros[campo] = "Valor inválido. Exemplo: 1.234,56";
    else if (centavos < 0) erros[campo] = "O valor não pode ser negativo.";
  };
  preco(produto.custoCentavos, entrada.preco_custo, "preco_custo", "preço de custo");
  preco(produto.vendaCentavos, entrada.preco_venda, "preco_venda", "preço de venda");

  return { valido: Object.keys(erros).length === 0, erros, produto };
}
