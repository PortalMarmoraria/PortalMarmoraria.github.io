/**
 * Medidas e quantidades em INTEIROS, para não haver erro de ponto flutuante.
 *
 *   comprimento/largura   milímetros       "2,50" m  → 2500
 *   quantidade decimal    milésimos        "3,2"     → 3200   (metros de acabamento, m de rodabanca, m² de rebaixo)
 *   quantidade de peças   inteiro          "2"       → 2
 *   área                  mm²              2500 × 600 = 1.500.000 mm² = 1,5 m²
 *
 * Arquivo puro: sem DOM, sem banco.
 */

/** Limites técnicos para pegar erros de digitação (ex.: 250 em vez de 2,50). Não são regras comerciais. */
export const LIMITES = Object.freeze({
  medidaMaximaMm: 100_000,      // 100 m
  quantidadeMaxima: 9_999,      // peças
  quantidadeDecimalMaxima: 9_999_999, // 9.999,999 (milésimos)
});

/**
 * Lê um número decimal brasileiro com até `casas` decimais e devolve-o
 * multiplicado por 10^casas, como inteiro. Aceita vírgula ou ponto decimal.
 * Retorna null (vazio), NaN (inválido) ou o inteiro.
 */
export function lerDecimal(texto, casas) {
  const s = String(texto ?? "").trim().replace(/\s/g, "");
  if (s === "") return null;
  const normal = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normal) || (s.includes(",") && s.includes("."))) return Number.NaN;
  const [inteiros, decimais = ""] = normal.replace("-", "").split(".");
  if (decimais.length > casas) return Number.NaN;
  const valor = Number(inteiros) * 10 ** casas + Number(decimais.padEnd(casas, "0") || 0);
  if (!Number.isSafeInteger(valor)) return Number.NaN;
  return normal.startsWith("-") ? -valor : valor;
}

/** "2,50" (metros) → 2500 (mm). Até 3 casas decimais (precisão de 1 mm). */
export const lerMetros = (texto) => lerDecimal(texto, 3);

/** "3,2" → 3200 milésimos. Usado para metros de acabamento e quantidades de serviço. */
export const lerQuantidadeDecimal = (texto) => lerDecimal(texto, 3);

/** "2" → 2. Quantidade de peças: inteiro. */
export function lerInteiro(texto) {
  const s = String(texto ?? "").trim();
  if (s === "") return null;
  if (!/^-?\d+$/.test(s)) return Number.NaN;
  return Number(s);
}

/** Formata um inteiro escalado (10^casas) com no mínimo `minimo` casas, sem zeros extras. */
function formatarEscalado(valor, casas, minimo) {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return "—";
  const sinal = valor < 0 ? "-" : "";
  const abs = Math.abs(valor);
  const fator = 10 ** casas;
  let decimais = String(abs % fator).padStart(casas, "0");
  while (decimais.length > minimo && decimais.endsWith("0")) decimais = decimais.slice(0, -1);
  const inteiros = String(Math.trunc(abs / fator)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sinal}${inteiros}${decimais ? `,${decimais}` : ""}`;
}

/** 2500 → "2,50"; 605 → "0,605"; 3000 → "3,00" */
export const formatarMetros = (mm) => formatarEscalado(mm, 3, 2);

/** 3200 → "3,20"; 1000 → "1,00"; 1500 → "1,50" (quantidades decimais) */
export const formatarQuantidade = (milesimos) => formatarEscalado(milesimos, 3, 2);

/** Área em mm² → texto em m² com até 4 casas: 1.500.000 → "1,50"; 342.225 → "0,3422" */
export function formatarArea(mm2) {
  if (mm2 === null || mm2 === undefined) return "—";
  // mm² → décimos de milésimo de m² (4 casas), arredondando meio para cima
  const escalado = Math.floor((mm2 + 50) / 100);
  return formatarEscalado(escalado, 4, 2);
}
