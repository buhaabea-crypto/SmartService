import { useContext, useMemo, useState } from 'react'
import { Ctx } from './context'
import { CAT, CATS, EV, KEYS, LVL, RANGES, ST, TITLE } from './constants'
import { cut, dur, hm, roleLabel, stats, when } from './utils'
import { Bar, Donut, Drawer, Feed, Ic, Legend, Line, Pill, RangeSel, Seg, TCard, TableList } from './ui'
import { inviteStaff } from './api'

const statusParts = (tables) => KEYS.map((k) => ({ k, v: tables.filter((t) => t.status === k).length }))

export function Dashboard() {
  const c = useContext(Ctx)
  const tb = c.st.tables
  const [view, setView] = useState('grid')
  const [r, setR] = useState('7')
  const mg = c.level >= 1
  const sx = useMemo(() => stats(c.st.tasks, r), [c.st.tasks, r])
  const parts = statusParts(tb)
  return <div className="page">
    <div className="ph"><div><h1>Dashboard</h1><span className="mu">Real-time restaurant operations overview</span></div><span className="live"><i />{c.live ? 'Live' : 'Connecting…'}</span></div>
    <div className="g5">
      <div className="card sc"><span className="sic"><Ic n="grid" s={26} /></span><div><span className="mu">Total Tables</span><div className="big">{tb.length}</div></div></div>
      {parts.map(({ k, v }) => {
        const p = Math.round(v / (tb.length || 1) * 100)
        return <button type="button" key={k} className="card sc" style={{ '--c': ST[k][2] }} onClick={() => c.go('Table Monitoring', k)}>
          <span className="sic"><Ic n={ST[k][1]} s={26} /></span>
          <div style={{ flex: 1 }}><span className="mu">{ST[k][0]}</span><div className="big">{v}<small>{p}%</small></div><div className="prog"><i style={{ width: `${p}%` }} /></div></div>
        </button>
      })}
    </div>
    <div className="row2">
      <div className="card"><div className="ch"><h3>Table Overview</h3><Seg v={view} set={setView} /></div>
        {!tb.length ? <div className="empty">No tables yet. The owner can add tables in Settings.</div> : view === 'grid' ? <div className="tg">{tb.slice(0, 12).map((t) => <TCard key={t.id} t={t} />)}</div> : <TableList rows={tb.slice(0, 12)} />}
        <button type="button" className="lnk" onClick={() => c.go('Table Monitoring')}>View all {tb.length} tables →</button></div>
      <div className="card"><div className="ch"><h3>Recent Activity</h3><button type="button" className="lnk" onClick={() => c.go('Notifications')}>View All →</button></div>
        {c.st.events.length ? c.st.events.slice(0, 5).map((e) => <Feed key={e.id} e={e} />) : <div className="empty">No events yet.</div>}</div>
    </div>
    <div className="row3">
      <div className="card"><div className="ch"><h3>Performance Overview</h3><RangeSel v={r} set={setR} ranges={RANGES} /></div>
        <div className="mets"><div><span className="mu">Avg. cleaning time</span><b>{sx.avg.toFixed(1)} min</b></div><div><span className="mu">Completed tasks</span><b>{sx.n}</b></div><div><span className="mu">Delayed tasks (&gt;4 min)</span><b>{sx.late}</b></div></div><Line pts={sx.pts} /></div>
      <div className="card"><h3>Table Status Distribution</h3><div className="dist"><Donut parts={parts} /><Legend parts={parts} /></div></div>
      <div className="card"><h3>Quick Actions</h3><div className="qa">{mg ? <>
        <button type="button" className="btn pri" onClick={c.sim} disabled={c.busy}><Ic n="play" s={15} />Simulate Vacant Table</button>
        <button type="button" className="btn" onClick={c.sendSummary} disabled={c.busy}><Ic n="send" s={15} />Send Telegram Summary</button>
        <button type="button" className="btn" onClick={() => c.go('Analytics')}><Ic n="chart" s={15} />View Analytics</button>
        <button type="button" className="btn" onClick={() => c.go('Employees')}><Ic n="users" s={15} />Manage Employees</button></> : <>
        <button type="button" className="btn" onClick={() => c.go('Table Monitoring', 'VACATED')}>Open vacated tables</button>
        <span className="mu">Simulation and management tools are available to managers.</span></>}</div></div>
    </div>
  </div>
}

export function Monitor() {
  const c = useContext(Ctx)
  const tb = c.st.tables
  const [view, setView] = useState('grid')
  const [q, setQ] = useState('')
  const rows = tb.filter((t) => (c.filt === 'ALL' || t.status === c.filt) && t.name.toLowerCase().includes(q.trim().toLowerCase()))
  return <div className="page">
    <div className="ph"><div><h1>Table Monitoring</h1><span className="mu">Select a table to see details, act on it or review its history</span></div>
      {c.level >= 1 && <button type="button" className="btn pri" onClick={c.sim} disabled={c.busy}><Ic n="play" s={15} />Simulate Vacant Table</button>}</div>
    <div className="bar2"><div className="chips">{['ALL', ...KEYS].map((k) => <button type="button" key={k} className={`chip${c.filt === k ? ' on' : ''}`} onClick={() => c.setFilt(k)}>{k === 'ALL' ? 'All' : ST[k][0]} <b>{k === 'ALL' ? tb.length : tb.filter((t) => t.status === k).length}</b></button>)}</div>
      <input className="in" placeholder="Search table" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search table" /><Seg v={view} set={setView} /></div>
    {!rows.length ? <div className="empty">No tables match these filters. Clear the search or choose “All”.</div> : view === 'grid' ? <div className="tg" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))' }}>{rows.map((t) => <TCard key={t.id} t={t} full />)}</div> : <div className="card"><TableList rows={rows} /></div>}
  </div>
}

export function TableDetail() {
  const c = useContext(Ctx)
  const t = c.st.tables.find((x) => x.id === c.sel)
  const [ns, setNs] = useState(() => KEYS.find((k) => k !== t?.status) || 'READY')
  const [note, setNote] = useState('')
  const [assignee, setAssignee] = useState(c.userId)
  if (!t) return null
  const mg = c.level >= 1
  const hist = c.st.events.filter((e) => e.table === t.id)
  return <Drawer title={t.name} onClose={() => c.setSel(null)}>
    <div className="kv"><span>Status</span><Pill s={t.status} /></div>
    <div className="kv"><span>Seats</span><b>{t.seats}</b></div>
    <div className="kv"><span>Time in status</span><b>{dur(c.now - t.since)}</b></div>
    <div className="kv"><span>Employee</span><b>{t.emp || '—'}</b></div>
    <div className="kv"><span>Last update</span><b>{hm(t.since)}</b></div>
    {t.status === 'VACATED' && mg && <div className="fr" style={{ marginTop: 14 }}><label className="mu" htmlFor="assignee">Assign cleaning to</label>
      <select id="assignee" className="in" value={assignee} onChange={(e) => setAssignee(e.target.value)}>{c.people.map((p) => <option key={p.id} value={p.id}>{p.name} · {roleLabel(p.role)}</option>)}</select></div>}
    <div className="acts">
      {t.status === 'OCCUPIED' && mg && <button type="button" className="btn" disabled={c.busy} onClick={() => c.act('vacant', { id: t.id })}>Simulate: guests left</button>}
      {t.status === 'VACATED' && <button type="button" className="btn pri" disabled={c.busy} onClick={() => c.act('start', { id: t.id, employeeId: mg ? assignee : undefined })}>Start Cleaning</button>}
      {t.status === 'CLEANING' && <button type="button" className="btn pri" disabled={c.busy} onClick={() => c.act('done', { id: t.id })}>Complete Cleaning</button>}
      <button type="button" className="btn" disabled={c.busy} onClick={() => c.act('warn', { id: t.id })}>Report Problem</button>
    </div>
    {mg && <><h4>Manual status correction</h4><div className="fr">
      <select className="in" value={ns} onChange={(e) => setNs(e.target.value)} aria-label="New status">{KEYS.map((k) => <option key={k} value={k}>{ST[k][0]}</option>)}</select>
      <input className="in" placeholder="Reason (saved in history)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="button" className="btn" disabled={c.busy} onClick={() => { c.act('fix', { id: t.id, status: ns, note: note.trim() }); setNote('') }}>Apply correction</button></div></>}
    <h4>Event history</h4>
    {hist.length ? hist.map((e) => <div className="hist" key={e.id}><b>{e.text}</b><div className="mu">{when(e.t, c.now)} · {e.emp || e.by || 'System'}</div></div>) : <div className="empty">No events recorded for this table yet.</div>}
  </Drawer>
}

export function Notifs() {
  const c = useContext(Ctx)
  const [cat, setCat] = useState('All')
  const [dr, setDr] = useState('all')
  const list = c.st.events.filter((e) => (cat === 'All' || CAT[e.type] === cat) && (dr === 'all' || e.t >= cut(dr)))
  const unread = c.st.events.filter((e) => !e.read).length
  return <div className="page">
    <div className="ph"><div><h1>Notifications</h1><span className="mu">{unread} unread · Shared with all approved staff in real time</span></div>
      <button type="button" className="btn" disabled={!unread || c.busy} onClick={() => c.act('readall')}>Mark all as read</button></div>
    <div className="bar2">
      <select className="in" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option>All</option>{CATS.map((k) => <option key={k}>{k}</option>)}</select>
      <select className="in" value={dr} onChange={(e) => setDr(e.target.value)} aria-label="Date"><option value="all">All dates</option>{RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
    <div className="card">{!list.length ? <div className="empty">No notifications for this filter.</div> : list.map((e) => {
      const t = c.st.tables.find((x) => x.id === e.table)
      const [icon, color] = EV[e.type] || EV.info
      const needsCleaning = e.type === 'vacant' && t?.status === 'VACATED'
      const cleaningNow = e.type === 'start' && t?.status === 'CLEANING' && t.emp === e.emp
      return <div key={e.id} className={`nt${e.read ? '' : ' un'}`}>
        <span className="fic" style={{ '--c': color }}><Ic n={icon} s={16} /></span>
        <div><b>{TITLE[e.type] || TITLE.info}</b> {t && <span className="pill" style={{ '--c': '#91A0B5' }}>{t.name}</span>}<div>{e.text}</div><div className="mu">{when(e.t, c.now)}{e.emp ? ` · ${e.emp}` : ''}</div>
          {(needsCleaning || cleaningNow) && <div className="acts" style={{ marginTop: 8 }}>
            {needsCleaning && <button type="button" className="btn sm pri" disabled={c.busy} onClick={() => c.act('start', { id: t.id })}>Start Cleaning</button>}
            {cleaningNow && <button type="button" className="btn sm pri" disabled={c.busy} onClick={() => c.act('done', { id: t.id })}>Complete Cleaning</button>}
            <button type="button" className="btn sm" disabled={c.busy} onClick={() => c.act('warn', { id: t.id })}>Report Problem</button></div>}</div>
        {!e.read && <button type="button" className="btn sm" disabled={c.busy} onClick={() => c.act('read', { eid: e.id })}>Mark as read</button>}
      </div>
    })}</div>
  </div>
}

export function Analytics() {
  const c = useContext(Ctx)
  const [r, setR] = useState('7')
  const sx = useMemo(() => stats(c.st.tasks, r), [c.st.tasks, r])
  const tb = c.st.tables
  const parts = statusParts(tb)
  const mx = Math.max(...sx.emp.map((e) => e.v), 1)
  return <div className="page">
    <div className="ph"><div><h1>Analytics</h1><span className="mu">Calculated from {c.st.tasks.length} completed cleaning tasks of the last 30 days</span></div><RangeSel v={r} set={setR} ranges={RANGES} /></div>
    <div className="g5">{[['Avg. cleaning time', `${sx.avg.toFixed(1)} min`], ['Total cleaning tasks', sx.n], ['Delayed (>4 min)', sx.late], ['Table utilization', `${Math.round(parts[0].v / (tb.length || 1) * 100)}%`]].map(([l, v]) => <div className="card" key={l}><span className="mu">{l}</span><div className="big">{v}</div></div>)}</div>
    <div className="g2"><div className="card"><h3>Cleaning time by shift</h3><Bar data={sx.shift} /></div><div className="card"><h3>Cleaning performance over time</h3><div style={{ marginTop: 14 }}><Line pts={sx.pts} /></div></div></div>
    <div className="g2"><div className="card"><h3>Table status distribution</h3><div className="dist"><Donut parts={parts} /><Legend parts={parts} /></div></div>
      <div className="card"><h3>Tasks completed by employee</h3>{sx.emp.length ? sx.emp.map((e) => <div className="hb" key={e.l}><span>{e.l}</span><div><i style={{ width: `${e.v / mx * 100}%` }} /></div><b>{e.v}</b></div>) : <div className="empty">No completed tasks in this period.</div>}</div></div>
  </div>
}

export function Employees() {
  const c = useContext(Ctx)
  const [q, setQ] = useState('')
  const [rl, setRl] = useState('All')
  const [sel, setSel] = useState(null)
  const [email, setEmail] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [inviteSuccess, setInviteSuccess] = useState('')
  async function invite(event) {
    event.preventDefault()
    setInviting(true)
    setInviteError('')
    setInviteSuccess('')
    try {
      const result = await inviteStaff(email.trim())
      if (result.error) setInviteError(result.error)
      else { setInviteSuccess(`Invitation requested for ${email.trim()}. Check their inbox.`); setEmail('') }
    } catch (error) {
      setInviteError(`Could not send the invitation: ${error.message}`)
    } finally {
      setInviting(false)
    }
  }
  const rows = c.people
    .map((p) => ({
      ...p,
      roleName: roleLabel(p.role),
      cur: c.st.tables.filter((t) => t.status === 'CLEANING' && t.empId === p.id),
      done: c.st.tasks.filter((t) => t.empId === p.id && t.end >= cut(30)).length,
    }))
    .filter((p) => (rl === 'All' || p.roleName === rl) && `${p.name} ${p.email}`.toLowerCase().includes(q.toLowerCase()))
  const s = sel && rows.find((p) => p.id === sel)
  const log = s ? c.st.events.filter((e) => e.emp === s.name).slice(0, 8) : []
  return <div className="page">
    <div className="ph"><div><h1>Employees</h1><span className="mu">Approved staff. Roles are assigned by the administrator in Supabase.</span></div></div>
    {c.level >= 2 && <div className="card" style={{ marginBottom: 16 }}>
      <h3>Invite an employee</h3>
      <p className="mu" style={{ marginTop: 6 }}>They will receive a link to confirm their email and set a password. New employees have the Employee role.</p>
      <form className="fr" style={{ marginTop: 12 }} onSubmit={invite}>
        <label className="mu">Email<input className="in" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
        <button className="btn pri" disabled={inviting}>{inviting ? 'Sending…' : 'Send invitation'}</button>
      </form>
      {inviteError && <p role="alert">{inviteError}</p>}
      {inviteSuccess && <p role="status">{inviteSuccess}</p>}
    </div>}
    <div className="bar2"><input className="in" placeholder="Search employees" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search employees" />
      <select className="in" value={rl} onChange={(e) => setRl(e.target.value)} aria-label="Role"><option>All</option>{Object.keys(LVL).map((k) => <option key={k}>{k}</option>)}</select></div>
    <div className="card">{!rows.length ? <div className="empty">No employees match your search.</div> : <div style={{ overflowX: 'auto' }}><table className="lt"><thead><tr><th>Name</th><th>Role</th><th>Active tasks</th><th>Completed (30d)</th><th>Current task</th><th>Last active</th></tr></thead><tbody>
      {rows.map((p) => <tr key={p.id} onClick={() => setSel(p.id)}><td><b>{p.name}</b><div className="mu">{p.email}</div></td><td>{p.roleName}</td><td>{p.cur.length}</td><td>{p.done}</td><td>{p.cur.length ? `Cleaning ${p.cur.map((t) => t.name).join(', ')}` : 'Idle'}</td><td>{p.lastActive ? when(new Date(p.lastActive).getTime(), c.now) : '—'}</td></tr>)}
    </tbody></table></div>}</div>
    {s && <Drawer title={s.name} onClose={() => setSel(null)}>
      <div className="kv"><span>Email</span><b>{s.email}</b></div><div className="kv"><span>Role</span><b>{s.roleName}</b></div>
      <div className="kv"><span>Completed (30 days)</span><b>{s.done}</b></div>
      <div className="kv"><span>Current task</span><b>{s.cur.length ? s.cur.map((t) => t.name).join(', ') : 'Idle'}</b></div>
      <h4>Recent activity</h4>{log.length ? log.map((e) => <div className="hist" key={e.id}><b>{e.text}</b><div className="mu">{when(e.t, c.now)}</div></div>) : <div className="empty">No recent events.</div>}
    </Drawer>}
  </div>
}

export function Settings() {
  const c = useContext(Ctx)
  const [addr, setAddr] = useState(() => localStorage.getItem('smartservice.location') || '')
  const [fullName, setFullName] = useState(c.profile.full_name || '')
  const [tableName, setTableName] = useState('')
  const [seats, setSeats] = useState('2')
  const cams = [['Camera 1', 'Main hall'], ['Camera 2', 'Terrace'], ['Camera 3', 'Bar area']]
  const saveAddr = (value) => { setAddr(value); localStorage.setItem('smartservice.location', value) }
  async function addTable(event) {
    event.preventDefault()
    if (await c.act('addTable', { name: tableName, seats: Number(seats) })) { setTableName(''); setSeats('2') }
  }
  return <div className="page">
    <div className="ph"><div><h1>Settings</h1><span className="mu">Owner-only · the restaurant name and location are stored in this browser</span></div></div>
    <div className="g2">
      <div className="card"><h3>Restaurant information</h3><div className="fr" style={{ marginTop: 12 }}>
        <label className="mu" htmlFor="rname">Restaurant name</label><input id="rname" className="in" value={c.name} onChange={(e) => c.setName(e.target.value)} />
        <label className="mu" htmlFor="rloc">Location</label><input id="rloc" className="in" value={addr} onChange={(e) => saveAddr(e.target.value)} placeholder="Street, city" /></div></div>
      <div className="card"><h3>Table configuration</h3>
        <div className="kv"><span>Tables configured</span><b>{c.st.tables.length}</b></div>
        <div className="kv"><span>Status flow</span><b>Occupied → Vacated → Cleaning → Ready</b></div>
        <form className="fr" style={{ marginTop: 14 }} onSubmit={addTable}>
          <input className="in" placeholder="New table name" required maxLength={60} value={tableName} onChange={(e) => setTableName(e.target.value)} aria-label="New table name" />
          <input className="in" type="number" min="1" max="100" step="1" required value={seats} onChange={(e) => setSeats(e.target.value)} aria-label="Seats" />
          <button className="btn" disabled={c.busy}>Add table</button></form></div>
      <div className="card"><h3>Camera configuration</h3>{cams.map(([n, z]) => <div className="kv" key={n}><span>{n} · {z}</span><span className="pill" style={{ '--c': '#91A0B5' }}>Not connected</span></div>)}<p className="mu">No camera is connected yet. Vacated tables are marked manually or with the simulation button.</p></div>
      <div className="card"><h3>User profile</h3>
        <div className="kv"><span>Email</span><b>{c.profile.email}</b></div><div className="kv"><span>Role</span><b>{c.role}</b></div>
        <form className="fr" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); c.saveName(fullName) }}>
          <label className="mu" htmlFor="fname">Display name</label><input id="fname" className="in" maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <button className="btn" disabled={c.busy}>Save name</button></form></div>
      <div className="card"><h3>System information</h3>{[['Backend / database', 'Supabase (PostgreSQL, Auth, Realtime)'], ['Realtime updates', c.live ? 'Connected' : 'Connecting…'], ['Telegram summary', 'Supabase Edge Function'], ['AI detection', 'Simulated']].map(([a, b]) => <div className="kv" key={a}><span>{a}</span><b>{b}</b></div>)}</div>
    </div>
  </div>
}
