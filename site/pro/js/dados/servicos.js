/** Repositório de serviços adicionais (usa o repositório genérico de cadastro simples). */
import { criarRepositorioCadastroSimples } from "./cadastro-simples.js";

export function criarRepositorioServicos(cliente) {
  return criarRepositorioCadastroSimples(cliente, {
    tabela: "servicos",
    nomeSingular: "serviço",
    mensagens: {
      duplicado: "Já existe um serviço com este nome nesta empresa.",
      emUso: "Este serviço já foi usado em orçamentos e não pode ser excluído. Desative-o para que não apareça em novos orçamentos.",
    },
  });
}
