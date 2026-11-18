/**
 * CNPJ, telefone e e-mail: limpeza, validação e formatação.
 * Arquivo puro (sem DOM, sem banco). O banco guarda o CNPJ só com dígitos.
 */

export const somenteDigitos = (texto) => String(texto ?? "").replace(/\D/g, "");

/**
 * Valida o CNPJ pelos dígitos verificadores (o mesmo cálculo da Receita Federal).
 * Aceita com ou sem pontuação.
 */
export function cnpjValido(texto) {
  const d = somenteDigitos(texto);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false; // tamanho errado ou 00.000.000/0000-00, 11.111...

  const digito = (base) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = [...base].reduce((total, n, i) => total + Number(n) * pesos[i], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const primeiro = digito(d.slice(0, 12));
  const segundo = digito(d.slice(0, 12) + primeiro);
  return d.endsWith(`${primeiro}${segundo}`);
}

/** "12345678000195" → "12.345.678/0001-95" (devolve o texto original se não tiver 14 dígitos). */
export function formatarCnpj(texto) {
  const d = somenteDigitos(texto);
  if (d.length !== 14) return String(texto ?? "");
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

/**
 * Telefone brasileiro com DDD: 10 dígitos (fixo) ou 11 (celular).
 * Aceita o código do país (+55) na frente.
 */
export function lerTelefone(texto) {
  let d = somenteDigitos(texto);
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  if (d.startsWith("0")) return null; // DDD não começa com 0
  return d;
}

/** "11987654321" → "(11) 98765-4321"; "1133334444" → "(11) 3333-4444" */
export function formatarTelefone(digitos) {
  const d = somenteDigitos(digitos);
  if (d.length === 11) return d.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
  if (d.length === 10) return d.replace(/^(\d{2})(\d{4})(\d{4})$/, "($1) $2-$3");
  return String(digitos ?? "");
}

/** Link do WhatsApp (wa.me) para um número brasileiro já validado. */
export function linkWhatsapp(telefone) {
  const d = lerTelefone(telefone);
  return d ? `https://wa.me/55${d}` : null;
}

/** Mesma regra do banco: algo@algo.algo, sem espaços. */
export const emailValido = (texto) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(texto ?? ""));

// ---------------------------------------------------------------------------
// CPF, documento (CPF ou CNPJ), CEP e UF (Etapa 7)
// ---------------------------------------------------------------------------

/** Valida o CPF pelos dígitos verificadores. Aceita com ou sem pontuação. */
export function cpfValido(texto) {
  const d = somenteDigitos(texto);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digito = (base) => {
    const soma = [...base].reduce((total, n, i) => total + Number(n) * (base.length + 1 - i), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  const primeiro = digito(d.slice(0, 9));
  const segundo = digito(d.slice(0, 9) + primeiro);
  return d.endsWith(`${primeiro}${segundo}`);
}

export function formatarCpf(texto) {
  const d = somenteDigitos(texto);
  if (d.length !== 11) return String(texto ?? "");
  return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}

/** CPF (11 dígitos) ou CNPJ (14 dígitos). */
export function documentoValido(texto) {
  const d = somenteDigitos(texto);
  return d.length === 11 ? cpfValido(d) : d.length === 14 ? cnpjValido(d) : false;
}

export function formatarDocumento(texto) {
  const d = somenteDigitos(texto);
  return d.length === 11 ? formatarCpf(d) : d.length === 14 ? formatarCnpj(d) : String(texto ?? "");
}

export const tipoDocumento = (texto) => ({ 11: "CPF", 14: "CNPJ" })[somenteDigitos(texto).length] ?? null;

export const cepValido = (texto) => somenteDigitos(texto).length === 8;
export function formatarCep(texto) {
  const d = somenteDigitos(texto);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : String(texto ?? "");
}

export const UFS = Object.freeze([
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]);
