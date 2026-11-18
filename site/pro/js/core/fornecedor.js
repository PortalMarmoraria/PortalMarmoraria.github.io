/**
 * Validação do cadastro de fornecedores. Mesmas regras do banco, com mensagens
 * em português. Arquivo puro.
 */
import { cnpjValido, emailValido, formatarTelefone, lerTelefone, somenteDigitos } from "./documentos.js";

const texto = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

const LIMITES = { nome: 160, razao_social: 200, cidade: 120, endereco: 250, observacoes: 2000 };

/**
 * Entrada: textos dos campos.
 * Saída: { valido, erros, fornecedor } com CNPJ só em dígitos e telefones formatados.
 */
export function validarFornecedor(entrada) {
  const erros = {};
  const fornecedor = {
    nome: texto(entrada.nome),
    razao_social: texto(entrada.razao_social),
    cnpj: texto(entrada.cnpj) ? somenteDigitos(entrada.cnpj) : null,
    telefone: null,
    whatsapp: null,
    email: texto(entrada.email)?.toLowerCase() ?? null,
    cidade: texto(entrada.cidade),
    endereco: texto(entrada.endereco),
    observacoes: texto(entrada.observacoes),
  };

  if (!fornecedor.nome) erros.nome = "Informe o nome do fornecedor.";

  for (const [campo, maximo] of Object.entries(LIMITES)) {
    if (fornecedor[campo] && fornecedor[campo].length > maximo) erros[campo] = `Use no máximo ${maximo.toLocaleString("pt-BR")} caracteres.`;
  }

  if (texto(entrada.cnpj) && !cnpjValido(entrada.cnpj)) erros.cnpj = "CNPJ inválido. Confira os 14 dígitos.";

  for (const campo of ["telefone", "whatsapp"]) {
    if (!texto(entrada[campo])) continue;
    const digitos = lerTelefone(entrada[campo]);
    if (digitos) fornecedor[campo] = formatarTelefone(digitos);
    else erros[campo] = "Use o DDD e o número, ex.: (11) 98765-4321.";
  }

  if (fornecedor.email && !emailValido(fornecedor.email)) erros.email = "E-mail inválido.";

  return { valido: Object.keys(erros).length === 0, erros, fornecedor };
}
