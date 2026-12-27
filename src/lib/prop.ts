import type { PropAccount } from './types'

export interface PropRisk {
  amount: number      // risque conseillé par trade, arrondi au dollar inférieur
  capped: boolean     // ramené à la perte journalière max
  losses: number      // pertes d'affilée à ce montant avant de vider le drawdown
}

/** Le vrai capital d'un compte propfirm est son drawdown restant, pas sa taille affichée. */
export function propRisk(a: Pick<PropAccount, 'drawdown_left' | 'risk_pct' | 'daily_loss'>): PropRisk {
  const raw = a.drawdown_left * a.risk_pct / 100
  const capped = a.daily_loss !== null && raw > a.daily_loss
  // Marge d'arrondi : un calcul qui vaut 200 peut sortir à 199,9999…
  const amount = Math.floor((capped ? a.daily_loss! : raw) + 1e-9)
  return { amount, capped, losses: amount > 0 ? Math.floor(a.drawdown_left / amount) : 0 }
}

// On choisit un nombre de R de perte toléré ; la base garde la part équivalente du drawdown (10 R = 10 %, 20 R = 5 %).
export const pctFromR = (r: number) => 100 / r
export const rFromPct = (pct: number) => Math.round(10_000 / pct) / 100

const DAY = 86_400_000
/** Un drawdown noté depuis plus d'un jour n'est plus fiable pour calculer un risque. */
export const isStale = (updatedAt: string, now = Date.now()) => now - Date.parse(updatedAt) > DAY
export const daysSince = (updatedAt: string, now = Date.now()) => Math.max(1, Math.floor((now - Date.parse(updatedAt)) / DAY))
