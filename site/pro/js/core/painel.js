/**
 * DASHBOARD: períodos e indicadores. Arquivo puro (testado na unidade).
 *
 * O banco (mpro.painel_orcamentos) devolve só contagens e somas em centavos;
 * aqui ficam as contas de apresentação, todas com inteiros:
 *   valor orçado     soma dos orçamentos do período, SEM os cancelados
 *                    (é o valor proposto ao cliente, NÃO é faturamento)
 *   taxa de aprovação  aprovados ÷ (aprovados + recusados); rascunhos,
 *                    enviados e cancelados não entram (ainda não foram decididos)
 *   ticket médio     valor dos aprovados ÷ quantidade de aprovados
 */
import { STATUS_ORCAMENTO } from "./status.js";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = (a, m, d) => new Date(Date.UTC(a, m, d)).toISOString().slice(0, 10);

/** Períodos do filtro, a partir da data de hoje (AAAA-MM-DD, no fuso do usuário). */
export function periodos(hoje) {
  const [a, m, d] = hoje.split("-").map(Number);
  const mes = m - 1;
  return {
    mes: { de: iso(a, mes, 1), ate: iso(a, mes + 1, 0), rotulo: "Este mês", detalhe: `${MESES[mes]} de ${a}` },
    mesPassado: {
      de: iso(a, mes - 1, 1), ate: iso(a, mes, 0), rotulo: "Mês passado",
      detalhe: `${MESES[(mes + 11) % 12]} de ${mes === 0 ? a - 1 : a}`,
    },
    dias90: { de: iso(a, mes, d - 89), ate: hoje, rotulo: "Últimos 90 dias", detalhe: `${iso(a, mes, d - 89).split("-").reverse().join("/")} a ${hoje.split("-").reverse().join("/")}` },
  };
}

/** a ÷ b arredondado meio para cima (inteiros não negativos). */
function dividir(a, b) {
  return Number((BigInt(a) * 2n + BigInt(b)) / (BigInt(b) * 2n));
}

/**
 * @param {object} dados  resposta de mpro.painel_orcamentos
 * @returns {{status: object[], quantidade: number, valorOrcado: number, emAberto: number,
 *            taxaAprovacao: number|null, decididos: number, ticketMedio: number|null, materiais: object[], vencendo: object[], vencendoTotal: number}}
 *   taxaAprovacao em centésimos de ponto (6667 = 66,67%); dinheiro em centavos.
 */
export function resumirPainel(dados) {
  const bruto = dados?.por_status ?? {};
  const status = STATUS_ORCAMENTO.map((s) => ({
    valor: s.valor, rotulo: s.rotulo,
    quantidade: bruto[s.valor]?.quantidade ?? 0,
    total: Number(bruto[s.valor]?.total ?? 0),
  }));
  const de = (v) => status.find((s) => s.valor === v);
  const quantidade = status.reduce((t, s) => t + s.quantidade, 0);
  const valorOrcado = status.filter((s) => s.valor !== "cancelado").reduce((t, s) => t + s.total, 0);
  const aprovados = de("aprovado"), recusados = de("recusado");
  const decididos = aprovados.quantidade + recusados.quantidade;
  const maior = Math.max(1, ...status.map((s) => s.quantidade));
  return {
    status: status.map((s) => ({ ...s, proporcao: quantidade ? s.quantidade / maior : 0 })),
    quantidade,
    valorOrcado,
    emAberto: de("enviado").quantidade,
    decididos,
    taxaAprovacao: decididos ? dividir(aprovados.quantidade * 10_000, decididos) : null,
    ticketMedio: aprovados.quantidade ? dividir(aprovados.total, aprovados.quantidade) : null,
    materiais: (dados?.materiais ?? []).map((m) => ({
      id: m.id, nome: m.nome, unidade: m.unidade, orcamentos: m.orcamentos, pecas: m.pecas,
      areaMm2: Number(m.area_mm2), metrosMm: Number(m.metros_mm), valor: Number(m.valor),
    })),
    vencendo: (dados?.vencendo ?? []).map((v) => ({ id: v.id, numero: v.numero, validade: v.validade, cliente: v.cliente, total: Number(v.total) })),
    vencendoTotal: dados?.vencendo_total ?? 0,
  };
}

/** 6667 → "66,7%" (uma casa); null → "—" */
export function formatarTaxa(centesimos) {
  if (centesimos === null || centesimos === undefined) return "—";
  const decimos = dividir(centesimos, 10);
  return `${Math.trunc(decimos / 10)},${decimos % 10}%`;
}
