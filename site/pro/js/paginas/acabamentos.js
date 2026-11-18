/**
 * Tela "Acabamentos". Toda a mecânica (lista, formulário, status, exclusão)
 * está em ui/pagina-cadastro-simples.js; aqui ficam só as regras do acabamento.
 */
import { COBRANCAS_ACABAMENTO, validarAcabamento } from "../core/acabamento.js";
import { criarRepositorioAcabamentos } from "../dados/acabamentos.js";
import { iniciarPaginaCadastroSimples } from "../ui/pagina-cadastro-simples.js";

iniciarPaginaCadastroSimples({
  criarRepositorio: criarRepositorioAcabamentos,
  singular: "acabamento",
  plural: "acabamentos",
  modulo: "acabamentos",
  cobrancas: COBRANCAS_ACABAMENTO,
  validar: (entrada) => {
    const { valido, erros, acabamento } = validarAcabamento(entrada);
    return { valido, erros, item: acabamento };
  },
  textoVazio: "Cadastre os acabamentos de borda (reto, meio bole, meia esquadria…) com o valor e a forma de cobrança.",
});
