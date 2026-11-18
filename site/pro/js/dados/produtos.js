/**
 * Repositório de produtos: única parte do sistema que lê e grava produtos.
 *
 * Recebe o cliente Supabase "de fora" (injeção de dependência). Assim o mesmo
 * código roda no navegador (cliente criado em supabase.js) e nos testes do Node.
 *
 * Valores monetários entram e saem em CENTAVOS; a conversão para o formato do
 * banco acontece só aqui.
 */
import { deBanco, paraBanco } from "../core/dinheiro.js";
import { ErroDados } from "./erros.js";
import { executar as executarBase, limparBusca } from "./base.js";

export { limparBusca };

const MENSAGENS = {
  duplicado: "Já existe um produto com este código nesta empresa.",
  duplicadoCampo: "codigo",
  emUso: "Este produto já foi usado em orçamentos e não pode ser excluído. Desative-o para que não apareça em novos orçamentos.",
};

/** Linha do banco → objeto usado pelas telas. */
function deLinha(linha) {
  const { fornecedor_principal_nome: principalNome, ...resto } = linha;
  return {
    ...resto,
    fornecedorPrincipalNome: principalNome ?? null,
    custoCentavos: deBanco(linha.preco_custo),   // null quando a conta não vê custo
    vendaCentavos: deBanco(linha.preco_venda),
    markup: linha.markup_percentual === null ? null : deBanco(linha.markup_percentual),
    margem: linha.margem_percentual === null ? null : deBanco(linha.margem_percentual),
    custoDoFornecedor: linha.custo_origem === "fornecedor",
  };
}

/** Produto validado (core/produto.js) → colunas do banco. */
function paraLinha(produto) {
  return {
    codigo: produto.codigo,
    nome: produto.nome,
    categoria: produto.categoria,
    unidade: produto.unidade,
    espessura_mm: produto.espessura_mm,
    cor: produto.cor,
    descricao: produto.descricao,
    observacoes: produto.observacoes,
    preco_custo: paraBanco(produto.custoCentavos),
    preco_venda: paraBanco(produto.vendaCentavos),
  };
}

/**
 * @param {object} [opcoes]
 * @param {(empresa: string) => boolean} [opcoes.comCusto]  a conta vê custo nesta empresa?
 *   Com custo: lê a visão produtos_gestao (custo, markup, margem, fornecedor).
 *   Sem custo: lê a tabela, só com as colunas liberadas (sem custo).
 */
export function criarRepositorioProdutos(cliente, { comCusto = () => true } = {}) {
  // Integração com o Portal: a TABELA não entrega custo, markup, margem nem
  // fornecedor pela API. A gestão (só administradores) lê a visão
  // produtos_gestao, que já traz o nome do fornecedor principal.
  // Gravações vão na tabela e pedem de volta só o id; o produto completo é
  // relido pela visão.
  const tabela = () => cliente.from("produtos");
  const gestao = () => cliente.from("produtos_gestao");
  const COLUNAS = "*";
  const SEM_CUSTO = "id, empresa, codigo, nome, categoria, unidade, espessura_mm, cor, descricao, observacoes, preco_venda, ativo, criado_em, criado_por, atualizado_em, atualizado_por";
  const consultar = (empresa, opcoes) => (comCusto(empresa) ? gestao().select(COLUNAS, opcoes) : tabela().select(SEM_CUSTO, opcoes));
  const releia = async (id) => {
    // Primeiro com custo (visão); sem permissão de custo a visão não traz a linha.
    const { data } = await executar(gestao().select(COLUNAS).eq("id", id).maybeSingle());
    if (data) return deLinha(data);
    const { data: semCusto } = await executar(tabela().select(SEM_CUSTO).eq("id", id).maybeSingle());
    return semCusto ? deLinha(semCusto) : null;
  };

  const executar = (consulta) => executarBase(consulta, MENSAGENS);

  return {
    /**
     * Lista paginada.
     * @param {{empresa:string, busca?:string, categoria?:string, status?:"ativos"|"inativos"|"todos", pagina?:number, porPagina?:number}} filtros
     * @returns {Promise<{itens: object[], total: number}>}
     */
    async listar({ empresa, busca = "", categoria = "", status = "ativos", pagina = 1, porPagina = 25 }) {
      if (!empresa) throw new ErroDados("Escolha a empresa.", { tipo: "invalido" });
      const de = (pagina - 1) * porPagina;
      let consulta = consultar(empresa, { count: "exact" })
        .eq("empresa", empresa)
        .order("nome", { ascending: true })
        .order("codigo", { ascending: true })
        .range(de, de + porPagina - 1);

      if (status === "ativos") consulta = consulta.eq("ativo", true);
      if (status === "inativos") consulta = consulta.eq("ativo", false);
      if (categoria) consulta = consulta.eq("categoria", categoria);

      const termo = limparBusca(busca);
      if (termo) {
        const padrao = `"*${termo}*"`;
        consulta = consulta.or(`codigo.ilike.${padrao},nome.ilike.${padrao},cor.ilike.${padrao}`);
      }

      const { data, count } = await executar(consulta);
      return { itens: data.map(deLinha), total: count ?? data.length };
    },

    /**
     * Todos os produtos ativos da empresa, para escolher o material no orçamento.
     * Traz só as colunas necessárias (e o preço de venda atual, que será copiado para a peça).
     */
    async listarAtivos(empresa) {
      const { data } = await executar(
        tabela().select("id, codigo, nome, categoria, unidade, espessura_mm, cor, preco_venda").eq("empresa", empresa).eq("ativo", true)
          .order("nome").order("codigo").limit(2000),
      );
      return data.map((p) => ({ ...p, vendaCentavos: deBanco(p.preco_venda) }));
    },

    /** Todos os produtos da empresa (ativos e inativos), para o filtro "Material" do Histórico. */
    async listarParaFiltro(empresa) {
      const { data } = await executar(
        tabela().select("id, codigo, nome, ativo").eq("empresa", empresa).order("nome").order("codigo").limit(2000),
      );
      return data;
    },

    async buscar(id) {
      return releia(id);
    },

    async criar(empresa, produto) {
      const { data } = await executar(tabela().insert({ empresa, ...paraLinha(produto) }).select("id").single());
      return releia(data.id);
    },

    /**
     * Atualiza somente se ninguém alterou o produto desde que ele foi aberto
     * (compara atualizado_em). Evita que uma pessoa apague a alteração de outra.
     */
    async atualizar(id, produto, { atualizadoEm }) {
      const { data } = await executar(
        tabela().update(paraLinha(produto)).eq("id", id).eq("atualizado_em", atualizadoEm).select("id").maybeSingle(),
      );
      if (data) return releia(data.id);

      const atual = await this.buscar(id);
      if (!atual) throw new ErroDados("Produto não encontrado. Ele pode ter sido excluído.", { tipo: "nao_encontrado" });
      throw new ErroDados("Este produto foi alterado por outra pessoa enquanto você editava. Feche e abra novamente para ver os dados atuais.", { tipo: "conflito" });
    },

    async alterarStatus(id, ativo) {
      const { data } = await executar(tabela().update({ ativo }).eq("id", id).select("id").maybeSingle());
      if (!data) throw new ErroDados("Produto não encontrado.", { tipo: "nao_encontrado" });
      return releia(data.id);
    },

    async excluir(id) {
      const { data } = await executar(tabela().delete().eq("id", id).select("id"));
      if (!data.length) throw new ErroDados("Produto não encontrado.", { tipo: "nao_encontrado" });
    },

    /**
     * Define de onde vem o custo:
     *   fornecedorId preenchido → custo copiado do preço de compra desse fornecedor
     *   fornecedorId null       → custo manual (o valor atual é mantido)
     * A cópia do preço e o registro no histórico são feitos pelo banco (triggers).
     */
    async definirOrigemCusto(id, fornecedorId) {
      const campos = fornecedorId
        ? { custo_origem: "fornecedor", fornecedor_principal_id: fornecedorId }
        : { custo_origem: "manual", fornecedor_principal_id: null };
      const { data } = await executar(tabela().update(campos).eq("id", id).select("id").maybeSingle());
      if (!data) throw new ErroDados("Produto não encontrado.", { tipo: "nao_encontrado" });
      return releia(data.id);
    },

    /** Reajustes do produto, do mais recente para o mais antigo. */
    async historico(id) {
      const { data } = await executar(
        cliente.from("produto_historico_precos").select("*").eq("produto_id", id).order("alterado_em", { ascending: false }).order("id", { ascending: false }),
      );
      return data.map((h) => ({
        ...h,
        anteriorCentavos: deBanco(h.valor_anterior),
        novoCentavos: deBanco(h.valor_novo),
      }));
    },
  };
}
