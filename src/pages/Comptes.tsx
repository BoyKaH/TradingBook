import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createAccount, deleteAccount, listAccounts, updateAccount } from '../lib/api'
import { explain } from '../lib/errors'
import { nf, parseAmount, parseDecimal } from '../lib/format'
import { daysSince, isStale, notedAt, pctFromR, propRisk, rFromPct, type PropRisk } from '../lib/prop'
import type { PropAccount, PropAccountInput } from '../lib/types'
import { useConfirm } from '../components/Confirm'
import { PageHead } from '../components/PageHead'

const LOSSES = ['5', '10', '15', '20']
const usd = (n: number) => nf(n) + '\u00a0$'   // jamais « 200 » en fin de ligne et « $ » à la suivante
const text = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','))

// Une faute de frappe gonfle le risque, mais c'est possible en gain avec un drawdown fixe : on prévient sans bloquer.
const overMax = (max: number) => `Plus que le drawdown max (${usd(max)}) : normal seulement si tu es en gain avec un drawdown fixe. Sinon, vérifie le chiffre.`

const THIN = 5   // en dessous, une petite série perdante suffit à vider le compte
/** Ce que le montant ne dit pas : on prévient sans bloquer. */
function riskWarning(risk: PropRisk, left: number, daily: number | null): string | null {
  if (risk.stops === null) return null
  const thin = risk.stops === 1 ? 'Un seul stop vide ce compte.' : risk.stops < THIN ? `Peu de marge : ${risk.stops} stops de suite vident ce compte.` : null
  if (!risk.atDailyMax) return thin
  return `Un seul stop atteint ta perte journalière max (${usd(daily!)}), frais non compris. À partir de ${nf(Math.ceil(2 * left / daily!))} R tolérés, il en faut deux.${thin ? ' ' + thin : ''}`
}

// Ce qui est tapé sans être enregistré survit à un changement d'outil ou de formulaire, le temps de la visite.
type Draft = { left?: string; losses?: string }   // un champ absent suit le compte enregistré
type Fields = { name: string; size: string; max: string; left: string; daily: string; losses: string }
type OpenForm = { base: Fields; start: Fields; f: Fields }   // base : compte enregistré ; start : à l'ouverture
const NEW = 'new'
const cardDrafts = new Map<string, Draft>()
const openForms = new Map<string, OpenForm>()

function openForm(id: string, account?: PropAccount) {
  const base: Fields = {
    name: account?.name ?? '', size: text(account?.size), max: text(account?.max_drawdown),
    left: text(account?.drawdown_left), daily: text(account?.daily_loss), losses: text(rFromPct(account?.risk_pct ?? 10)),
  }
  const start = { ...base, ...cardDrafts.get(id) }
  openForms.set(id, { base, start, f: start })
}

export function ComptesPage() {
  const [accounts, setAccounts] = useState<PropAccount[] | null>(null)
  const [error, setError] = useState<string | null>(null)       // chargement seulement
  const [open, setOpen] = useState<string[]>(() => [...openForms.keys()])   // plusieurs formulaires peuvent rester ouverts
  const [opened, setOpened] = useState<string | null>(null)     // formulaire qu'on vient d'ouvrir : il prend le focus
  const [closed, setClosed] = useState<string | null>(null)     // carte dont on vient de fermer le formulaire : son bouton le reprend
  const addBtn = useRef<HTMLButtonElement>(null)
  const writes = useRef(0)

  const show = (id: string, account?: PropAccount) => { openForm(id, account); setOpen([...openForms.keys()]); setOpened(id); setClosed(null) }
  const hide = (id: string, focus = id) => { openForms.delete(id); setOpen([...openForms.keys()]); setOpened(null); setClosed(focus) }

  /** Une lecture partie avant un enregistrement ne doit pas remettre l'ancien chiffre. */
  async function load(quiet = false) {
    const before = writes.current
    try {
      const list = await listAccounts()
      if (writes.current === before) { setAccounts(list); setError(null) }
    } catch (e) { if (!quiet) setError(explain('charger les comptes', e)) }
  }
  useEffect(() => { load() }, [])
  // Au retour sur la page : relit les comptes (mis à jour depuis le téléphone, par exemple) et l'âge des drawdowns.
  // Hors ligne, on garde ce qui est affiché : la date du drawdown reste visible.
  const [, refresh] = useState(0)
  useEffect(() => {
    const back = () => { if (!document.hidden) { refresh(n => n + 1); load(true) } }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  /** Renvoie le message si l'écriture échoue : il s'affiche là où on a agi, et ce qui est tapé reste à l'écran. */
  async function run(action: string, fn: () => Promise<unknown>): Promise<string | null> {
    writes.current++
    try { await fn(); return null } catch (e) { return explain(action, e) } finally { writes.current++ }
  }
  const patch = (id: string, p: Partial<PropAccountInput>) => run('enregistrer ce compte', async () => {
    const saved = await updateAccount(id, p)
    setAccounts(list => list?.map(a => (a.id === id ? saved : a)) ?? null)
  })
  const add = (input: PropAccountInput) => run('créer ce compte', async () => {
    const made = await createAccount(input)
    setAccounts(list => [...(list ?? []), made])
    hide(NEW, made.id)
  })
  const remove = (id: string) => run('supprimer ce compte', async () => {
    await deleteAccount(id)
    setAccounts(list => list?.filter(a => a.id !== id) ?? null)
    cardDrafts.delete(id)
    hide(id, NEW)
    addBtn.current?.focus()
  })

  return (
    <div className="page">
      <PageHead title="Risk Propfirm" note="Risque par trade = drawdown restant ÷ nombre de R de perte que tu tolères.">
        {accounts && !open.includes(NEW) && <button ref={addBtn} type="button" className="primary" autoFocus={closed === NEW} onClick={() => show(NEW)}>Ajouter un compte</button>}
      </PageHead>
      {error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={() => { setError(null); load() }}>Réessayer</button></p>}
      {open.includes(NEW) && <AccountForm id={NEW} focus={opened === NEW} onCreate={add} onClose={() => hide(NEW)} />}
      {!accounts && !error && <p className="muted" role="status">Chargement des comptes…</p>}
      {accounts?.length === 0 && !open.includes(NEW) && <p className="muted">Aucun compte pour l'instant : ajoute le premier avec ses règles.</p>}
      <div className="accounts">
        {accounts?.map(a => open.includes(a.id)
          ? <AccountForm key={a.id} id={a.id} account={a} focus={opened === a.id} onSave={p => patch(a.id, p)} onDelete={() => remove(a.id)} onClose={() => hide(a.id)} />
          : <AccountCard key={a.id} account={a} focus={closed === a.id} onUpdate={p => patch(a.id, p)} onEdit={() => show(a.id, a)} />)}
      </div>
    </div>
  )
}

function AccountCard({ account: a, focus, onUpdate, onEdit }: {
  account: PropAccount; focus: boolean; onUpdate: (p: Partial<PropAccountInput>) => Promise<string | null>; onEdit: () => void
}) {
  const [draft, setDraft] = useState<Draft>(() => cardDrafts.get(a.id) ?? {})
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const statusId = useId()
  const savedR = rFromPct(a.risk_pct)
  const left = draft.left ?? text(a.drawdown_left)
  const losses = draft.losses ?? text(savedR)
  const value = draft.left === undefined ? a.drawdown_left : parseAmount(draft.left)
  const r = draft.losses === undefined ? savedR : parseDecimal(draft.losses)
  const leftOk = value >= 0 && value < Infinity
  const lossesOk = r >= 1 && r < Infinity
  const valid = leftOk && lossesOk
  const sameR = r === savedR
  const riskPct = sameR ? a.risk_pct : pctFromR(r)
  const sameLeft = value === a.drawdown_left
  const changed = !(sameLeft && sameR)
  const dirty = valid && changed
  // Le montant suit ce qui est tapé : jamais un ancien risque à côté d'un nouveau drawdown.
  const risk = valid ? propRisk({ ...a, drawdown_left: value, risk_pct: riskPct }) : null
  const warning = risk && riskWarning(risk, value, a.daily_loss)
  // L'alerte reste jusqu'à l'enregistrement du drawdown : changer les R ne la fait pas taire.
  const stale = isStale(a.drawdown_updated_at)
  const days = daysSince(a.drawdown_updated_at)

  // Enregistrer le même drawdown sans rien changer le confirme : il redevient à jour.
  // Changer seulement les R ne dit rien du drawdown : sa date ne bouge pas.
  const onlyR = sameLeft && !sameR
  const action = !valid || !sameLeft ? 'Mettre à jour' : onlyR ? `Enregistrer ${nf(r)} R` : `Confirmer ${usd(value)}`

  function keep(d: Draft) {
    setDraft(d)
    if (d.left === undefined && d.losses === undefined) cardDrafts.delete(a.id)
    else cardDrafts.set(a.id, d)
    setStatus('')
    setSaveError(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setStatus('')
    setSaveError(null)
    const failed = await onUpdate({ ...(!sameR && { risk_pct: riskPct }), ...(!onlyR && { drawdown_left: value, drawdown_updated_at: new Date().toISOString() }) })
    if (failed) setSaveError(failed)
    else { keep({}); setStatus('Enregistré.') }
    setBusy(false)
  }

  const input = (label: string, k: keyof Draft, shown: string, ok: boolean) => (
    <label>{label}
      <input inputMode="decimal" autoComplete="off" value={shown} readOnly={busy} aria-invalid={!ok || undefined} aria-describedby={ok ? undefined : statusId}
        onChange={e => keep({ ...draft, [k]: e.target.value })} />
    </label>
  )
  const problem = !leftOk ? 'Le drawdown restant doit être un nombre, 0 au minimum.' : !lossesOk ? 'La perte tolérée doit être de 1 R au minimum.' : null

  return (
    <section className="card account" aria-label={a.name}>
      <div className="account-head">
        <div>
          <h2 className="item-title">{a.name}</h2>
          <span className="muted small">Compte de {usd(a.size)}</span>
        </div>
        <button type="button" className="quiet" autoFocus={focus} aria-label={`Modifier ${a.name}`} onClick={onEdit}>Modifier</button>
      </div>

      <div>
        <span className="muted">Risque par trade{dirty && ' · à enregistrer'}</span>
        {risk?.amount === 0 ? <b className="account-risk stop">Ne trade pas</b> : <b className="account-risk">{risk ? usd(risk.amount) : '—'}</b>}
        <span className="muted small">
          {!risk ? 'Corrige les champs ci-dessous pour voir le risque.'
            : value === 0 ? 'Ce compte n\'a plus de drawdown.'
              : risk.stops === null ? 'Le drawdown restant est trop faible pour risquer 1 $.'
                : <>Compte vidé en {risk.stops} stop{risk.stops > 1 && 's'}{risk.dayStops !== null && <> · limite du jour en {risk.dayStops}</>}</>}
        </span>
      </div>

      <div className="account-left">
        <div className="account-gauge" aria-hidden="true"><span style={{ width: (leftOk ? Math.min(100, value / a.max_drawdown * 100) : 0) + '%' }} /></div>
        <span className="muted small">{leftOk ? usd(value) : '—'} sur {usd(a.max_drawdown)} de drawdown{a.daily_loss !== null && <> · {usd(a.daily_loss)} max par jour</>}</span>
        <span className="muted small">Drawdown noté {notedAt(a.drawdown_updated_at)}</span>
      </div>

      {stale && <p className="warn">Drawdown noté {days === 1 ? 'hier' : `il y a ${days} jours`} : vérifie-le avant de trader. S'il a baissé, ce risque est trop élevé.</p>}

      <form onSubmit={save}>
        <div className="two">
          {input('Drawdown restant ($)', 'left', left, leftOk)}
          {input('Perte tolérée (R)', 'losses', losses, lossesOk)}
        </div>
        <div className="account-save">
          <button className={dirty ? 'primary' : undefined} disabled={!valid || busy}>{action}</button>
          {changed && <button type="button" disabled={busy} onClick={() => keep({})}>Annuler</button>}
        </div>
        {saveError && <p className="error" role="alert">{saveError} <button className="link" disabled={!valid || busy}>Réessayer</button></p>}
        {(problem || status) && <p aria-hidden="true" className={problem ? 'error' : 'small'}>{problem ?? status}</p>}
        <p className="sr-only" role="status" id={statusId}>{problem ?? status}</p>
        {leftOk && value > a.max_drawdown && <p className="warn">{overMax(a.max_drawdown)}</p>}
        {warning && <p className="warn">{warning}</p>}
      </form>
    </section>
  )
}

type FormProps = { id: string; focus: boolean; onClose: () => void } & (
  | { account: PropAccount; onSave: (p: Partial<PropAccountInput>) => Promise<string | null>; onDelete: () => Promise<string | null>; onCreate?: undefined }
  | { account?: undefined; onCreate: (a: PropAccountInput) => Promise<string | null>; onSave?: undefined; onDelete?: undefined })

function AccountForm({ id, account, focus, onSave, onCreate, onDelete, onClose }: FormProps) {
  const [form, setForm] = useState<OpenForm>(() => openForms.get(id)!)
  const { base, start, f } = form
  const [errors, setErrors] = useState<Partial<Fields>>({})
  const [failed, setFailed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [confirm, dialog] = useConfirm()
  const ref = useRef<HTMLFormElement>(null)
  const uid = useId()

  function set(k: keyof Fields, v: string) {
    const next = { base, start, f: { ...f, [k]: v } }
    openForms.set(id, next)
    setForm(next)
    setErrors(p => ({ ...p, [k]: undefined }))
    setArmed(false)
  }

  // Un champ auquel on n'a pas touché suit le compte, même mis à jour ailleurs entre-temps.
  const touched = (k: keyof Fields) => !account || f[k] !== base[k]
  const max = touched('max') ? parseAmount(f.max) : account!.max_drawdown
  const size = parseAmount(f.size)
  const left = !touched('left') ? account!.drawdown_left : f.left.trim() ? parseAmount(f.left) : account ? NaN : max   // vide = le max pour un compte neuf seulement
  const daily = !touched('daily') ? account!.daily_loss : f.daily.trim() ? parseAmount(f.daily) : null
  const losses = parseDecimal(f.losses)
  const riskPct = touched('losses') ? pctFromR(losses) : account!.risk_pct
  const positive = (n: number) => n > 0 && n < Infinity
  const problems: Partial<Fields> = {
    ...(!f.name.trim() && { name: 'Donne un nom au compte.' }),
    ...(!positive(size) && { size: 'Indique la taille du compte, ex. 50000.' }),
    ...(!positive(max) && { max: 'Indique le drawdown max, ex. 2000.' }),
    ...(!(left >= 0 && left < Infinity) && (account || f.left.trim()) && { left: 'Il faut un nombre, 0 au minimum.' }),
    ...(daily !== null && !positive(daily) && { daily: 'Il faut un nombre positif, ou rien.' }),
    ...(!(losses >= 1 && losses < Infinity) && { losses: 'La perte tolérée doit être de 1 R au minimum.' }),
  }
  const blocked = Object.keys(problems).length > 0
  const warning = problems.max || problems.left || problems.daily || problems.losses ? null
    : riskWarning(propRisk({ drawdown_left: left, risk_pct: riskPct, daily_loss: daily }), left, daily)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setErrors(problems)
    setFailed(null)
    if (blocked) {
      ref.current?.querySelector<HTMLInputElement>(`[name=${(Object.keys(f) as (keyof Fields)[]).find(k => problems[k])}]`)?.focus()
      return
    }
    setBusy(true)
    const all: PropAccountInput = { name: f.name.trim(), size, max_drawdown: max, drawdown_left: left, daily_loss: daily, risk_pct: riskPct, drawdown_updated_at: new Date().toISOString() }
    const patch: Partial<PropAccountInput> = account ? {
      ...(touched('name') && { name: all.name }), ...(touched('size') && { size }), ...(touched('max') && { max_drawdown: max }),
      ...(touched('daily') && { daily_loss: daily }), ...(touched('losses') && { risk_pct: riskPct }),
      // Changer une règle ne rajeunit pas un drawdown qui n'a pas été revu.
      ...(left !== account.drawdown_left && { drawdown_left: left, drawdown_updated_at: all.drawdown_updated_at }),
    } : {}
    const message = onCreate ? await onCreate(all) : Object.keys(patch).length ? await onSave(patch) : null
    if (message) { setFailed(message); setBusy(false) }
    else if (account) { cardDrafts.delete(id); onClose() }
  }

  // Abandonner des changements demande une deuxième pression.
  function cancel() {
    if (!armed && (Object.keys(f) as (keyof Fields)[]).some(k => f[k] !== start[k])) setArmed(true)
    else onClose()
  }

  const field = (label: string, k: keyof Fields, placeholder: string) => (
    <div className="account-field">
      <label>{label}<input name={k} inputMode={k === 'name' ? undefined : 'decimal'} autoFocus={k === 'name' && focus} autoComplete="off" value={f[k]} placeholder={placeholder} readOnly={busy}
        aria-invalid={!!errors[k] || undefined} aria-describedby={errors[k] ? `${uid}-${k}` : undefined} onChange={e => set(k, e.target.value)} /></label>
      {errors[k] && <p className="error" id={`${uid}-${k}`}>{errors[k]}</p>}
    </div>
  )
  return (
    <form ref={ref} className="card account" onSubmit={submit} aria-label={account ? `Modifier ${account.name}` : 'Nouveau compte'}>
      {field('Nom du compte', 'name', 'ex. 50K éval n°1')}
      <div className="two">
        {field('Taille ($)', 'size', 'ex. 50000')}
        {field('Drawdown max ($)', 'max', 'ex. 2000')}
      </div>
      <div className="two">
        {field('Drawdown restant ($)', 'left', account ? 'ex. 1500' : 'vide = le max')}
        {field('Perte par jour max ($)', 'daily', 'facultatif')}
      </div>
      {left > max && <p className="warn">{overMax(max)}</p>}
      <div className="fld">
        {field('Perte tolérée avant de vider le drawdown (R)', 'losses', 'ex. 10')}
        <div className="chips">
          {LOSSES.map(r => <button key={r} type="button" className={'chip' + (f.losses === r ? ' on' : '')} aria-pressed={f.losses === r} onClick={() => set('losses', r)}>{r} R</button>)}
        </div>
      </div>
      {warning && <p className="warn">{warning}</p>}
      {failed && <p className="error" role="alert">{failed}</p>}
      <div className="actions">
        <button className="primary" disabled={busy}>{account ? 'Enregistrer' : 'Créer le compte'}</button>
        <button type="button" disabled={busy} onClick={cancel}>{armed ? 'Abandonner les changements' : 'Annuler'}</button>
        {onDelete && <button type="button" className="danger" disabled={busy} onClick={() => confirm(`Supprimer « ${account.name} » ? Ses règles et son drawdown seront effacés.`, 'Supprimer', async () => { setFailed(null); setFailed(await onDelete()) })}>Supprimer</button>}
      </div>
      {armed && <p className="warn" role="alert">Tes changements ne sont pas enregistrés. Appuie encore pour les abandonner.</p>}
      {dialog}
    </form>
  )
}
