/**
 * Tela "Serviços". A mecânica (lista, formulário, status, exclusão) é a mesma
 * de Acabamentos, em ui/pagina-cadastro-simples.js; aqui ficam só as regras do serviço.
 */
import { COBRANCAS_SERVICO, validarServico } from "../core/servico.js";
import { criarRepositorioServicos } from "../dados/servicos.js";
import { iniciarPaginaCadastroSimples } from "../ui/pagina-cadastro-simples.js";

iniciarPaginaCadastroSimples({
  criarRepositorio: criarRepositorioServicos,
  singular: "serviço",
  plural: "serviços",
  modulo: "servicos",
  cobrancas: COBRANCAS_SERVICO,
  validar: (entrada) => {
    const { valido, erros, servico } = validarServico(entrada);
    return { valido, erros, item: servico };
  },
  textoVazio: "Cadastre furos, recortes, instalação, frete e outros serviços com o valor e a forma de cobrança.",
});
