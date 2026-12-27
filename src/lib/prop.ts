import type { PropAccount } from './types'

export interface PropRisk {
  amount: number      // risque conseillé par trade, arrondi au dollar inférieur
  atDailyMax: boolean // au niveau de la perte journalière max, ou ramené à elle : un seul stop l'atteint
  stops: number | null    // stops de suite, à ce montant, qui vident le compte ; null si le montant est nul
  dayStops: number | null // stops qui atteignent la perte journalière max ; null sans limite, ou si le drawdown est vidé avant
}

/** Le vrai capital d'un compte propfirm est son drawdown restant, pas sa taille affichée. */
export function propRisk(a: Pick<PropAccount, 'drawdown_left' | 'risk_pct' | 'daily_loss'>): PropRisk {
  const raw = a.drawdown_left * a.risk_pct / 100
  const atDailyMax = a.daily_loss !== null && raw + 1e-9 >= a.daily_loss
  // Marge d'arrondi : un calcul qui vaut 200 peut sortir à 199,9999…
  const amount = Math.floor((atDailyMax ? a.daily_loss! : raw) + 1e-9)
  const dayStops = a.daily_loss !== null && amount > 0 && a.daily_loss < a.drawdown_left
    ? (atDailyMax ? 1 : Math.ceil(a.daily_loss / amount)) : null
  return { amount, atDailyMax, dayStops, stops: amount > 0 ? Math.ceil(a.drawdown_left / amount) : null }
}

// On choisit un nombre de R de perte toléré ; la base garde la part équivalente du drawdown (10 R = 10 %, 20 R = 5 %).
export const pctFromR = (r: number) => 100 / r
export const rFromPct = (pct: number) => Math.round(10_000 / pct) / 100

const DAY = 86_400_000
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0)
/** Jours de calendrier écoulés : noté hier soir = 1, même à moins de 24 h. L'arrondi absorbe le changement d'heure. */
export const daysSince = (updatedAt: string, now = Date.now()) => Math.max(0, Math.round((midnight(now) - midnight(Date.parse(updatedAt))) / DAY))
/** Un drawdown noté un autre jour n'est plus fiable pour calculer un risque. */
export const isStale = (updatedAt: string, now = Date.now()) => daysSince(updatedAt, now) >= 1
/** « aujourd'hui à 09:12 », « hier à 16:00 », « le 23/12/2026 à 16:00 » */
export function notedAt(updatedAt: string, now = Date.now()): string {
  const d = new Date(updatedAt), days = daysSince(updatedAt, now)
  const day = days === 0 ? "aujourd'hui" : days === 1 ? 'hier' : 'le ' + d.toLocaleDateString('fr-FR')
  return `${day} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
}
