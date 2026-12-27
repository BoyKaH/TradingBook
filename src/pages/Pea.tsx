import { useEffect, useState } from 'react'
import { PageHead } from '../components/PageHead'
import { positionSize } from '../lib/position'

// Calculateur autonome : rien n'est envoyé en base. Capital, risque et frais restent dans ce navigateur.
const KEY = 'pea.calc'
const RISKS = ['0,5', '1', '2']

interface Saved { capital: string; risk: string; fee: string }

function readSaved(): Saved {
  try { return { capital: '', risk: '1', fee: '', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } }
  catch { return { capital: '', risk: '1', fee: '' } }
}

const num = (s: string) => (s.trim() ? Number(s.replace(/\s/g, '').replace(',', '.')) : NaN)
const eur = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const dec = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

export function PeaPage() {
  const [saved, setSaved] = useState<Saved>(readSaved)
  const [entry, setEntry] = useState('')
  const [stop, setStop] = useState('')
  const [target, setTarget] = useState('')

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* stockage indisponible */ }
  }, [saved])

  const keep = (k: keyof Saved, v: string) => setSaved(p => ({ ...p, [k]: v }))
  const p = positionSize({
    capital: num(saved.capital), riskPct: num(saved.risk), entry: num(entry), stop: num(stop),
    fee: saved.fee.trim() ? num(saved.fee) : 0, target: target.trim() ? num(target) : undefined,
  })
  const stopTooHigh = num(entry) > 0 && num(stop) >= num(entry)

  const targetTooLow = num(entry) > 0 && num(target) <= num(entry)

  const field = (label: string, value: string, onChange: (v: string) => void, placeholder: string) => (
    <label>{label}
      <input inputMode="decimal" value={value} placeholder={placeholder} autoComplete="off" onChange={e => onChange(e.target.value)} />
    </label>
  )

  return (
    <div className="page pea">
      <PageHead title="Taille de position PEA" note="Combien d'actions acheter pour ne perdre que ce que tu as décidé si le stop est touché." />

      <div className="pea-grid">
        <section className="card pea-form" aria-label="Ton achat">
          {field('Capital du PEA (€)', saved.capital, v => keep('capital', v), 'ex. 10000')}
          <div className="fld">
            {field('Risque par position (%)', saved.risk, v => keep('risk', v), 'ex. 1')}
            <div className="chips">
              {RISKS.map(r => <button key={r} type="button" className={'chip' + (saved.risk === r ? ' on' : '')} aria-pressed={saved.risk === r} onClick={() => keep('risk', r)}>{r} %</button>)}
            </div>
          </div>
          <div className="two">
            {field("Prix d'entrée (€)", entry, setEntry, 'ex. 50')}
            {field('Stop (€)', stop, setStop, 'ex. 45')}
          </div>
          <div className="two">
            {field('Objectif (facultatif)', target, setTarget, 'ex. 65')}
            {field('Frais par ordre (€)', saved.fee, v => keep('fee', v), '0')}
          </div>
          {stopTooHigh && <p className="error" role="alert">Le stop doit être sous le prix d'entrée.</p>}
          {targetTooLow && <p className="error" role="alert">L'objectif doit être au-dessus du prix d'entrée.</p>}
        </section>

        <section className="card pea-out" aria-live="polite" aria-label="Résultat">
          <span className="muted">Actions à acheter, au maximum</span>
          <b className="pea-shares">{p ? p.shares.toLocaleString('fr-FR') : '—'}</b>
          {p && p.shares === 0 && !p.capped && <p className="warn">Le risque autorisé ({eur(p.budget)}) ne couvre même pas une action avec ce stop.</p>}
          {p?.capped && p.shares === 0 && <p className="warn">Ton capital ne suffit pas pour acheter une action à ce prix.</p>}
          {p?.capped && p.shares > 0 && <p className="warn">Limité par ton capital : ton stop est si proche que le risque autorisé permettrait d'acheter plus.</p>}
          <dl>
            <dt>Montant de la position</dt><dd>{p ? eur(p.amount) : '—'}</dd>
            <dt>Part du capital</dt><dd>{p ? dec(p.weight) + ' %' : '—'}</dd>
            <dt>Perte si le stop est touché</dt><dd className={p?.shares ? 'neg' : ''}>{p ? eur(p.loss) : '—'}</dd>
            <dt>Distance du stop</dt><dd>{p ? dec(p.stopPct) + ' %' : '—'}</dd>
            {p?.gain != null && <><dt>Gain à l'objectif</dt><dd className={p.gain > 0 ? 'pos' : 'neg'}>{eur(p.gain)}</dd></>}
            {p?.ratio != null && <><dt>Ratio gain / risque</dt><dd>{dec(p.ratio)} R</dd></>}
          </dl>
        </section>
      </div>
      <p className="muted small">Calcul indicatif : en cas d'écart d'ouverture, le stop peut être exécuté plus bas et la perte dépasser ce montant.</p>
    </div>
  )
}
