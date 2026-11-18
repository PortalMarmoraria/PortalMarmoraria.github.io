/**
 * Repositório genérico para cadastros simples (acabamentos e, na Etapa 6,
 * serviços): nome, descrição, valor, forma de cobrança e situação.
 *
 * Por que genérico? As duas tabelas têm a mesma forma e as mesmas regras.
 * Escrever o código uma vez evita que uma tenha uma correção e a outra não.
 */
import { deBanco, paraBanco } from "../core/dinheiro.js";
import { ErroDados } from "./erros.js";
import { executar as executarBase, limparBusca } from "./base.js";

/**
 * @param {object} cliente      cliente Supabase
 * @param {object} opcoes
 * @param {string} opcoes.tabela          nome da tabela no schema mpro
 * @param {string} opcoes.nomeSingular    ex.: "acabamento" (para mensagens)
 * @param {object} opcoes.mensagens       { duplicado, emUso }
 */
export function criarRepositorioCadastroSimples(cliente, { tabela, nomeSingular, mensagens }) {
  const MENSAGENS = { duplicadoCampo: "nome", ...mensagens };
  const consultaBase = () => cliente.from(tabela);
  const executar = (consulta) => executarBase(consulta, MENSAGENS);
  const Nome = nomeSingular[0].toUpperCase() + nomeSingular.slice(1);

  const deLinha = (linha) => ({ ...linha, valorCentavos: deBanco(linha.valor) });
  const paraLinha = (item) => ({
    nome: item.nome,
    descricao: item.descricao ?? null,
    unidade_cobranca: item.unidade_cobranca,
    valor: paraBanco(item.valorCentavos),
  });

  return {
    async listar({ empresa, busca = "", cobranca = "", status = "ativos", pagina = 1, porPagina = 25 }) {
      if (!empresa) throw new ErroDados("Escolha a empresa.", { tipo: "invalido" });
      const de = (pagina - 1) * porPagina;
      let consulta = consultaBase()
        .select("*", { count: "exact" })
        .eq("empresa", empresa)
        .order("nome", { ascending: true })
        .range(de, de + porPagina - 1);
      if (status === "ativos") consulta = consulta.eq("ativo", true);
      if (status === "inativos") consulta = consulta.eq("ativo", false);
      if (cobranca) consulta = consulta.eq("unidade_cobranca", cobranca);
      const termo = limparBusca(busca);
      if (termo) consulta = consulta.or(`nome.ilike."*${termo}*",descricao.ilike."*${termo}*"`);
      const { data, count } = await executar(consulta);
      return { itens: data.map(deLinha), total: count ?? data.length };
    },

    /** Ativos da empresa, para as listas de seleção do orçamento. */
    async listarAtivos(empresa) {
      const { data } = await executar(consultaBase().select("*").eq("empresa", empresa).eq("ativo", true).order("nome").limit(1000));
      return data.map(deLinha);
    },

    async buscar(id) {
      const { data } = await executar(consultaBase().select("*").eq("id", id).maybeSingle());
      return data ? deLinha(data) : null;
    },

    async criar(empresa, item) {
      const { data } = await executar(consultaBase().insert({ empresa, ...paraLinha(item) }).select("*").single());
      return deLinha(data);
    },

    async atualizar(id, item, { atualizadoEm }) {
      const { data } = await executar(
        consultaBase().update(paraLinha(item)).eq("id", id).eq("atualizado_em", atualizadoEm).select("*").maybeSingle(),
      );
      if (data) return deLinha(data);
      if (!(await this.buscar(id))) throw new ErroDados(`${Nome} não encontrado. Ele pode ter sido excluído.`, { tipo: "nao_encontrado" });
      throw new ErroDados(`Este ${nomeSingular} foi alterado por outra pessoa enquanto você editava. Feche e abra novamente para ver os dados atuais.`, { tipo: "conflito" });
    },

    async alterarStatus(id, ativo) {
      const { data } = await executar(consultaBase().update({ ativo }).eq("id", id).select("*").maybeSingle());
      if (!data) throw new ErroDados(`${Nome} não encontrado.`, { tipo: "nao_encontrado" });
      return deLinha(data);
    },

    /** O banco recusa (on delete restrict) se já foi usado em orçamentos. */
    async excluir(id) {
      const { data } = await executar(consultaBase().delete().eq("id", id).select("id"));
      if (!data.length) throw new ErroDados(`${Nome} não encontrado.`, { tipo: "nao_encontrado" });
    },
  };
}
