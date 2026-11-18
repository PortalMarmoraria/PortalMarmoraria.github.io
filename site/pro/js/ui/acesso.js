/**
 * Acesso às telas do módulo de orçamentos conforme as permissões da conta.
 *
 * Só NAVEGAÇÃO: o banco recusa de qualquer jeito o que a conta não pode
 * (RLS e funções). Aqui evitamos mostrar uma tela que ficaria vazia ou com
 * botões que dariam erro, e explicamos o motivo.
 */
import { pode, EMPRESAS, NOMES_NIVEIS } from "../core/permissoes.js";
import { usuarioAtual } from "../dados/supabase.js";

const MENSAGENS = {
  "produtos.visualizar": "Sua conta não tem permissão para ver produtos.",
  "fornecedores.visualizar": "Sua conta não tem permissão para ver fornecedores.",
  "acabamentos.visualizar": "Sua conta não tem permissão para ver acabamentos.",
  "servicos.visualizar": "Sua conta não tem permissão para ver serviços.",
  "clientes.visualizar": "Sua conta não tem permissão para ver clientes.",
  "orcamentos.criar": "Sua conta não cria orçamentos por peças.",
  verOrcamentos: "Sua conta não acessa os orçamentos por peças.",
  lerOrcamento: "Sua conta não acessa os orçamentos por peças.",
  "relatorios.visualizar": "Sua conta não tem permissão para ver o painel de orçamentos.",
};

/** A ação é permitida em alguma empresa? */
export const podeEmAlguma = (usuario, acao) => EMPRESAS.some((empresa) => pode(usuario, acao, { empresa }));

/**
 * Confere a permissão (em alguma empresa). Sem permissão, troca o conteúdo da
 * tela por um aviso e devolve null. Use depois de obterCliente().
 * @returns {object|null} conta do Portal
 */
export function exigir(acao) {
  const usuario = usuarioAtual();
  if (podeEmAlguma(usuario, acao)) {
    // Atalhos da tela marcados com data-permissao="modulo.acao" (ex.: "Novo orçamento").
    for (const el of document.querySelectorAll("#conteudo [data-permissao]")) {
      if (!podeEmAlguma(usuario, el.dataset.permissao)) el.hidden = true;
    }
    return usuario;
  }
  const main = document.getElementById("conteudo");
  const titulo = main.querySelector("h1")?.textContent || "Acesso";
  main.innerHTML = `
    <header class="pagina-cabecalho"><div><h1></h1></div></header>
    <section class="painel estado-vazio" role="alert">
      <h2>Sem permissão para esta tela</h2>
      <p class="acesso-texto"></p>
      <a class="botao botao-secundario" href="../../index.html">Voltar ao início</a>
    </section>`;
  main.querySelector("h1").textContent = titulo;
  const nivel = NOMES_NIVEIS[usuario?.nivel] ?? "sem nível";
  main.querySelector(".acesso-texto").textContent = `${MENSAGENS[acao] ?? "Sua conta não tem acesso a esta tela."} Nível da conta: ${nivel}. Peça a um administrador para liberar o acesso.`;
  return null;
}
