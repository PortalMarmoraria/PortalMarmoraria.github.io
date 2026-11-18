/**
 * Conexão do módulo de orçamentos (Marmoraria Pro) com o Supabase, DENTRO do
 * Portal Marmoraria.
 *
 * - Usa o MESMO cliente e a MESMA sessão do Portal (site/js/banco.js → Banco):
 *   um login só, um "Sair" só, nenhuma configuração duplicada.
 * - As tabelas do módulo ficam no schema "mpro"; as do Portal em "public".
 * - O nível (suprema, admin, usuario), as empresas e as permissões vêm do
 *   Portal (Banco.sessao(), modelo de níveis).
 * - Quem decide o que cada conta pode fazer é o BANCO (RLS e funções). A tela
 *   só usa as permissões para não mostrar ações que o banco recusaria.
 *
 * Os repositórios (js/dados/*.js) recebem o cliente "de fora" e não mudam:
 * eles chamam cliente.from(...) e cliente.rpc(...), que aqui apontam para mpro.
 */
import { ErroDados, traduzirErro } from "./erros.js";
import { pode } from "../core/permissoes.js";

let clientePromessa = null;

function portal() {
  // "const Banco" do Portal é um nome global de script clássico: os módulos o
  // enxergam pelo nome, mas ele NÃO é propriedade de globalThis/window.
  // eslint-disable-next-line no-undef
  const banco = typeof Banco !== "undefined" ? Banco : undefined;
  if (!banco?.iniciar || !banco?.sessao) {
    throw new ErroDados("A página não carregou a sessão do Portal (site/js/banco.js).", { tipo: "configuracao" });
  }
  return banco;
}

/** Cliente do Portal consultando o schema mpro. */
function noSchemaMpro(base) {
  return {
    from: (tabela) => base.schema("mpro").from(tabela),
    rpc: (funcao, argumentos, opcoes) => base.schema("mpro").rpc(funcao, argumentos, opcoes),
    auth: base.auth,
  };
}

async function criar() {
  const banco = portal();
  let base;
  try {
    base = banco.iniciar();
  } catch (erro) {
    throw new ErroDados(erro.message, { tipo: "configuracao", original: erro });
  }
  try {
    await banco.sessao(); // valida login e conta ativa; a página já protegida por proteger.js
  } catch (erro) {
    if (/fetch|network/i.test(erro?.message ?? "")) throw traduzirErro(erro);
    throw new ErroDados(erro.message || "Entre na sua conta para continuar.", { tipo: "sessao", original: erro });
  }
  return noSchemaMpro(base);
}

/** Cliente Supabase pronto e com sessão. Criado uma única vez por página. */
export function obterCliente() {
  if (!clientePromessa) {
    clientePromessa = criar().catch((erro) => {
      clientePromessa = null; // permite tentar de novo
      throw erro;
    });
  }
  return clientePromessa;
}

/**
 * Conta do Portal: { id, nome, nivel, ativo, trocarSenha, empresas, permissoes }.
 * Chame depois de obterCliente() (a sessão já está carregada).
 */
export function usuarioAtual() {
  const banco = portal();
  if (!banco.perfil || !banco.usuario) return null;
  const p = banco.perfil;
  return {
    id: banco.usuario.id,
    nome: p.nome,
    nivel: p.nivel,
    ativo: Boolean(p.ativo),
    trocarSenha: Boolean(p.trocar_senha),
    empresas: Array.isArray(p.empresas) ? p.empresas : [],
    permissoes: Array.isArray(p.permissoes) ? p.permissoes : [],
  };
}

/** Empresas liberadas para o usuário atual (o RLS já filtra pelo Portal). */
/**
 * Empresas liberadas para a conta (o RLS já filtra). Com `acao`, só as empresas
 * em que essa ação da tela é permitida (ver core/permissoes.js → pode).
 */
export async function empresasPermitidas(acao) {
  const cliente = await obterCliente();
  const { data, error } = await cliente.from("empresas").select("codigo, nome").eq("ativo", true).order("codigo");
  if (error) throw traduzirErro(error);
  if (!acao) return data;
  const usuario = usuarioAtual();
  return data.filter((e) => pode(usuario, acao, { empresa: e.codigo }));
}
