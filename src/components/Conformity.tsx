import { nTrades, rf, tone } from '../lib/format'
import { computeStats, type RMode } from '../lib/stats'
import type { Trade } from '../lib/types'
import { Card } from '../pages/Dashboard'

const INFO = "Le verdict est posé avant de connaître le résultat. Un gain pris hors de tes conditions reste un mauvais trade : il installe une mauvaise habitude. Seuls les trades résolus et jugés sont comptés."

/** Grille conforme × résultat. */
export function Conformity({ trades, mode }: { trades: Trade[]; mode: RMode }) {
  const rows = [true, false].map(ok => ({ ok, s: computeStats(trades.filter(t => t.conforme === ok), mode) }))
  const judged = rows[0].s.counted + rows[1].s.counted
  const unjudged = computeStats(trades.filter(t => t.conforme == null), mode).counted

  return (
    <Card wide title="Conforme × résultat" info={INFO}>
      {judged === 0
        ? <p className="muted">Aucun trade résolu et jugé dans la sélection. Coche « Conforme » ou « Hors conditions » à la saisie, avant le résultat.</p>
        : <table className="conformity">
            <thead>
              <tr><td /><th scope="col">Gagnant</th><th scope="col">Perdant</th><th scope="col">BE</th><th scope="col">Net R</th></tr>
            </thead>
            <tbody>
              {rows.map(({ ok, s }) => (
                <tr key={String(ok)}>
                  <th scope="row">{ok ? 'Conforme' : 'Hors conditions'}</th>
                  <td>{s.wins}</td>
                  <td>{s.losses}</td>
                  <td>{s.be}</td>
                  <td className={s.counted ? tone(s.netR) : ''}>{s.counted ? rf(s.netR) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>}
      {rows[1].s.wins > 0 && <p className="warn">{rows[1].s.wins > 1 ? `${rows[1].s.wins} gains pris` : '1 gain pris'} hors conditions : à compter comme {rows[1].s.wins > 1 ? 'de mauvais trades' : 'un mauvais trade'}.</p>}
      {unjudged > 0 && <p className="muted small">{nTrades(unjudged)} résolu{unjudged > 1 ? 's' : ''} non jugé{unjudged > 1 ? 's' : ''}, hors de la grille.</p>}
    </Card>
  )
}
