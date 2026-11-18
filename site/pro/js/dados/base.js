/**
 * Utilidades comuns a todos os repositórios.
 */
import { traduzirErro } from "./erros.js";

/**
 * Executa uma consulta do supabase-js e devolve a resposta.
 * Qualquer erro (do banco ou de rede) vira um ErroDados com mensagem em português.
 * @param {PromiseLike} consulta   ex.: cliente.from("produtos").select("*")
 * @param {object} mensagens       mensagens específicas (duplicado, emUso, duplicadoCampo)
 */
export async function executar(consulta, mensagens = {}) {
  let resposta;
  try {
    resposta = await consulta;
  } catch (erro) {
    throw traduzirErro(erro, mensagens);
  }
  if (resposta.error) throw traduzirErro(resposta.error, mensagens);
  return resposta;
}

/** Remove caracteres que têm significado especial no filtro .or() da API. */
export function limparBusca(texto) {
  return String(texto ?? "").replace(/[%_*"\\,()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}
