import { useEffect, useState } from 'react'
import { PageHead } from '../components/PageHead'
import { parseAmount, parseDecimal as num } from '../lib/format'
import { positionSize } from '../lib/position'

// Calculateur autonome : rien n'est envoyé en base. Capital, risque et frais restent dans ce navigateur.
const KEY = 'pea.calc'
const RISKS = ['0,5', '1', '2']
const HIGH_RISK = 3   // en % du capital : au-dessus, on prévient sans bloquer

interface Saved { capital: string; risk: string; fee: string }

function readSaved(): Saved {
  try { return { capital: '', risk: '1', fee: '', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } }
  catch { return { capital: '', risk: '1', fee: '' } }
}

const eur = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const price = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 4 })
const dec = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })

type Key = 'capital' | 'risk' | 'entry' | 'stop' | 'target' | 'fee'
const NAMES: Record<Key, string> = { capital: 'le capital', risk: 'le risque', entry: "le prix d'entrée", stop: 'le stop', target: "l'objectif", fee: 'les frais' }
const listed = (keys: Key[]) => keys.map(k => NAMES[k]).join(', ').replace(/, ([^,]*)$/, ' et $1')

export function PeaPage() {
  const [saved, setSaved] = useState<Saved>(readSaved)
  const [entry, setEntry] = useState('')
  const [stop, setStop] = useState('')
  const [target, setTarget] = useState('')
  const [focused, setFocused] = useState<Key | null>(null)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* stockage indisponible */ }
  }, [saved])

  const keep = (k: keyof Saved, v: string) => setSaved(p => ({ ...p, [k]: v }))
  const n: Record<Key, number> = { capital: parseAmount(saved.capital), risk: num(saved.risk), entry: num(entry), stop: num(stop), target: num(target), fee: num(saved.fee) }
  const typed: Record<Key, string> = { ...saved, entry, stop, target }
  const filled = (k: Key) => !!typed[k].trim()
  const p = positionSize({ capital: n.capital, riskPct: n.risk, entry: n.entry, stop: n.stop, fee: filled('fee') ? n.fee : 0, target: filled('target') ? n.target : undefined })

  const above0 = (v: number) => v > 0 && v < Infinity, from0 = (v: number) => v >= 0 && v < Infinity
  const problems: Partial<Record<Key, string>> = {
    ...(filled('capital') && !above0(n.capital) && { capital: 'Il faut un montant au-dessus de 0, ex. 10000.' }),
    ...(filled('risk') && !(n.risk > 0 && n.risk <= 100) && { risk: 'Il faut un pourcentage entre 0 et 100, ex. 1.' }),
    ...(filled('entry') && !above0(n.entry) && { entry: 'Il faut un prix au-dessus de 0, ex. 50.' }),
    ...(filled('stop') && (!from0(n.stop) ? { stop: 'Il faut un prix, 0 au minimum.' } : above0(n.entry) && n.stop >= n.entry && { stop: "Le stop doit être sous le prix d'entrée." })),
    ...(filled('target') && (!above0(n.target) ? { target: 'Il faut un prix, ex. 65.' } : above0(n.entry) && n.target <= n.entry && { target: "L'objectif doit être au-dessus du prix d'entrée." })),
    ...(filled('fee') && !from0(n.fee) && { fee: 'Il faut un montant, 0 au minimum.' }),
  }
  const missing = (['capital', 'risk', 'entry', 'stop'] as const).filter(k => !filled(k))
  const wrong = (['capital', 'risk', 'entry', 'stop', 'fee'] as const).filter(k => problems[k])
  // Un tiret dit toujours pourquoi il est là.
  const why = p ? null : wrong.length ? `Vérifie ${listed([...wrong])}.` : `Renseigne ${listed([...missing])}.`
  const notice = !p ? null
    : p.limit === 'fees' ? `Les frais d'achat et de vente (${eur(2 * n.fee)}) prennent déjà tout le risque autorisé (${eur(p.budget)}).`
      : p.limit === 'cash' ? (p.shares === 0 ? 'Ton capital ne suffit pas pour acheter une action à ce prix.' : `Limité par ton capital : le risque autorisé permettrait ${p.byRisk.toLocaleString('fr-FR')} actions.`)
        : p.shares === 0 ? `Le risque autorisé (${eur(p.budget)}) ne couvre même pas une action avec ce stop.` : null

  // Le message attend qu'on quitte le champ : « 0 » est normal pendant qu'on tape « 0,85 ».
  // Le stop et l'objectif se comparent au prix d'entrée : ils attendent aussi qu'il soit fini de taper.
  const shown = (k: Key) => (focused === k || (focused === 'entry' && (k === 'stop' || k === 'target')) ? undefined : problems[k])
  const input = (label: string, k: Key, onChange: (v: string) => void, placeholder: string) => (
    <label>{label}
      <input inputMode="decimal" value={typed[k]} placeholder={placeholder} autoComplete="off" onChange={e => onChange(e.target.value)}
        aria-invalid={!!shown(k) || undefined} aria-describedby={shown(k) ? 'pea-' + k : undefined} onFocus={() => setFocused(k)} onBlur={() => setFocused(null)} />
    </label>
  )
  const problem = (k: Key) => shown(k) && <p className="error" id={'pea-' + k} role="alert">{shown(k)}</p>
  const field = (...args: Parameters<typeof input>) => <div className="pea-field">{input(...args)}{problem(args[1])}</div>

  return (
    <div className="page pea">
      <PageHead title="Taille de position PEA" note="Combien d'actions acheter pour ne perdre que ce que tu as décidé si le stop est touché." />

      {/* Au téléphone, le résultat est plus bas que les champs : il reste en haut de l'écran pendant la saisie. */}
      <div className="pea-bar" aria-hidden="true">
        {p ? <><b>{p.shares.toLocaleString('fr-FR')} action{p.shares > 1 ? 's' : ''}</b><span>{p.shares ? `perte au stop ${eur(p.loss)}` : 'risque autorisé ' + eur(p.budget)}</span></> : <span>{why}</span>}
      </div>

      <div className="pea-grid">
        <section className="card pea-form" aria-label="Ton achat">
          {field('Capital du PEA (€)', 'capital', v => keep('capital', v), 'ex. 10000')}
          <div className="fld">
            {input('Risque par position (%)', 'risk', v => keep('risk', v), 'ex. 1')}
            <div className="chips">
              {RISKS.map(r => <button key={r} type="button" className={'chip' + (saved.risk === r ? ' on' : '')} aria-pressed={saved.risk === r} onClick={() => keep('risk', r)}>{r} %</button>)}
            </div>
            {problem('risk')}
            <span>Perte acceptée : {above0(n.capital) && n.risk > 0 && n.risk <= 100 ? eur(n.capital * n.risk / 100) : '—'}</span>
          </div>
          <div className="two">
            {field("Prix d'entrée (€)", 'entry', setEntry, 'ex. 50')}
            {field('Stop (€)', 'stop', setStop, 'ex. 45')}
          </div>
          <div className="two">
            {field('Objectif (facultatif)', 'target', setTarget, 'ex. 65')}
            {field('Frais par ordre (€)', 'fee', v => keep('fee', v), '0')}
          </div>
          {n.risk > HIGH_RISK && !problems.risk && <p className="warn">{dec(n.risk)} % du capital sur une seule position : c'est beaucoup. Vérifie que c'est voulu.</p>}
        </section>

        <section className="card pea-out" aria-live="polite" aria-label="Résultat">
          <span className="muted">Actions à acheter, au maximum</span>
          <b className="pea-shares">{p ? p.shares.toLocaleString('fr-FR') : '—'}</b>
          {why && <p className="muted">{why}</p>}
          {notice && <p className="warn">{notice}</p>}
          <dl>
            <dt>Montant de la position</dt><dd>{p ? eur(p.amount) : '—'}{!!p?.shares && <span className="pea-how">{p.shares.toLocaleString('fr-FR')} × {price(n.entry)}</span>}</dd>
            <dt>Part du capital</dt><dd>{p ? dec(p.weight) + ' %' : '—'}</dd>
            <dt>Perte si le stop est touché</dt><dd className={p?.shares ? 'neg' : ''}>{p ? eur(p.loss) : '—'}{p && <span className="pea-how">sur {eur(p.budget)} acceptés</span>}</dd>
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
