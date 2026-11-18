/**
 * Repositório de fornecedores.
 * Recebe o cliente Supabase de fora (mesmo padrão de produtos.js).
 */
import { ErroDados } from "./erros.js";
import { executar as executarBase, limparBusca } from "./base.js";
import { somenteDigitos } from "../core/documentos.js";

const MENSAGENS = {
  duplicado: "Já existe um fornecedor com este CNPJ nesta empresa.",
  duplicadoCampo: "cnpj",
  emUso: "Este fornecedor é o fornecedor principal (origem do custo) de algum produto. Em Produtos, passe o custo desses produtos para manual ou escolha outro fornecedor; ou apenas desative este fornecedor.",
};

const CAMPOS = ["nome", "razao_social", "cnpj", "telefone", "whatsapp", "email", "cidade", "endereco", "observacoes"];
const paraLinha = (f) => Object.fromEntries(CAMPOS.map((c) => [c, f[c] ?? null]));

export function criarRepositorioFornecedores(cliente) {
  const tabela = () => cliente.from("fornecedores");
  const executar = (consulta) => executarBase(consulta, MENSAGENS);
  // Quantos preços de compra cada fornecedor tem cadastrados.
  const COLUNAS = "*, precos:produto_precos_fornecedor(count)";
  const deLinha = ({ precos, ...f }) => ({ ...f, totalPrecos: precos?.[0]?.count ?? 0 });

  return {
    /** Lista paginada com pesquisa por nome, razão social, cidade ou CNPJ. */
    async listar({ empresa, busca = "", status = "ativos", pagina = 1, porPagina = 25 }) {
      if (!empresa) throw new ErroDados("Escolha a empresa.", { tipo: "invalido" });
      const de = (pagina - 1) * porPagina;
      let consulta = tabela()
        .select(COLUNAS, { count: "exact" })
        .eq("empresa", empresa)
        .order("nome", { ascending: true })
        .range(de, de + porPagina - 1);
      if (status === "ativos") consulta = consulta.eq("ativo", true);
      if (status === "inativos") consulta = consulta.eq("ativo", false);

      const termo = limparBusca(busca);
      if (termo) {
        const condicoes = ["nome", "razao_social", "cidade"].map((c) => `${c}.ilike."*${termo}*"`);
        const digitos = somenteDigitos(termo);
        if (digitos.length >= 3) condicoes.push(`cnpj.like."*${digitos}*"`);
        consulta = consulta.or(condicoes.join(","));
      }
      const { data, count } = await executar(consulta);
      return { itens: data.map(deLinha), total: count ?? data.length };
    },

    /** Todos os fornecedores ativos da empresa (para listas de seleção). */
    async listarAtivos(empresa) {
      const { data } = await executar(tabela().select("id, nome, cidade").eq("empresa", empresa).eq("ativo", true).order("nome").limit(1000));
      return data;
    },

    async buscar(id) {
      const { data } = await executar(tabela().select(COLUNAS).eq("id", id).maybeSingle());
      return data ? deLinha(data) : null;
    },

    async criar(empresa, fornecedor) {
      const { data } = await executar(tabela().insert({ empresa, ...paraLinha(fornecedor) }).select(COLUNAS).single());
      return deLinha(data);
    },

    /** Atualiza só se ninguém alterou o registro desde que foi aberto. */
    async atualizar(id, fornecedor, { atualizadoEm }) {
      const { data } = await executar(
        tabela().update(paraLinha(fornecedor)).eq("id", id).eq("atualizado_em", atualizadoEm).select(COLUNAS).maybeSingle(),
      );
      if (data) return deLinha(data);
      if (!(await this.buscar(id))) throw new ErroDados("Fornecedor não encontrado. Ele pode ter sido excluído.", { tipo: "nao_encontrado" });
      throw new ErroDados("Este fornecedor foi alterado por outra pessoa enquanto você editava. Feche e abra novamente para ver os dados atuais.", { tipo: "conflito" });
    },

    async alterarStatus(id, ativo) {
      const { data } = await executar(tabela().update({ ativo }).eq("id", id).select(COLUNAS).maybeSingle());
      if (!data) throw new ErroDados("Fornecedor não encontrado.", { tipo: "nao_encontrado" });
      return deLinha(data);
    },

    /**
     * Exclui o fornecedor. Os preços de compra dele são apagados junto
     * (o banco faz isso). Se ele for a origem do custo de algum produto,
     * o banco recusa a exclusão.
     */
    async excluir(id) {
      const { data } = await executar(tabela().delete().eq("id", id).select("id"));
      if (!data.length) throw new ErroDados("Fornecedor não encontrado.", { tipo: "nao_encontrado" });
    },
  };
}
