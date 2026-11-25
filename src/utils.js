export const M = 6e4
export const D = 864e5

export const dur = (ms) => {
  const m = Math.max(0, Math.floor(ms / M))
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}
export const hm = (t) => new Date(t).toTimeString().slice(0, 5)
export const when = (t, now) => now - t < D
  ? hm(t)
  : `${new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${hm(t)}`
export const cut = (range) => range === 'today' ? new Date().setHours(0, 0, 0, 0) : Date.now() - range * D
export const shiftOf = (t) => {
  const hour = new Date(t).getHours()
  return hour < 12 ? 'Morning' : hour < 17 ? 'Day' : 'Evening'
}
export const avgOf = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

export function displayName(profile) {
  return profile?.full_name?.trim() || profile?.email?.split('@')[0] || 'Unknown'
}

export function roleLabel(value) {
  const role = String(value || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim()
  if (role === 'owner' || role === 'admin') return 'Owner'
  if (role === 'manager' || role === 'shift manager') return 'Shift Manager'
  return 'Employee'
}

export function stats(tasks, range) {
  const filtered = tasks.filter((task) => task.end >= cut(range))
  const n = filtered.length
  const group = (key) => {
    const groups = {}
    filtered.forEach((task) => { (groups[key(task)] ??= []).push(task.dur) })
    return groups
  }
  const shifts = group((task) => shiftOf(task.end))
  const employees = group((task) => task.emp || 'Unassigned')
  let pts
  if (range === 'today') {
    pts = [...filtered].sort((a, b) => a.end - b.end).map((task) => ({ l: hm(task.end), v: task.dur }))
  } else {
    pts = Object.entries(group((task) => new Date(task.end).toDateString()))
      .map(([key, values]) => ({
        d: +new Date(key),
        l: new Date(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        v: avgOf(values),
      }))
      .sort((a, b) => a.d - b.d)
  }
  return {
    n,
    avg: n ? avgOf(filtered.map((task) => task.dur)) : 0,
    late: filtered.filter((task) => task.dur > 4).length,
    pts,
    shift: ['Morning', 'Day', 'Evening'].map((l) => ({ l, v: shifts[l] ? avgOf(shifts[l]) : 0 })),
    emp: Object.entries(employees).map(([l, values]) => ({ l, v: values.length })).sort((a, b) => b.v - a.v),
  }
}
