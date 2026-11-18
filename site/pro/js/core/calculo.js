/**
 * MOTOR DE CÁLCULO DO ORÇAMENTO
 *
 * Função pura: recebe números inteiros e devolve números inteiros.
 * Não acessa tela, banco nem rede. Os preços vêm dos cadastros, mas chegam
 * aqui já copiados para cada item (é o que preserva o preço histórico).
 *
 * UNIDADES (sempre inteiros):
 *   dinheiro            centavos            R$ 220,00 → 22000
 *   medidas             milímetros          2,50 m    → 2500
 *   quantidade decimal  milésimos           3,10 m    → 3100   (acabamento e serviços)
 *   percentual          centésimos de ponto 5,5%      → 550
 *
 * REGRAS (aprovadas na Etapa 8):
 *   Material m²     valor = comprimento × largura × quantidade × preço por m²
 *   Material ml     valor = comprimento × quantidade × preço por metro
 *   Material un/pç  valor = quantidade × preço
 *   Acabamento      valor = metragem trabalhada POR PEÇA × quantidade de peças × preço
 *                   (un: unidades por peça; fixo: uma vez por peça)
 *   Serviço da peça valor = quantidade POR PEÇA × quantidade de peças × preço (fixo: uma vez por peça)
 *   Serviço geral   valor = quantidade × preço (frete, instalação, deslocamento… do orçamento todo)
 *   Cada linha é arredondada ao centavo (meio para cima) e depois as linhas são somadas.
 *   Área exata, sem arredondar medidas e sem perdas de material.
 *   Subtotal        = materiais + acabamentos + serviços (das peças e gerais)
 *   Descontos       = percentual sobre o subtotal (primeiro) + desconto em reais
 *   Total           = subtotal − descontos + acréscimos
 *
 * PONTO DE EXTENSÃO: `opcoes.ajustesMaterial` recebe funções que podem alterar o
 * valor do material de cada peça (ex.: perdas, chapa inteira, margem mínima).
 * Nenhuma regra desse tipo está implementada; elas só serão criadas com aprovação.
 */
import { LIMITES } from "./medidas.js";

export const LIMITE_CENTAVOS = 999_999_999_999; // numeric(12,2) do banco: até 9.999.999.999,99

const UNIDADES_MATERIAL = ["m2", "ml", "un", "pc"];
const UNIDADES_ACABAMENTO = ["ml", "un", "fixo"];
const UNIDADES_SERVICO = ["un", "ml", "m2", "fixo"];

/** Divisão de BigInt com arredondamento meio para cima (valores não negativos). */
function dividirArredondando(numerador, denominador) {
  return (numerador * 2n + denominador) / (denominador * 2n);
}

/** Converte o resultado em Number, verificando o limite do banco. */
function paraCentavos(valor) {
  return valor > BigInt(LIMITE_CENTAVOS) ? null : Number(valor);
}

const inteiroValido = (v) => Number.isSafeInteger(v);

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------
/** artigo + nome: "o comprimento", "a largura". */
function validarMedida(valor, campo, artigo, nome, erros) {
  const Nome = nome[0].toUpperCase() + nome.slice(1);
  if (valor === null || valor === undefined) erros.push({ campo, mensagem: `Informe ${artigo} ${nome}.` });
  else if (!inteiroValido(valor)) erros.push({ campo, mensagem: `${Nome} inválid${artigo}. Use metros, ex.: 2,50.` });
  else if (valor <= 0) erros.push({ campo, mensagem: `${Nome} deve ser maior que zero.` });
  else if (valor > LIMITES.medidaMaximaMm) erros.push({ campo, mensagem: "Medida acima de 100 m. Confira se digitou em metros (ex.: 2,50)." });
}

function validarQuantidadeDecimal(valor, unidade, campo, erros) {
  if (unidade === "fixo") return;
  if (valor === null || valor === undefined) erros.push({ campo, mensagem: unidade === "ml" ? "Informe os metros trabalhados." : "Informe a quantidade." });
  else if (!inteiroValido(valor)) erros.push({ campo, mensagem: "Quantidade inválida." });
  else if (valor <= 0) erros.push({ campo, mensagem: "A quantidade deve ser maior que zero." });
  else if (valor > LIMITES.quantidadeDecimalMaxima) erros.push({ campo, mensagem: "Quantidade muito alta. Confira o valor." });
  else if (unidade === "un" && valor % 1000 !== 0) erros.push({ campo, mensagem: "Use um número inteiro de unidades." });
}

function validarPreco(valor, campo, erros) {
  if (!inteiroValido(valor) || valor < 0) erros.push({ campo, mensagem: "Preço inválido no cadastro." });
}

// ---------------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------------

/** Valor de uma linha de serviço (centavos, BigInt) e validação. */
function linhaServico(servico, quantidadePecas, campo, erros) {
  if (!UNIDADES_SERVICO.includes(servico?.unidade)) {
    erros.push({ campo, mensagem: "Forma de cobrança do serviço inválida." });
    return 0n;
  }
  validarPreco(servico.valorCentavos, campo, erros);
  validarQuantidadeDecimal(servico.quantidadeMil, servico.unidade, `${campo}.quantidade`, erros);
  if (erros.length) return 0n;
  const valor = BigInt(servico.valorCentavos);
  const pecas = BigInt(quantidadePecas);
  if (servico.unidade === "fixo") return valor * pecas;
  return dividirArredondando(BigInt(servico.quantidadeMil) * valor * pecas, 1000n);
}

/**
 * Calcula uma peça. Devolve valores em centavos e os erros encontrados.
 * Uma peça com erro contribui com zero para os totais (o usuário vê o erro e corrige).
 */
export function calcularPeca(peca, { ajustesMaterial = [] } = {}) {
  const erros = [];
  const material = peca?.material;
  const unidade = material?.unidade;

  if (!UNIDADES_MATERIAL.includes(unidade)) erros.push({ campo: "material", mensagem: "Escolha o material." });
  else validarPreco(material.precoCentavos, "material", erros);

  const q = peca?.quantidade;
  if (q === null || q === undefined) erros.push({ campo: "quantidade", mensagem: "Informe a quantidade." });
  else if (!inteiroValido(q) || q < 1) erros.push({ campo: "quantidade", mensagem: "A quantidade deve ser um número inteiro a partir de 1." });
  else if (q > LIMITES.quantidadeMaxima) erros.push({ campo: "quantidade", mensagem: "Quantidade muito alta. Confira o valor." });

  if (unidade === "m2" || unidade === "ml") validarMedida(peca.comprimentoMm, "comprimento", "o", "comprimento", erros);
  if (unidade === "m2") validarMedida(peca.larguraMm, "largura", "a", "largura", erros);

  const acabamento = peca?.acabamento ?? null;
  if (acabamento) {
    if (!UNIDADES_ACABAMENTO.includes(acabamento.unidade)) erros.push({ campo: "acabamento", mensagem: "Forma de cobrança do acabamento inválida." });
    else {
      validarPreco(acabamento.valorCentavos, "acabamento", erros);
      validarQuantidadeDecimal(acabamento.quantidadeMil, acabamento.unidade, "acabamento.quantidade", erros);
    }
  }

  const servicos = peca?.servicos ?? [];   // opcionais: uma peça pode não ter nenhum serviço
  const errosServicos = servicos.map(() => []);

  const vazio = { areaMm2: null, valorMaterial: 0, valorAcabamento: 0, servicos: servicos.map(() => ({ valorTotal: 0 })), valorServicos: 0, subtotal: 0 };
  if (erros.length) {
    servicos.forEach((s, i) => linhaServico(s, 1, `servicos.${i}`, errosServicos[i]));
    return { ...vazio, erros: [...erros, ...errosServicos.flat()] };
  }

  // Material
  const preco = BigInt(material.precoCentavos);
  const pecas = BigInt(q);
  let areaMm2 = null;
  let valorMaterial;
  if (unidade === "m2") {
    areaMm2 = peca.comprimentoMm * peca.larguraMm;
    valorMaterial = dividirArredondando(BigInt(peca.comprimentoMm) * BigInt(peca.larguraMm) * pecas * preco, 1_000_000n);
  } else if (unidade === "ml") {
    valorMaterial = dividirArredondando(BigInt(peca.comprimentoMm) * pecas * preco, 1000n);
  } else {
    valorMaterial = pecas * preco;
  }
  for (const ajustar of ajustesMaterial) valorMaterial = BigInt(ajustar(peca, Number(valorMaterial)));

  // Acabamento (metragem informada pelo usuário, nunca presumida)
  let valorAcabamento = 0n;
  if (acabamento) {
    const valor = BigInt(acabamento.valorCentavos);
    valorAcabamento = acabamento.unidade === "fixo"
      ? valor * pecas
      : dividirArredondando(BigInt(acabamento.quantidadeMil) * valor * pecas, 1000n);
  }

  // Serviços da peça
  const valoresServicos = servicos.map((s, i) => linhaServico(s, q, `servicos.${i}`, errosServicos[i]));
  const valorServicos = valoresServicos.reduce((a, b) => a + b, 0n);
  const subtotal = valorMaterial + valorAcabamento + valorServicos;

  const resultado = {
    areaMm2,
    valorMaterial: paraCentavos(valorMaterial),
    valorAcabamento: paraCentavos(valorAcabamento),
    servicos: valoresServicos.map((v) => ({ valorTotal: paraCentavos(v) })),
    valorServicos: paraCentavos(valorServicos),
    subtotal: paraCentavos(subtotal),
    erros: errosServicos.flat(),
  };
  if (resultado.subtotal === null) return { ...vazio, erros: [{ campo: "subtotal", mensagem: "Valor da peça acima do limite do sistema. Confira medidas e quantidades." }] };
  return resultado;
}

// ---------------------------------------------------------------------------
// Orçamento
// ---------------------------------------------------------------------------

/**
 * Calcula o orçamento completo.
 * @returns {{ valido: boolean, erros: object[], pecas: object[], servicosGerais: object[], totais: object }}
 *   erros: [{ peca?: índice, servicoGeral?: índice, campo, mensagem }]
 */
export function calcularOrcamento(entrada, opcoes = {}) {
  const erros = [];
  const pecas = (entrada?.pecas ?? []).map((peca, indice) => {
    const r = calcularPeca(peca, opcoes);
    r.erros.forEach((e) => erros.push({ peca: indice, ...e }));
    return r;
  });

  const servicosGerais = (entrada?.servicosGerais ?? []).map((s, indice) => {
    const errosLinha = [];
    const valor = linhaServico(s, 1, "servico", errosLinha);
    errosLinha.forEach((e) => erros.push({ servicoGeral: indice, ...e }));
    return { valorTotal: errosLinha.length ? 0 : paraCentavos(valor) };
  });

  const soma = (lista, chave) => lista.reduce((t, x) => t + BigInt(x[chave] ?? 0), 0n);
  const materiais = soma(pecas, "valorMaterial");
  const acabamentos = soma(pecas, "valorAcabamento");
  const servicosPecas = soma(pecas, "valorServicos");
  const servicosGeraisTotal = soma(servicosGerais, "valorTotal");
  const subtotal = materiais + acabamentos + servicosPecas + servicosGeraisTotal;

  // Ajustes
  const pct = entrada?.descontoPercentual ?? 0;
  const descontoValor = entrada?.descontoValorCentavos ?? 0;
  const acrescimo = entrada?.acrescimoCentavos ?? 0;
  if (!inteiroValido(pct) || pct < 0 || pct > 10_000) erros.push({ campo: "descontoPercentual", mensagem: "O desconto percentual deve estar entre 0% e 100%." });
  if (!inteiroValido(descontoValor) || descontoValor < 0) erros.push({ campo: "descontoValor", mensagem: "O desconto em reais não pode ser negativo." });
  if (!inteiroValido(acrescimo) || acrescimo < 0) erros.push({ campo: "acrescimo", mensagem: "O acréscimo não pode ser negativo." });

  const pctOk = inteiroValido(pct) && pct >= 0 && pct <= 10_000 ? pct : 0;
  const valorOk = inteiroValido(descontoValor) && descontoValor >= 0 ? descontoValor : 0;
  const acrescimoOk = inteiroValido(acrescimo) && acrescimo >= 0 ? acrescimo : 0;

  const descontoPercentualValor = dividirArredondando(subtotal * BigInt(pctOk), 10_000n);
  const totalDescontos = descontoPercentualValor + BigInt(valorOk);
  if (totalDescontos > subtotal) erros.push({ campo: "descontoValor", mensagem: "Os descontos não podem ser maiores que o subtotal." });
  const total = subtotal - (totalDescontos > subtotal ? subtotal : totalDescontos) + BigInt(acrescimoOk);

  const totais = {
    materiais: paraCentavos(materiais),
    acabamentos: paraCentavos(acabamentos),
    servicosPecas: paraCentavos(servicosPecas),
    servicosGerais: paraCentavos(servicosGeraisTotal),
    servicos: paraCentavos(servicosPecas + servicosGeraisTotal),
    subtotal: paraCentavos(subtotal),
    descontoPercentualValor: paraCentavos(descontoPercentualValor),
    descontoValor: valorOk,
    totalDescontos: paraCentavos(totalDescontos > subtotal ? subtotal : totalDescontos),
    acrescimo: acrescimoOk,
    total: paraCentavos(total),
  };
  if (Object.values(totais).some((v) => v === null)) erros.push({ campo: "total", mensagem: "Total acima do limite do sistema (R$ 9.999.999.999,99)." });

  return { valido: erros.length === 0, erros, pecas, servicosGerais, totais };
}
