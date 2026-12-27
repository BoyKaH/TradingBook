import { useEffect, useState, type FormEvent } from 'react'
import { createAccount, deleteAccount, listAccounts, updateAccount } from '../lib/api'
import { explain } from '../lib/errors'
import { nf, parseAmount, parseDecimal } from '../lib/format'
import { daysSince, isStale, pctFromR, propRisk, rFromPct } from '../lib/prop'
import type { PropAccount, PropAccountInput } from '../lib/types'
import { useConfirm } from '../components/Confirm'
import { PageHead } from '../components/PageHead'

const LOSSES = ['5', '10', '15', '20']
const usd = (n: number) => nf(n) + ' $'
const text = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','))

// Une faute de frappe gonfle le risque, mais c'est possible en gain avec un drawdown fixe : on prévient sans bloquer.
const overMax = (max: number) => `Plus que le drawdown max (${usd(max)}) : normal seulement si tu es en gain avec un drawdown fixe. Sinon, vérifie le chiffre.`

export function ComptesPage() {
  const [accounts, setAccounts] = useState<PropAccount[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)   // id du compte, ou « new »

  const load = () => listAccounts().then(setAccounts).catch(e => setError(explain('charger les comptes', e)))
  useEffect(() => { load() }, [])

  /** Renvoie false si l'écriture échoue : ce qui est tapé reste alors à l'écran. */
  async function run(action: string, fn: () => Promise<unknown>): Promise<boolean> {
    setError(null)
    try { await fn(); return true } catch (e) { setError(explain(action, e)); return false }
  }
  const patch = (id: string, p: Partial<PropAccountInput>) => run('enregistrer ce compte', async () => {
    const saved = await updateAccount(id, p)
    setAccounts(list => list?.map(a => (a.id === id ? saved : a)) ?? null)
  })
  const add = (input: PropAccountInput) => run('créer ce compte', async () => {
    const made = await createAccount(input)
    setAccounts(list => [...(list ?? []), made])
  })
  const remove = (id: string) => run('supprimer ce compte', async () => {
    await deleteAccount(id)
    setAccounts(list => list?.filter(a => a.id !== id) ?? null)
  })

  return (
    <div className="page">
      <PageHead title="Risk Propfirm" note="Risque par trade = drawdown restant ÷ nombre de R de perte que tu tolères.">
        {accounts && editing !== 'new' && <button type="button" className="primary" onClick={() => setEditing('new')}>Ajouter un compte</button>}
      </PageHead>
      {error && <p className="error" role="alert">{error}{!accounts && <> <button type="button" className="link" onClick={() => { setError(null); load() }}>Réessayer</button></>}</p>}
      {editing === 'new' && <AccountForm onSave={add} onDone={() => setEditing(null)} />}
      {!accounts && !error && <p className="muted" role="status">Chargement des comptes…</p>}
      {accounts?.length === 0 && editing !== 'new' && <p className="muted">Aucun compte pour l'instant : ajoute le premier avec ses règles.</p>}
      <div className="accounts">
        {accounts?.map(a => editing === a.id
          ? <AccountForm key={a.id} account={a} onSave={p => patch(a.id, p)} onDone={() => setEditing(null)} />
          : <AccountCard key={a.id} account={a} onUpdate={p => patch(a.id, p)} onEdit={() => setEditing(a.id)} onDelete={() => remove(a.id)} />)}
      </div>
    </div>
  )
}

function AccountCard({ account: a, onUpdate, onEdit, onDelete }: {
  account: PropAccount; onUpdate: (p: Partial<PropAccountInput>) => Promise<boolean>; onEdit: () => void; onDelete: () => void
}) {
  const [left, setLeft] = useState(text(a.drawdown_left))
  const [losses, setLosses] = useState(text(rFromPct(a.risk_pct)))
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [confirm, dialog] = useConfirm()
  const value = parseAmount(left)
  const r = parseDecimal(losses)
  const leftOk = value >= 0 && value < Infinity
  const lossesOk = r >= 1 && r < Infinity
  const valid = leftOk && lossesOk
  const sameR = r === rFromPct(a.risk_pct)
  const riskPct = sameR ? a.risk_pct : pctFromR(r)
  const dirty = valid && (value !== a.drawdown_left || !sameR)
  // Le montant suit ce qui est tapé : jamais un ancien risque à côté d'un nouveau drawdown.
  const risk = valid ? propRisk({ ...a, drawdown_left: value, risk_pct: riskPct }) : null
  const stale = !dirty && isStale(a.drawdown_updated_at)
  const days = daysSince(a.drawdown_updated_at)

  // Enregistrer le même chiffre est utile : ça confirme qu'il est toujours à jour.
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setStatus('')
    if (await onUpdate({ drawdown_left: value, risk_pct: riskPct, drawdown_updated_at: new Date().toISOString() })) setStatus('Enregistré.')
    setBusy(false)
  }

  return (
    <section className="card account" aria-label={a.name}>
      <div>
        <h2 className="item-title">{a.name}</h2>
        <span className="muted small">Compte de {usd(a.size)}</span>
      </div>

      <div>
        <span className="muted">Risque par trade{dirty && ' · à enregistrer'}</span>
        <b className="account-risk">{risk ? usd(risk.amount) : '—'}</b>
        <span className="muted small">
          {!risk ? 'Corrige les champs ci-dessous pour voir le risque.'
            : value === 0 ? 'Plus de drawdown : ne prends pas de trade sur ce compte.'
            : risk.amount === 0 ? 'Le drawdown restant est trop faible pour risquer 1 $.'
              : <>{risk.capped ? 'Limité à ta perte journalière max' : `Tu tolères ${nf(r)} R de perte`}</>}
        </span>
      </div>

      <div className="account-left">
        <div className="account-gauge" aria-hidden="true"><span style={{ width: (leftOk ? Math.min(100, value / a.max_drawdown * 100) : 0) + '%' }} /></div>
        <span className="muted small">{leftOk ? usd(value) : '—'} sur {usd(a.max_drawdown)} de drawdown{a.daily_loss !== null && <> · perte journalière max {usd(a.daily_loss)}</>}</span>
      </div>

      {stale && <p className="warn">Drawdown noté il y a {days} jour{days > 1 ? 's' : ''} : vérifie-le avant de trader. S'il a baissé, ce risque est trop élevé.</p>}

      <form onSubmit={save}>
        <div className="two">
          <label>Drawdown restant ($)
            <input inputMode="decimal" autoComplete="off" value={left} aria-invalid={!leftOk || undefined} onChange={e => { setLeft(e.target.value); setStatus('') }} />
          </label>
          <label>Perte tolérée (R)
            <input inputMode="decimal" autoComplete="off" value={losses} aria-invalid={!lossesOk || undefined} onChange={e => { setLosses(e.target.value); setStatus('') }} />
          </label>
        </div>
        <button className={dirty ? 'primary' : undefined} disabled={!valid || busy}>Mettre à jour</button>
        <p className="small" role="status">{!leftOk ? 'Le drawdown restant doit être un nombre, 0 au minimum.'
          : !lossesOk ? 'La perte tolérée doit être de 1 R au minimum.' : status}</p>
        {leftOk && value > a.max_drawdown && <p className="warn">{overMax(a.max_drawdown)}</p>}
      </form>

      <div className="actions">
        <button type="button" onClick={onEdit}>Modifier</button>
        <button type="button" className="danger" onClick={() => confirm(`Supprimer « ${a.name} » ? Ses règles et son drawdown seront effacés.`, 'Supprimer', onDelete)}>Supprimer</button>
      </div>
      {dialog}
    </section>
  )
}

function AccountForm({ account, onSave, onDone }: { account?: PropAccount; onSave: (a: PropAccountInput) => Promise<boolean>; onDone: () => void }) {
  const [f, setF] = useState({
    name: account?.name ?? '', size: text(account?.size), max: text(account?.max_drawdown),
    left: text(account?.drawdown_left), daily: text(account?.daily_loss), losses: text(rFromPct(account?.risk_pct ?? 10)),
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF(p => ({ ...p, [k]: v }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const size = parseAmount(f.size), max = parseAmount(f.max), losses = parseDecimal(f.losses)
    const left = f.left.trim() ? parseAmount(f.left) : max   // compte neuf : tout le drawdown est disponible
    const daily = f.daily.trim() ? parseAmount(f.daily) : null
    const positive = (n: number) => n > 0 && n < Infinity
    const problem = !f.name.trim() ? 'Donne un nom au compte.'
      : !positive(size) ? 'Indique la taille du compte, ex. 50000.'
        : !positive(max) ? 'Indique le drawdown max, ex. 2000.'
          : !(left >= 0 && left < Infinity) ? 'Le drawdown restant doit être un nombre, 0 au minimum.'
            : daily !== null && !positive(daily) ? 'La perte journalière doit être un nombre positif, ou rester vide.'
              : !(losses >= 1 && losses < Infinity) ? 'La perte tolérée doit être de 1 R au minimum.' : null
    setError(problem)
    if (problem) return
    setBusy(true)
    // Changer une règle ne rajeunit pas un drawdown qui n'a pas été revu.
    const updatedAt = account && left === account.drawdown_left ? account.drawdown_updated_at : new Date().toISOString()
    const ok = await onSave({ name: f.name.trim(), size, max_drawdown: max, drawdown_left: left, daily_loss: daily,
      risk_pct: account && losses === rFromPct(account.risk_pct) ? account.risk_pct : pctFromR(losses), drawdown_updated_at: updatedAt })
    setBusy(false)
    if (ok) onDone()
  }

  const field = (label: string, k: keyof typeof f, placeholder: string) => (
    <label>{label}<input inputMode="decimal" autoComplete="off" value={f[k]} placeholder={placeholder} onChange={e => set(k, e.target.value)} /></label>
  )
  return (
    <form className="card account" onSubmit={submit} aria-label={account ? `Modifier ${account.name}` : 'Nouveau compte'}>
      <label>Nom du compte<input autoFocus autoComplete="off" value={f.name} placeholder="ex. 50K éval n°1" onChange={e => set('name', e.target.value)} /></label>
      <div className="two">
        {field('Taille ($)', 'size', 'ex. 50000')}
        {field('Drawdown max ($)', 'max', 'ex. 2000')}
      </div>
      <div className="two">
        {field('Drawdown restant ($)', 'left', 'vide = le max')}
        {field('Perte par jour max ($)', 'daily', 'facultatif')}
      </div>
      {parseAmount(f.left) > parseAmount(f.max) && <p className="warn">{overMax(parseAmount(f.max))}</p>}
      <div className="fld">
        {field('Perte tolérée avant de vider le drawdown (R)', 'losses', 'ex. 10')}
        <div className="chips">
          {LOSSES.map(r => <button key={r} type="button" className={'chip' + (f.losses === r ? ' on' : '')} aria-pressed={f.losses === r} onClick={() => set('losses', r)}>{r} R</button>)}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" disabled={busy}>{account ? 'Enregistrer' : 'Créer le compte'}</button>
        <button type="button" onClick={onDone}>Annuler</button>
      </div>
    </form>
  )
}
