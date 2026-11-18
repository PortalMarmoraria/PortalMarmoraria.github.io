/**
 * Dinheiro em CENTAVOS INTEIROS.
 *
 * Por quê? Em JavaScript, 0.1 + 0.2 === 0.30000000000000004. Com inteiros,
 * 10 + 20 === 30, sempre. Toda conta de dinheiro do sistema usa centavos;
 * só na hora de mostrar (R$ 1.234,56) ou de enviar ao banco ("1234.56")
 * o valor é convertido.
 *
 * Arquivo puro: sem DOM, sem banco. Testado em testes/unidade/dinheiro.test.js.
 */

const LIMITE = 9_999_999_999_99; // numeric(12,2) do banco: até 9.999.999.999,99

/**
 * Converte o que o usuário digitou ("1.234,56", "220", "R$ 99,9") em centavos.
 * Retorna null se o texto estiver vazio ou não for um valor válido.
 */
export function lerReais(texto) {
  if (texto === null || texto === undefined) return null;
  let s = String(texto).trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (s === "") return null;

  let negativo = false;
  if (s.startsWith("-")) {
    negativo = true;
    s = s.slice(1);
  }

  // Aceita também ponto como decimal quando não pode ser milhar ("220.5", "99.90").
  if (/^\d+\.\d{1,2}$/.test(s)) s = s.replace(".", ",");

  // Formato brasileiro: ponto separa milhar, vírgula separa centavos.
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{0,2})?$/.test(s)) return null;
  const [inteiros, decimais = ""] = s.replace(/\./g, "").split(",");
  const centavos = Number(inteiros) * 100 + Number(decimais.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos) || centavos > LIMITE) return null;
  return negativo ? -centavos : centavos;
}

/** Converte o valor que vem do banco (número ou texto "220.5") em centavos, sem float. */
export function deBanco(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const s = typeof valor === "number" ? valor.toFixed(2) : String(valor).trim();
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`Valor monetário inválido vindo do banco: ${valor}`);
  const centavos = Number(m[2]) * 100 + Number((m[3] || "").padEnd(2, "0"));
  return m[1] ? -centavos : centavos;
}

/** Converte centavos no texto que o banco espera ("1234.56"), sem float. */
export function paraBanco(centavos) {
  if (centavos === null || centavos === undefined) return null;
  if (!Number.isSafeInteger(centavos)) throw new Error(`Centavos devem ser inteiros: ${centavos}`);
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  return `${sinal}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** "R$ 1.234,56" */
export function formatarReais(centavos, { simbolo = true } = {}) {
  if (centavos === null || centavos === undefined) return "—";
  const sinal = centavos < 0 ? "-" : "";
  const abs = Math.abs(centavos);
  const inteiros = String(Math.trunc(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const texto = `${inteiros},${String(abs % 100).padStart(2, "0")}`;
  return `${sinal}${simbolo ? "R$ " : ""}${texto}`;
}

/**
 * Divisão inteira com arredondamento "meio para longe do zero",
 * o mesmo que a função round() do PostgreSQL usa para numeric.
 */
export function dividirArredondando(numerador, denominador) {
  if (denominador === 0) throw new RangeError("Divisão por zero");
  const sinal = Math.sign(numerador) * Math.sign(denominador);
  const n = Math.abs(numerador);
  const d = Math.abs(denominador);
  const q = Math.trunc(n / d);
  const resto = n - q * d;
  return sinal * (resto * 2 >= d ? q + 1 : q);
}

/**
 * Markup: quanto a venda está acima do custo, em % do CUSTO.
 * Retorna centésimos de ponto percentual (8333 = 83,33%) ou null sem custo.
 */
export function markup(custoCentavos, vendaCentavos) {
  if (!custoCentavos) return null;
  return dividirArredondando((vendaCentavos - custoCentavos) * 10_000, custoCentavos);
}

/**
 * Margem: quanto do preço de venda é lucro bruto, em % da VENDA.
 * Retorna centésimos de ponto percentual (4545 = 45,45%) ou null sem venda.
 */
export function margem(custoCentavos, vendaCentavos) {
  if (!vendaCentavos) return null;
  return dividirArredondando((vendaCentavos - custoCentavos) * 10_000, vendaCentavos);
}

/** 8333 → "83,33%" */
export function formatarPercentual(centesimos) {
  if (centesimos === null || centesimos === undefined) return "—";
  const sinal = centesimos < 0 ? "-" : "";
  const abs = Math.abs(centesimos);
  return `${sinal}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}%`;
}

/** Percentual do banco (83.33) → centésimos (8333), sem float. */
export function percentualDeBanco(valor) {
  return deBanco(valor);
}
