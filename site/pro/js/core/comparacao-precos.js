/**
 * Comparação dos preços de COMPRA de um produto entre fornecedores.
 * Não mistura com o preço de venda: só olha preco_compra.
 * Arquivo puro.
 *
 * Entrada: [{ fornecedorId, fornecedorNome, compraCentavos, ativo }]
 * Saída: lista ordenada do menor para o maior preço, com:
 *   menor       true no(s) fornecedor(es) com o menor preço entre os ativos
 *   diferenca   centavos acima do menor preço (0 no menor)
 *   percentual  centésimos de ponto acima do menor (ex.: 811 = 8,11%)
 */
import { dividirArredondando } from "./dinheiro.js";

export function compararPrecos(precos) {
  const ordenados = [...precos].sort((a, b) => a.compraCentavos - b.compraCentavos || a.fornecedorNome.localeCompare(b.fornecedorNome, "pt-BR"));
  const ativos = ordenados.filter((p) => p.ativo !== false);
  const menor = ativos.length ? ativos[0].compraCentavos : null;

  return ordenados.map((p) => {
    const comparavel = menor !== null && p.ativo !== false;
    return {
      ...p,
      menor: comparavel && p.compraCentavos === menor,
      diferenca: comparavel ? p.compraCentavos - menor : null,
      percentual: comparavel && menor > 0 ? dividirArredondando((p.compraCentavos - menor) * 10_000, menor) : null,
    };
  });
}
