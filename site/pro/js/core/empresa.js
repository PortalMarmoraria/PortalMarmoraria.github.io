/**
 * Dados da empresa para o cabeçalho do resumo comercial. Arquivo puro.
 * Só o nome é obrigatório; o resto aparece no resumo quando preenchido.
 */
import { cnpjValido, emailValido, formatarTelefone, lerTelefone, somenteDigitos, cepValido, UFS, formatarCnpj, formatarCep } from "./documentos.js";

const texto = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};
const LIMITES = { nome: 120, razao_social: 200, email: 200, site: 200, endereco: 300, cidade: 120, texto_resumo: 1000 };

export function validarEmpresa(entrada) {
  const erros = {};
  const empresa = {
    nome: texto(entrada.nome),
    razao_social: texto(entrada.razao_social),
    cnpj: texto(entrada.cnpj) ? somenteDigitos(entrada.cnpj) : null,
    telefone: null,
    whatsapp: null,
    email: texto(entrada.email)?.toLowerCase() ?? null,
    site: texto(entrada.site),
    endereco: texto(entrada.endereco),
    cidade: texto(entrada.cidade),
    uf: texto(entrada.uf)?.toUpperCase() ?? null,
    cep: texto(entrada.cep) ? somenteDigitos(entrada.cep) : null,
    texto_resumo: texto(entrada.texto_resumo),
  };
  if (!empresa.nome) erros.nome = "Informe o nome da empresa.";
  for (const [campo, maximo] of Object.entries(LIMITES)) {
    if (empresa[campo] && empresa[campo].length > maximo) erros[campo] = `Use no máximo ${maximo.toLocaleString("pt-BR")} caracteres.`;
  }
  if (empresa.cnpj && !cnpjValido(empresa.cnpj)) erros.cnpj = "CNPJ inválido. Confira os 14 dígitos.";
  for (const campo of ["telefone", "whatsapp"]) {
    if (!texto(entrada[campo])) continue;
    const digitos = lerTelefone(entrada[campo]);
    if (digitos) empresa[campo] = formatarTelefone(digitos);
    else erros[campo] = "Use o DDD e o número, ex.: (28) 3522-1234.";
  }
  if (empresa.email && !emailValido(empresa.email)) erros.email = "E-mail inválido.";
  if (empresa.cep && !cepValido(empresa.cep)) erros.cep = "O CEP tem 8 dígitos, ex.: 29300-000.";
  if (empresa.uf && !UFS.includes(empresa.uf)) erros.uf = "Escolha o estado.";
  return { valido: Object.keys(erros).length === 0, erros, empresa };
}

/** Linhas do cabeçalho: só o que estiver preenchido. */
export function linhasCabecalho(e) {
  const local = [e.endereco, [e.cidade, e.uf].filter(Boolean).join("/"), e.cep ? `CEP ${formatarCep(e.cep)}` : null].filter(Boolean).join(" · ");
  const contato = [e.telefone, e.whatsapp && e.whatsapp !== e.telefone ? `WhatsApp ${e.whatsapp}` : null, e.email, e.site].filter(Boolean).join(" · ");
  return [
    [e.razao_social, e.cnpj ? `CNPJ ${formatarCnpj(e.cnpj)}` : null].filter(Boolean).join(" · "),
    local,
    contato,
  ].filter(Boolean);
}

/** O cabeçalho está só com o nome (nada além foi preenchido)? */
export const cabecalhoIncompleto = (e) => linhasCabecalho(e).length === 0;
