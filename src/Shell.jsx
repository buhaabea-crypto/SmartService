import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { actions, sendTelegramSummary } from './api'
import { Ctx } from './context'
import { LVL, NAV } from './constants'
import { displayName, roleLabel } from './utils'
import { useSnapshot } from './useSnapshot'
import { Brand, Ic } from './ui'
import { Analytics, Dashboard, Employees, Monitor, Notifs, Settings, TableDetail } from './pages'
import { CameraPreview } from './CameraPreview'

const PAGES = { Dashboard, 'Table Monitoring': Monitor, 'Camera Preview': CameraPreview, Notifications: Notifs, Analytics, Employees, Settings }

export function Shell({ session, profile, setProfile, notify }) {
  const userId = session.user.id
  const { data, error, live, reload } = useSnapshot(userId)
  const [page, setPage] = useState('Dashboard')
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [sel, setSel] = useState(null)
  const [filt, setFilt] = useState('ALL')
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [name, setNameState] = useState(() => localStorage.getItem('smartservice.restaurant') || 'Main Restaurant')

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  if (!data) {
    return <main className="authwrap"><div className="authcard"><div className="authbrand"><Brand /></div><div className="card">
      <h1>{error ? 'Could not load data' : 'Loading…'}</h1>
      {error ? <><p className="mu" style={{ marginTop: 8 }}>{error}</p><div className="acts"><button type="button" className="btn pri" onClick={reload}>Try again</button></div></> : <p className="mu" style={{ marginTop: 8 }}>Please wait.</p>}
    </div></div></main>
  }

  const role = roleLabel(profile.role)
  const level = LVL[role]
  const me = displayName(profile)
  const pg = NAV.find((n) => n[0] === page && level >= n[2]) ? page : 'Dashboard'
  const Page = PAGES[pg]
  const unread = data.events.filter((e) => !e.read).length
  const initials = me.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const date = new Date(now)
  const dateStr = `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · ${date.toTimeString().slice(0, 5)}`

  const act = async (type, p = {}) => {
    const table = p.id != null ? data.tables.find((x) => x.id === p.id) : null
    if ((type === 'vacant' || type === 'fix') && level < 1) { notify('Your role cannot do this. Ask a manager.', true); return false }
    const valid = {
      vacant: table?.status === 'OCCUPIED',
      start: table?.status === 'VACATED',
      done: table?.status === 'CLEANING',
      fix: table && table.status !== p.status,
    }
    if (type in valid && !valid[type]) {
      notify(type === 'fix' ? 'The table is already in that status.' : 'That action is not valid for the current table status.', true)
      return false
    }
    setBusy(true)
    try {
      const { error: rpcError } = await actions[type](p)
      if (rpcError) { notify(rpcError.message, true); return false }
      await reload()
      if (type === 'addTable') notify('Table added')
      else if (type !== 'read' && type !== 'readall') notify('Event logged')
      return true
    } finally {
      setBusy(false)
    }
  }

  const sim = () => {
    const occupied = data.tables.filter((t) => t.status === 'OCCUPIED')
    if (!occupied.length) { notify('No occupied tables left to simulate.'); return }
    act('vacant', { id: occupied[Math.floor(Math.random() * occupied.length)].id })
  }

  const sendSummary = async () => {
    setBusy(true)
    const result = await sendTelegramSummary()
    setBusy(false)
    if (result.error) { notify(`Could not send the summary: ${result.error}`, true); return }
    notify(result.warning ? `Summary sent, but the event was not logged: ${result.warning}` : 'Summary sent to the managers chat', Boolean(result.warning))
    await reload()
  }

  const saveName = async (value) => {
    const next = value.trim()
    if (!next) { notify('Enter a display name.', true); return }
    setBusy(true)
    const { error: updateError } = await supabase.from('profiles').update({ full_name: next }).eq('id', userId)
    setBusy(false)
    if (updateError) { notify(`Could not save the name: ${updateError.message}`, true); return }
    setProfile((p) => ({ ...p, full_name: next }))
    notify('Name saved')
    await reload()
  }

  const setName = (value) => {
    setNameState(value)
    localStorage.setItem('smartservice.restaurant', value)
  }

  const go = (target, filter) => {
    setPage(target)
    if (target === 'Table Monitoring') setFilt(filter || 'ALL')
    setOpen(false)
    setSel(null)
  }

  const signOut = async () => {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) notify(`Could not sign out: ${signOutError.message}`, true)
  }

  const value = {
    st: data, people: data.people, userId, profile, role, level, me, now, live, busy,
    sel, setSel, go, filt, setFilt, name, setName, act, sim, sendSummary, saveName,
  }

  return <Ctx.Provider value={value}><div className="app">
    <aside className={`side${open ? ' open' : ''}`}>
      <Brand />
      {NAV.filter((n) => level >= n[2]).map(([k, icon]) => <button type="button" key={k} className={`nav${pg === k ? ' on' : ''}`} onClick={() => go(k)}><Ic n={icon} />{k}{k === 'Notifications' && unread > 0 && <span className="badge">{unread}</span>}</button>)}
      <div style={{ flex: 1 }} />
      <div className="prof"><span className="av">{initials}</span><div style={{ minWidth: 0 }}><b>{me}</b><div className="mu">{role}</div></div></div>
    </aside>
    {open && <div className="sov" onClick={() => setOpen(false)} />}
    <main className="main">
      <header className="top">
        <button type="button" className="ib burger" onClick={() => setOpen(true)} aria-label="Open menu"><Ic n="menu" /></button>
        <div className="rest"><Ic n="fork" s={18} />{name}</div>
        <div style={{ flex: 1 }} />
        <span className="mu hide-s" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Ic n="cal" s={15} />{dateStr}</span>
        <button type="button" className="ib" onClick={() => go('Notifications')} aria-label="Notifications"><Ic n="bell" s={21} />{unread > 0 && <span className="dot">{unread}</span>}</button>
        <div style={{ position: 'relative' }}>
          <button type="button" className="av" onClick={() => setMenu(!menu)} aria-label="Profile menu">{initials}</button>
          {menu && <div className="menu"><div className="mu"><b style={{ color: 'var(--tx)' }}>{me}</b><br />{profile.email}<br />{role}</div><button type="button" className="mi" onClick={signOut}><Ic n="out" s={15} /> Sign out</button></div>}
        </div>
      </header>
      <Page />
    </main>
  </div>
  {sel != null && <TableDetail key={sel} />}
  </Ctx.Provider>
}
