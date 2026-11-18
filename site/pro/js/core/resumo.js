/**
 * RESUMO COMERCIAL: o que o cliente vê.
 *
 * Função pura: recebe o orçamento salvo (repositório, buscar()) e devolve só
 * textos e valores já formatados, prontos para a tela, para a impressão e,
 * no futuro, para gerar um PDF sem depender do navegador.
 *
 * Nunca inclui dados internos: custo, margem, markup, fornecedor ou código
 * do produto. O orçamento salvo já não traz custo; esta função também não o
 * procuraria.
 *
 * Opções (escolhidas na tela, na hora de imprimir):
 *   mostrarValores  valor de cada peça (padrão: sim). Os totais sempre aparecem.
 *   mostrarCalculo  como cada valor foi calculado (padrão: não).
 */
import { formatarReais, formatarPercentual } from "./dinheiro.js";
import { formatarArea, formatarMetros, formatarQuantidade } from "./medidas.js";
import { rotuloCategoria, unidadeCurta } from "./produto.js";
import { cobrancaAcabamento } from "./acabamento.js";
import { cobrancaServico } from "./servico.js";
import { formatarDocumento } from "./documentos.js";

const R = (c) => formatarReais(c ?? 0);
const data = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};
const pecas = (q) => (q === 1 ? "1 peça" : `${q} peças`);

/** "3,10 m" / "2 un" / null (fixo) */
function quantidadeTexto(unidade, mil, curto) {
  if (unidade === "fixo") return null;
  return `${unidade === "un" ? String(mil / 1000) : formatarQuantidade(mil)} ${curto}`;
}

function medidas(p) {
  const u = p.produto.unidade;
  if (u === "m2") return `${formatarMetros(p.comprimentoMm)} × ${formatarMetros(p.larguraMm)} m (${formatarArea(p.comprimentoMm * p.larguraMm)} m²)`;
  if (u === "ml") return `${formatarMetros(p.comprimentoMm)} m`;
  return null;
}

function calculoPeca(p) {
  const m = p.produto;
  const linhas = [];
  const preco = `${R(m.precoCentavos)}/${unidadeCurta(m.unidade)}`;
  if (m.unidade === "m2") linhas.push(`Material: ${formatarArea(p.comprimentoMm * p.larguraMm)} m² × ${pecas(p.quantidade)} × ${preco} = ${R(p.valorMaterialCentavos)}`);
  else if (m.unidade === "ml") linhas.push(`Material: ${formatarMetros(p.comprimentoMm)} m × ${pecas(p.quantidade)} × ${preco} = ${R(p.valorMaterialCentavos)}`);
  else linhas.push(`Material: ${p.quantidade} ${unidadeCurta(m.unidade)} × ${R(m.precoCentavos)} = ${R(p.valorMaterialCentavos)}`);
  const linha = (nome, unidade, mil, valor, total, curto) => {
    const q = quantidadeTexto(unidade, mil, curto);
    return `${nome}: ${q ? `${q} por peça × ` : ""}${pecas(p.quantidade)} × ${R(valor)} = ${R(total)}`;
  };
  if (p.acabamento) {
    const a = p.acabamento;
    linhas.push(linha(a.nome, a.unidade, a.quantidadeMil, a.valorCentavos, p.valorAcabamentoCentavos, cobrancaAcabamento(a.unidade)?.curto ?? a.unidade));
  }
  for (const s of p.servicos) linhas.push(linha(s.nome, s.unidade, s.quantidadeMil, s.valorCentavos, s.totalCentavos, cobrancaServico(s.unidade)?.curto ?? s.unidade));
  return linhas;
}

export function montarResumo(o, { mostrarValores = true, mostrarCalculo = false } = {}) {
  const c = o.cliente ?? {};
  const t = o.totais;
  const descontoPercentual = t.descontos - o.descontoValorCentavos;

  const itens = o.pecas.map((p) => {
    const m = p.produto;
    const espessura = m.espessuraMm ? `${String(m.espessuraMm).replace(".", ",")} mm` : null;
    const extras = [];
    if (p.acabamento) {
      const q = quantidadeTexto(p.acabamento.unidade, p.acabamento.quantidadeMil, cobrancaAcabamento(p.acabamento.unidade)?.curto ?? "");
      extras.push(`Acabamento ${p.acabamento.nome}${q ? ` (${q} por peça)` : ""}`);
    }
    for (const s of p.servicos) {
      const q = quantidadeTexto(s.unidade, s.quantidadeMil, cobrancaServico(s.unidade)?.curto ?? "");
      extras.push(`${s.nome}${q ? ` (${q} por peça)` : ""}`);
    }
    return {
      numero: p.ordem,
      nome: p.nome,
      tipo: p.tipo || null,
      material: [m.nome, rotuloCategoria(m.categoria), espessura].filter(Boolean).join(" · "),
      medidas: medidas(p),
      quantidade: p.quantidade,
      quantidadeTexto: m.unidade === "un" || m.unidade === "pc" ? `${p.quantidade} ${unidadeCurta(m.unidade)}` : pecas(p.quantidade),
      extras,
      observacoes: p.observacoes || null,
      calculo: mostrarCalculo ? calculoPeca(p) : [],
      valor: mostrarValores ? R(p.subtotalCentavos) : null,
    };
  });

  const servicos = o.servicosGerais.map((s) => {
    const q = quantidadeTexto(s.unidade, s.quantidadeMil, cobrancaServico(s.unidade)?.curto ?? "");
    return {
      nome: s.nome,
      detalhe: mostrarCalculo && q ? `${q} × ${R(s.valorCentavos)}` : null,
      valor: R(s.totalCentavos),
    };
  });

  const totais = [{ rotulo: "Subtotal", valor: R(t.subtotal) }];
  if (o.descontoPercentual) totais.push({ rotulo: `Desconto (${formatarPercentual(o.descontoPercentual)})`, valor: `−${R(descontoPercentual)}` });
  if (o.descontoValorCentavos) totais.push({ rotulo: "Desconto", valor: `−${R(o.descontoValorCentavos)}` });
  if (o.acrescimoCentavos) totais.push({ rotulo: "Acréscimo", valor: R(o.acrescimoCentavos) });
  totais.push({ rotulo: "Total", valor: R(t.total), destaque: true });

  return {
    titulo: `Orçamento ${o.numero}`,
    numero: o.numero,
    data: data(o.data),
    validade: data(o.validade),
    cliente: {
      nome: c.nome ?? "",
      documento: c.documento ? formatarDocumento(c.documento) : null,
      contato: [c.whatsapp || c.telefone, c.email].filter(Boolean).join(" · ") || null,
      local: [c.cidade, c.uf].filter(Boolean).join("/") || null,
    },
    descricao: o.descricao || null,
    itens,
    servicos,
    totais,
    condicoesPagamento: o.condicoesPagamento || null,
    observacoes: o.observacoes || null,
    // Só para a tela (não vai para o cliente): situação que pede atenção antes de enviar.
    alerta: o.status === "cancelado" ? "Este orçamento está cancelado."
      : o.status === "recusado" ? "Este orçamento está recusado." : null,
  };
}
