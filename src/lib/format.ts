// Un arrondi qui tombe à zéro s'écrit « 0 », jamais « -0 ».
export const fmtSigned = (v: number) => { const r = Math.round(v * 100) / 100 || 0; return (r > 0 ? '+' : '') + r.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) }
export const nf = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined ? '—' : v === Infinity ? '∞' : v.toLocaleString('fr-FR', { maximumFractionDigits: d })
export const rf = (v: number | null | undefined) => (v === null || v === undefined ? '—' : fmtSigned(v) + ' R')
export const pct = (v: number | null) => (v === null ? '—' : Math.round(v * 100) + ' %')
export const tone = (v: number | null | undefined) => (v === null || v === undefined || v === 0 ? '' : v > 0 ? 'pos' : 'neg')
// « 1 trade », « 3 trades » : jamais de « trade(s) ».
export const nTrades = (n: number) => `${n} trade${n > 1 ? 's' : ''}`
export const dateFr = (iso: string) => iso.split('-').reverse().join('/')

/** Nombre tapé à la main : espaces et symbole monétaire ignorés, virgule ou point pour les décimales. Vide = NaN. */
export function parseDecimal(s: string): number {
  const t = s.replace(/[\s$€]/g, '')
  return t ? Number(t.replace(',', '.')) : NaN
}
const GROUPED = /^[1-9]\d{0,2}([.,])\d{3}(?:\1\d{3})*(?:(?!\1)[.,]\d+)?$/
/** Montant : « 25.000 » et « 25,000 » valent 25 000. À ne pas utiliser pour un cours, qui peut avoir trois décimales. */
export function parseAmount(s: string): number {
  const t = s.replace(/[\s$€]/g, '')
  const sep = t.match(GROUPED)?.[1]
  return parseDecimal(sep ? t.replaceAll(sep, '') : t)
}
