/** Formatação de datas para exibição (fuso do navegador, padrão brasileiro). */
const DATA_HORA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const DATA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });

export const formatarDataHora = (valor) => (valor ? DATA_HORA.format(new Date(valor)) : "—");
export const formatarData = (valor) => (valor ? DATA.format(new Date(valor)) : "—");

/** Escapa texto para uso seguro dentro de HTML montado com template strings. */
export function escapar(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/**
 * Data sem hora vinda do banco ("2026-11-11") → "11/11/2026".
 * Não passa por new Date(): "2026-11-11" seria meia-noite UTC e, no Brasil,
 * apareceria como o dia anterior.
 */
export function formatarDataIso(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}
