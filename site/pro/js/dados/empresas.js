/**
 * Repositório dos dados da empresa (cabeçalho do resumo comercial).
 * Só os campos de contato podem ser alterados pela API (permissão por coluna).
 */
import { ErroDados } from "./erros.js";
import { executar } from "./base.js";

const CAMPOS = ["nome", "razao_social", "cnpj", "telefone", "whatsapp", "email", "site", "endereco", "cidade", "uf", "cep", "texto_resumo"];
const COLUNAS = ["codigo", ...CAMPOS, "atualizado_em"].join(", ");

export function criarRepositorioEmpresas(cliente) {
  return {
    async buscar(codigo) {
      const { data } = await executar(cliente.from("empresas").select(COLUNAS).eq("codigo", codigo).maybeSingle());
      return data;
    },

    /** Grava só se ninguém alterou desde que foi aberto (compara atualizado_em). */
    async atualizar(codigo, dados, { atualizadoEm }) {
      const linha = Object.fromEntries(CAMPOS.map((k) => [k, dados[k] ?? null]));
      const { data } = await executar(cliente.from("empresas").update(linha).eq("codigo", codigo).eq("atualizado_em", atualizadoEm).select(COLUNAS).maybeSingle());
      if (data) return data;
      const atual = await this.buscar(codigo);
      if (!atual) throw new ErroDados("Empresa não encontrada.", { tipo: "nao_encontrado" });
      // Ninguém alterou e mesmo assim nada foi gravado: a conta não pode alterar (só administradores).
      if (new Date(atual.atualizado_em).getTime() === new Date(atualizadoEm).getTime()) {
        throw new ErroDados("Somente administradores alteram os dados da empresa.", { tipo: "permissao" });
      }
      throw new ErroDados("Os dados da empresa foram alterados por outra pessoa enquanto você editava. Feche e abra de novo.", { tipo: "conflito" });
    },
  };
}
