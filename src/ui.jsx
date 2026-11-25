import { useContext } from 'react'
import { Ctx } from './context'
import { EV, P, ST } from './constants'
import { dur, hm, when } from './utils'

export const Ic = ({ n, s = 18 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>
)

export const Logo = () => (
  <svg width="38" height="38" viewBox="0 0 36 36" aria-hidden="true"><rect x="5" y="10" width="26" height="20" rx="7" fill="none" stroke="#35D6B5" strokeWidth="2.5" /><circle cx="13" cy="20" r="2.5" fill="#35D6B5" /><circle cx="23" cy="20" r="2.5" fill="#35D6B5" /><path d="M18 10V5" stroke="#35D6B5" strokeWidth="2.5" strokeLinecap="round" /></svg>
)

export const Brand = () => (
  <div className="logo"><Logo /><div>SmartService <span style={{ color: '#35D6B5' }}>AI</span><small>Restaurant Intelligence</small></div></div>
)

export function Line({ pts }) {
  if (pts.length < 2) return <div className="empty">Not enough completed tasks in this period.</div>
  const W = 600
  const H = 160
  const mx = Math.max(...pts.map((p) => p.v), 1) * 1.15
  const x = (i) => 34 + i * (W - 44) / (pts.length - 1)
  const y = (v) => H - 22 - v / mx * (H - 32)
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.v)}`).join('')
  const labels = [...new Set([0, Math.floor(pts.length / 2), pts.length - 1])]
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Average cleaning time over time">
    {[0, .5, 1].map((f) => <g key={f}><line x1="34" x2={W - 8} y1={y(mx * f)} y2={y(mx * f)} stroke="#26364B" /><text x="0" y={y(mx * f) + 4} fill="#91A0B5" fontSize="11">{(mx * f).toFixed(1)}</text></g>)}
    <path d={d} fill="none" stroke="#5589FF" strokeWidth="2.5" strokeLinejoin="round" />
    {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.v)} r="3.5" fill="#5589FF"><title>{p.l}: {p.v.toFixed(1)} min</title></circle>)}
    {labels.map((i) => <text key={i} x={x(i)} y={H - 4} fill="#91A0B5" fontSize="11" textAnchor="middle">{pts[i].l}</text>)}
  </svg>
}

export function Bar({ data }) {
  const mx = Math.max(...data.map((d) => d.v), 1)
  return <div className="bars">{data.map((d) => <div key={d.l} className="bcol"><span className="mu">{d.v.toFixed(1)} min</span><div className="bar" style={{ height: `${d.v / mx * 80}%` }} /><span className="mu">{d.l}</span></div>)}</div>
}

export function Donut({ parts }) {
  const total = parts.reduce((sum, p) => sum + p.v, 0) || 1
  const circumference = 2 * Math.PI * 40
  const segments = parts.map((p, i) => ({
    ...p,
    length: p.v / total * circumference,
    offset: parts.slice(0, i).reduce((sum, q) => sum + q.v, 0) / total * circumference,
  }))
  return <div className="donutw">
    <svg viewBox="0 0 100 100" width="150" height="150" style={{ transform: 'rotate(-90deg)' }}>
      {segments.map((s) => <circle key={s.k} cx="50" cy="50" r="40" fill="none" style={{ stroke: ST[s.k][2] }} strokeWidth="14" strokeDasharray={`${s.length} ${circumference - s.length}`} strokeDashoffset={-s.offset} />)}
    </svg>
    <div className="dc">{Math.round(parts[0].v / total * 100)}%</div>
  </div>
}

export function Legend({ parts }) {
  const total = parts.reduce((sum, p) => sum + p.v, 0) || 1
  return <div className="leg">{parts.map((p) => <div key={p.k}><i style={{ background: ST[p.k][2] }} />{ST[p.k][0]}<b>{Math.round(p.v / total * 100)}%</b></div>)}</div>
}

export const Pill = ({ s }) => (
  <span className="pill" style={{ '--c': ST[s][2] }}><Ic n={ST[s][1]} s={13} />{ST[s][0]}</span>
)

export const Seg = ({ v, set }) => (
  <div className="seg">{['grid', 'list'].map((k) => <button key={k} type="button" className={v === k ? 'on' : ''} onClick={() => set(k)}><Ic n={k === 'grid' ? 'grid' : 'menu'} s={14} />{k === 'grid' ? 'Grid' : 'List'}</button>)}</div>
)

export const RangeSel = ({ v, set, ranges }) => (
  <select className="in" value={v} onChange={(e) => set(e.target.value)} aria-label="Date range">{Object.entries(ranges).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
)

export const Drawer = ({ title, onClose, children }) => (
  <div className="ov" onClick={onClose}><aside className="dr" onClick={(e) => e.stopPropagation()}><div className="drh"><h3>{title}</h3><button type="button" className="ib" onClick={onClose} aria-label="Close"><Ic n="x" /></button></div>{children}</aside></div>
)

export function TCard({ t, full }) {
  const c = useContext(Ctx)
  const [label, icon, color] = ST[t.status]
  return <button type="button" className="tc" style={{ '--c': color }} onClick={() => c.setSel(t.id)}>
    <span className="tic"><Ic n={icon} s={26} /></span>
    <span className="tb"><b>{t.name}</b><span className="tl">{label}</span>
      <span className="mu">{dur(c.now - t.since)}{t.emp && t.status === 'CLEANING' ? ` · ${t.emp.split(' ')[0]}` : ''}</span>
      {full && <span className="mu">{t.status !== 'CLEANING' && t.emp ? `${t.emp} · ` : ''}updated {hm(t.since)} · {t.seats} seats</span>}
    </span>
  </button>
}

export function TableList({ rows }) {
  const c = useContext(Ctx)
  return <div style={{ overflowX: 'auto' }}><table className="lt"><thead><tr><th>Table</th><th>Status</th><th>In status</th><th>Employee</th><th>Last update</th></tr></thead><tbody>
    {rows.map((t) => <tr key={t.id} onClick={() => c.setSel(t.id)}><td>{t.name}</td><td><Pill s={t.status} /></td><td>{dur(c.now - t.since)}</td><td>{t.emp || '—'}</td><td>{hm(t.since)}</td></tr>)}
  </tbody></table></div>
}

export function Feed({ e }) {
  const c = useContext(Ctx)
  const [icon, color] = EV[e.type] || EV.info
  return <div className="fi"><span className="fic" style={{ '--c': color }}><Ic n={icon} s={16} /></span><div><b>{e.text}</b><div className="mu">{when(e.t, c.now)} · {e.emp ? `Employee: ${e.emp}` : e.by || 'System'}</div></div></div>
}
