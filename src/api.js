import { supabase } from './supabaseClient'
import { DB_STATUS, FROM_DB } from './constants'
import { displayName } from './utils'

export async function fetchSnapshot(userId) {
  const since = new Date(Date.now() - 30 * 864e5).toISOString()
  const results = await Promise.all([
    supabase.from('restaurant_tables').select('id,table_number,seats,status,updated_at,employee_id').order('id'),
    supabase.from('activity_logs')
      .select('id,table_id,action,user_email,created_at,event_type,employee_name')
      .order('created_at', { ascending: false }).limit(200),
    supabase.from('cleaning_tasks').select('table_id,employee_id,started_at,completed_at')
      .not('completed_at', 'is', null).is('cancelled_at', null).gte('completed_at', since)
      .order('completed_at', { ascending: false }).limit(1000),
    supabase.from('profiles').select('id,email,full_name,role,last_active').order('email'),
    supabase.from('event_reads').select('event_id').eq('user_id', userId).limit(1000),
  ])
  const failed = results.find((result) => result.error)
  if (failed) throw failed.error
  const [tables, logs, tasks, profiles, reads] = results.map((result) => result.data)

  const people = profiles.map((p) => ({
    id: p.id, email: p.email, name: displayName(p), role: p.role, lastActive: p.last_active,
  }))
  const names = new Map(people.map((p) => [p.id, p.name]))
  const readIds = new Set(reads.map((r) => r.event_id))

  return {
    people,
    tables: tables.map((t) => ({
      id: t.id,
      name: t.table_number,
      seats: t.seats,
      status: FROM_DB[t.status] || 'READY',
      since: new Date(t.updated_at).getTime(),
      emp: names.get(t.employee_id) || null,
      empId: t.employee_id,
    })),
    events: logs.map((e) => ({
      id: e.id,
      t: new Date(e.created_at).getTime(),
      table: e.table_id,
      type: e.event_type,
      text: e.action,
      emp: e.employee_name,
      by: e.user_email,
      read: readIds.has(e.id),
    })),
    tasks: tasks.map((task) => {
      const end = new Date(task.completed_at).getTime()
      return {
        end,
        dur: Math.max(0, (end - new Date(task.started_at).getTime()) / 6e4),
        emp: names.get(task.employee_id) || null,
        empId: task.employee_id,
      }
    }),
  }
}

export const actions = {
  vacant: ({ id }) => supabase.rpc('app_mark_vacated', { p_table_id: id }),
  start: ({ id, employeeId }) => supabase.rpc('app_start_cleaning', { p_table_id: id, p_employee_id: employeeId ?? null }),
  done: ({ id }) => supabase.rpc('app_complete_cleaning', { p_table_id: id }),
  fix: ({ id, status, note }) => supabase.rpc('app_correct_status', { p_table_id: id, p_status: DB_STATUS[status], p_note: note || null }),
  warn: ({ id }) => supabase.rpc('app_report_problem', { p_table_id: id, p_note: null }),
  read: ({ eid }) => supabase.rpc('app_mark_read', { p_event_id: eid }),
  readall: () => supabase.rpc('app_mark_all_read'),
  addTable: ({ name, seats }) => supabase.rpc('app_add_table', { p_table_number: name, p_seats: seats }),
}

export async function sendTelegramSummary() {
  const { data, error } = await supabase.functions.invoke('telegram-summary')
  if (error) {
    let detail = error.message
    if (error.context instanceof Response) {
      const body = await error.context.json().catch(() => null)
      if (body?.error) detail = body.error
    }

    return { error: detail }
  }

  if (data?.sent === true) return { warning: data.warning }
  return { error: 'Telegram did not confirm the message.' }
}

export async function inviteStaff(email) {
  const redirect = new URL(window.location.href)
  redirect.search = '?invite=1'
  redirect.hash = ''
  const { data, error } = await supabase.functions.invoke('invite-staff', {
    body: { email, redirectTo: redirect.toString() },
  })
  if (error) {
    let detail = error.message
    if (error.context instanceof Response) {
      const body = await error.context.json().catch(() => null)
      if (body?.error) detail = body.error
    }
    return { error: detail }
  }
  return data?.sent === true ? {} : { error: 'The invitation service did not confirm the request.' }
}
