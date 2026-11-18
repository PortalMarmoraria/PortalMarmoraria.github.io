/**
 * Repositório dos preços de COMPRA (produto × fornecedor).
 * Não tem nenhuma relação com o preço de venda do produto.
 */
import { deBanco, paraBanco } from "../core/dinheiro.js";
import { ErroDados } from "./erros.js";
import { executar as executarBase } from "./base.js";

const MENSAGENS = {
  duplicado: "Este fornecedor já tem um preço cadastrado para este produto.",
};

function deLinha({ fornecedor, produto, ...p }) {
  return {
    ...p,
    compraCentavos: deBanco(p.preco_compra),
    fornecedorNome: fornecedor?.nome ?? null,
    fornecedorCidade: fornecedor?.cidade ?? null,
    ativo: fornecedor ? fornecedor.ativo : produto?.ativo,
    produtoCodigo: produto?.codigo ?? null,
    produtoNome: produto?.nome ?? null,
    produtoUnidade: produto?.unidade ?? null,
    produtoAtivo: produto?.ativo ?? null,
  };
}

export function criarRepositorioPrecosFornecedor(cliente) {
  const tabela = () => cliente.from("produto_precos_fornecedor");
  const executar = (consulta) => executarBase(consulta, MENSAGENS);

  return {
    /** Preços de um produto em cada fornecedor (para a comparação). */
    async listarPorProduto(produtoId) {
      const { data } = await executar(
        tabela()
          .select("*, fornecedor:fornecedores!produto_precos_fornecedor_empresa_fornecedor_id_fkey(nome, cidade, ativo)")
          .eq("produto_id", produtoId),
      );
      return data.map(deLinha);
    },

    /** Produtos que um fornecedor vende, com o preço de compra. */
    async listarPorFornecedor(fornecedorId) {
      const { data } = await executar(
        tabela()
          .select("*, produto:produtos!produto_precos_fornecedor_empresa_produto_id_fkey(codigo, nome, unidade, ativo)")
          .eq("fornecedor_id", fornecedorId),
      );
      return data.map(deLinha).sort((a, b) => (a.produtoNome ?? "").localeCompare(b.produtoNome ?? "", "pt-BR"));
    },

    /**
     * Cadastra ou atualiza o preço de compra (um por fornecedor e produto).
     * Se esse fornecedor for a origem do custo do produto, o banco atualiza
     * o custo e registra no histórico automaticamente.
     */
    async salvar({ empresa, produtoId, fornecedorId, compraCentavos, observacoes = null }) {
      if (!Number.isSafeInteger(compraCentavos) || compraCentavos < 0) {
        throw new ErroDados("Informe um preço de compra válido.", { tipo: "invalido", campo: "preco_compra" });
      }
      const { data } = await executar(
        tabela()
          .upsert(
            { empresa, produto_id: produtoId, fornecedor_id: fornecedorId, preco_compra: paraBanco(compraCentavos), observacoes },
            { onConflict: "produto_id,fornecedor_id" },
          )
          .select("*")
          .single(),
      );
      return deLinha(data);
    },

    /** Remove o preço. O banco recusa se ele for a origem do custo do produto. */
    async remover(id) {
      const { data } = await executar(tabela().delete().eq("id", id).select("id"));
      if (!data.length) throw new ErroDados("Preço não encontrado.", { tipo: "nao_encontrado" });
    },
  };
}
