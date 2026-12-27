// Taille de position en actions (PEA : achat au comptant, sans levier ni vente à découvert).
export interface PositionInput {
  capital: number
  riskPct: number
  entry: number
  stop: number
  fee?: number      // frais par ordre, en euros
  target?: number
}

export interface Position {
  shares: number
  budget: number      // perte acceptée : capital × risque
  amount: number      // montant de la ligne, hors frais
  weight: number      // part du capital investie, en %
  loss: number        // perte si le stop est touché, frais compris
  stopPct: number     // distance du stop, en %
  byRisk: number      // actions que le risque seul autoriserait
  limit: 'risk' | 'cash' | 'fees'   // ce qui borne le nombre d'actions ; fees : l'aller-retour mange déjà tout le risque
  gain: number | null // gain à l'objectif, frais déduits
  ratio: number | null
}

const floor = (n: number) => Math.max(0, Math.floor(n + 1e-9))

export function positionSize({ capital, riskPct, entry, stop, fee = 0, target }: PositionInput): Position | null {
  if (!(capital > 0 && riskPct > 0 && riskPct <= 100 && entry > 0 && stop >= 0 && stop < entry && fee >= 0)) return null
  const budget = capital * riskPct / 100
  const byRisk = floor((budget - 2 * fee) / (entry - stop))   // frais d'achat et de vente
  const byCash = floor((capital - fee) / entry)
  const shares = Math.min(byRisk, byCash)
  const amount = shares * entry
  const loss = shares ? shares * (entry - stop) + 2 * fee : 0
  const gain = shares && target !== undefined && target > entry ? shares * (target - entry) - 2 * fee : null
  return {
    shares, budget, amount, loss, gain, byRisk,
    weight: amount / capital * 100,
    stopPct: (entry - stop) / entry * 100,
    limit: byCash === 0 || byCash < byRisk ? 'cash' : 2 * fee >= budget ? 'fees' : 'risk',
    ratio: gain !== null && loss > 0 ? gain / loss : null,
  }
}
