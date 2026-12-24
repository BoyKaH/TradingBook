import { OBSERVED_REASONS } from '../lib/observed'
import type { Trade } from '../lib/types'
import { Card } from '../pages/Dashboard'

const INFO = "Ce que tu as observé sans le prendre. Résultats théoriques, jamais mélangés à tes stats. Des SL : ton filtre t'a évité une perte. Des TP : il t'a fait rater un gain."

export function Observed({ trades }: { trades: Trade[] }) {
  if (!trades.length) return null
  const count = (list: Trade[], o: Trade['observed_outcome'] | null) => list.filter(t => (t.observed_outcome ?? null) === o).length
  const rows = [...OBSERVED_REASONS, null]
    .map(r => ({ label: r ?? 'Sans raison notée', list: trades.filter(t => (t.observed_reason ?? null) === r) }))
    .filter(r => r.list.length)
  return (
    <Card wide title="Observés, pas pris" info={INFO}>
      <table className="conformity">
        <thead>
          <tr><th scope="col">Pourquoi</th><th scope="col">Observés</th><th scope="col">TP</th><th scope="col">SL</th><th scope="col">BE</th><th scope="col">Non noté</th></tr>
        </thead>
        <tbody>
          {[...rows, { label: 'Total', list: trades }].map(r => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.list.length}</td><td>{count(r.list, 'TP')}</td><td>{count(r.list, 'SL')}</td><td>{count(r.list, 'BE')}</td><td>{count(r.list, null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
