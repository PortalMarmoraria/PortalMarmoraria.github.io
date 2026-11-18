/**
 * Repositório de clientes.
 * Recebe o cliente Supabase de fora (mesmo padrão dos outros repositórios).
 */
import { ErroDados } from "./erros.js";
import { executar as executarBase, limparBusca } from "./base.js";
import { somenteDigitos } from "../core/documentos.js";

const MENSAGENS = {
  duplicado: "Já existe um cliente com este CPF/CNPJ nesta empresa.",
  duplicadoCampo: "documento",
  emUso: "Este cliente tem orçamentos e não pode ser excluído. Desative-o para que não apareça em novos orçamentos.",
};

const CAMPOS = ["nome", "documento", "telefone", "whatsapp", "email", "cep", "endereco", "numero", "bairro", "cidade", "uf", "observacoes"];
const paraLinha = (c) => Object.fromEntries(CAMPOS.map((k) => [k, c[k] ?? null]));

/** Condição de busca: nome, cidade, e-mail e, se houver dígitos, CPF/CNPJ e telefones. */
function condicoesBusca(termo) {
  const limpo = limparBusca(termo);
  if (!limpo) return null;
  const condicoes = ["nome", "cidade", "email"].map((c) => `${c}.ilike."*${limpo}*"`);
  const digitos = somenteDigitos(limpo);
  if (digitos.length >= 3) {
    condicoes.push(`documento.like."*${digitos}*"`);
    // Telefones são guardados formatados: "(11) 98765-4321". Busca pelos últimos dígitos digitados.
    if (digitos.length >= 4) {
      const final = digitos.slice(-4);
      condicoes.push(`telefone.like."*${final}*"`, `whatsapp.like."*${final}*"`);
    }
  }
  return condicoes.join(",");
}

export function criarRepositorioClientes(cliente) {
  const tabela = () => cliente.from("clientes");
  const executar = (consulta) => executarBase(consulta, MENSAGENS);
  // Quantos orçamentos cada cliente tem (dado real, contado pelo banco).
  const COLUNAS = "*, orcamentos(count)";
  const deLinha = ({ orcamentos, ...c }) => ({ ...c, totalOrcamentos: orcamentos?.[0]?.count ?? 0 });

  return {
    async listar({ empresa, busca = "", status = "ativos", pagina = 1, porPagina = 25 }) {
      if (!empresa) throw new ErroDados("Escolha a empresa.", { tipo: "invalido" });
      const de = (pagina - 1) * porPagina;
      let consulta = tabela().select(COLUNAS, { count: "exact" }).eq("empresa", empresa).order("nome").range(de, de + porPagina - 1);
      if (status === "ativos") consulta = consulta.eq("ativo", true);
      if (status === "inativos") consulta = consulta.eq("ativo", false);
      const condicoes = condicoesBusca(busca);
      if (condicoes) consulta = consulta.or(condicoes);
      const { data, count } = await executar(consulta);
      return { itens: data.map(deLinha), total: count ?? data.length };
    },

    /**
     * Busca rápida para escolher o cliente no orçamento (Etapa 9):
     * só ativos, no máximo `limite` resultados.
     */
    async pesquisarParaSelecao(empresa, termo, { limite = 8 } = {}) {
      let consulta = tabela().select("id, nome, documento, cidade, uf, telefone, whatsapp").eq("empresa", empresa).eq("ativo", true).order("nome").limit(limite);
      const condicoes = condicoesBusca(termo);
      if (condicoes) consulta = consulta.or(condicoes);
      const { data } = await executar(consulta);
      return data;
    },

    async buscar(id) {
      const { data } = await executar(tabela().select(COLUNAS).eq("id", id).maybeSingle());
      return data ? deLinha(data) : null;
    },

    async criar(empresa, dados) {
      const { data } = await executar(tabela().insert({ empresa, ...paraLinha(dados) }).select(COLUNAS).single());
      return deLinha(data);
    },

    async atualizar(id, dados, { atualizadoEm }) {
      const { data } = await executar(tabela().update(paraLinha(dados)).eq("id", id).eq("atualizado_em", atualizadoEm).select(COLUNAS).maybeSingle());
      if (data) return deLinha(data);
      if (!(await this.buscar(id))) throw new ErroDados("Cliente não encontrado. Ele pode ter sido excluído.", { tipo: "nao_encontrado" });
      throw new ErroDados("Este cliente foi alterado por outra pessoa enquanto você editava. Feche e abra novamente para ver os dados atuais.", { tipo: "conflito" });
    },

    async alterarStatus(id, ativo) {
      const { data } = await executar(tabela().update({ ativo }).eq("id", id).select(COLUNAS).maybeSingle());
      if (!data) throw new ErroDados("Cliente não encontrado.", { tipo: "nao_encontrado" });
      return deLinha(data);
    },

    /** O banco recusa (on delete restrict) se o cliente tiver orçamentos. */
    async excluir(id) {
      const { data } = await executar(tabela().delete().eq("id", id).select("id"));
      if (!data.length) throw new ErroDados("Cliente não encontrado.", { tipo: "nao_encontrado" });
    },
  };
}
