/** Repositório de acabamentos (usa o repositório genérico de cadastro simples). */
import { criarRepositorioCadastroSimples } from "./cadastro-simples.js";

export function criarRepositorioAcabamentos(cliente) {
  return criarRepositorioCadastroSimples(cliente, {
    tabela: "acabamentos",
    nomeSingular: "acabamento",
    mensagens: {
      duplicado: "Já existe um acabamento com este nome nesta empresa.",
      emUso: "Este acabamento já foi usado em orçamentos e não pode ser excluído. Desative-o para que não apareça em novos orçamentos.",
    },
  });
}
