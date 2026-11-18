/**
 * O que cada conta pode fazer no módulo de orçamentos (modelo de níveis). Arquivo puro.
 *
 * As MESMAS regras estão no banco (sql/10-modelo_b.sql: public.portal_tem_permissao,
 * mpro.pode, mpro.pode_ver_catalogo, mpro.pode_ler_orcamento). O banco é quem
 * protege; esta lista só evita mostrar telas e botões que o banco recusaria.
 * testes/integracao/permissoes-espelho.test.js confere que as duas são iguais.
 *
 * Conta: { id, nivel: "suprema"|"admin"|"usuario", ativo, empresas: ["MS"],
 *          permissoes: ["MS:orcamentos.criar", ...] }
 *   suprema e admin: tudo, nas duas empresas
 *   usuario: só o que estiver marcado, nas empresas vinculadas
 */
export const EMPRESAS = Object.freeze(["MS", "JD"]);
export const NOMES_NIVEIS = Object.freeze({ suprema: "Conta Suprema", admin: "Administrador", usuario: "Usuário" });

/** Permissão de um módulo numa empresa. */
export function temPermissao(usuario, empresa, modulo, acao) {
  if (!usuario?.ativo || usuario.trocarSenha || !EMPRESAS.includes(empresa)) return false;
  if (usuario.nivel === "suprema" || usuario.nivel === "admin") return true;
  return usuario.nivel === "usuario"
    && (usuario.empresas ?? []).includes(empresa)
    && (usuario.permissoes ?? []).includes(`${empresa}:${modulo}.${acao}`);
}

const ehAdmin = (u) => Boolean(u?.ativo) && !u.trocarSenha && (u.nivel === "suprema" || u.nivel === "admin");

/**
 * Ações das telas do módulo, por empresa.
 *   "modulo.acao" (ex.: "produtos.criar", "produtos.visualizar_custos") e mais:
 *   verCatalogo:<modulo>  ver produtos/acabamentos/serviços/clientes (para orçar também)
 *   verOrcamentos         histórico: "visualizar" (todos) ou "criar" (os próprios)
 *   lerOrcamento          um orçamento: todos com "visualizar"; o próprio sempre
 *   editarEmpresa         dados do cabeçalho do resumo: administradores
 * @param {{empresa: string, criadoPor?: string}} alvo
 */
export function pode(usuario, acao, alvo = {}) {
  const e = alvo.empresa;
  const p = (modulo, a) => temPermissao(usuario, e, modulo, a);
  if (acao.startsWith("verCatalogo:")) {
    const modulo = acao.slice("verCatalogo:".length);
    return p(modulo, "visualizar") || p("orcamentos", "criar") || p("orcamentos", "editar");
  }
  switch (acao) {
    case "verOrcamentos":
      return p("orcamentos", "visualizar") || p("orcamentos", "criar");
    case "lerOrcamento":
      return p("orcamentos", "visualizar")
        || (Boolean(alvo.criadoPor) && alvo.criadoPor === usuario?.id && temEmpresa(usuario, e));
    case "editarEmpresa":
      return ehAdmin(usuario) && EMPRESAS.includes(e);
    default: {
      const [modulo, a] = acao.split(".");
      return Boolean(modulo && a) && p(modulo, a);
    }
  }
}

/** Acesso à empresa (sem olhar módulo). */
export function temEmpresa(usuario, empresa) {
  if (!usuario?.ativo || usuario.trocarSenha || !EMPRESAS.includes(empresa)) return false;
  return ehAdmin(usuario) || (usuario.empresas ?? []).includes(empresa);
}

/** Empresas (da lista) em que a ação é permitida. */
export function empresasCom(usuario, acao, empresas = EMPRESAS) {
  return empresas.filter((e) => pode(usuario, acao, { empresa: typeof e === "string" ? e : e.codigo }));
}
