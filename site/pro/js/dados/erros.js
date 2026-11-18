/**
 * Traduz erros do Supabase/PostgreSQL em mensagens para o usuário.
 * Códigos do PostgreSQL: https://www.postgresql.org/docs/current/errcodes-appendix.html
 */
export class ErroDados extends Error {
  /**
   * @param {string} mensagem  texto para o usuário
   * @param {object} detalhes  { tipo, campo, original }
   */
  constructor(mensagem, { tipo = "desconhecido", campo = null, original = null } = {}) {
    super(mensagem);
    this.name = "ErroDados";
    this.tipo = tipo;
    this.campo = campo;
    this.original = original;
  }
}

/**
 * @param {object} erro       erro devolvido pelo supabase-js ({ code, message, details })
 * @param {object} contexto   mensagens específicas: { duplicado, emUso, duplicadoCampo }
 */
export function traduzirErro(erro, contexto = {}) {
  if (erro instanceof ErroDados) return erro;
  const codigo = erro?.code;
  const texto = `${erro?.message ?? ""} ${erro?.details ?? ""}`;

  // Conflito de edição simultânea (funções de orçamento, código próprio MP409).
  if (codigo === "MP409") {
    return new ErroDados(erro.message, { tipo: "conflito", original: erro });
  }
  if (codigo === "P0002") {
    return new ErroDados(erro.message || "Registro não encontrado.", { tipo: "nao_encontrado", original: erro });
  }
  if (codigo === "23505") {
    return new ErroDados(contexto.duplicado || "Já existe um registro com estes dados.", { tipo: "duplicado", campo: contexto.duplicadoCampo, original: erro });
  }
  if (codigo === "23503") {
    // Mensagem escrita por um trigger do sistema (em português) tem prioridade.
    const propria = erro?.message && !/violates foreign key constraint/i.test(erro.message);
    return new ErroDados(propria ? erro.message : contexto.emUso || "Este registro está em uso e não pode ser excluído.", { tipo: "em_uso", original: erro });
  }
  if (codigo === "23514" || codigo === "22P02" || codigo === "22003") {
    // Mensagens de triggers do sistema (em português) são mostradas como estão.
    const propria = erro?.message && !/violates check constraint|invalid input|out of range/i.test(erro.message);
    return new ErroDados(propria ? erro.message : "Algum valor está fora do permitido. Confira os campos.", { tipo: "invalido", original: erro });
  }
  if (codigo === "42501" || codigo === "PGRST301" || /row-level security/i.test(texto)) {
    return new ErroDados("Você não tem permissão para esta ação nesta empresa.", { tipo: "permissao", original: erro });
  }
  if (/Failed to fetch|NetworkError|fetch failed|Load failed|ECONNREFUSED/i.test(texto) || erro?.name === "TypeError") {
    return new ErroDados("Sem conexão com o banco de dados. Verifique se o Supabase local está rodando.", { tipo: "conexao", original: erro });
  }
  return new ErroDados(erro?.message || "Não foi possível concluir a operação.", { original: erro });
}
