import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { Brand } from './ui'

async function runAccessCheck(user) {
  const fail = (message) => ({ access: 'error', message })

  const { error: upsertError } = await supabase.from('profiles').upsert(
    { id: user.id, email: user.email, last_active: new Date().toISOString() },
    { onConflict: 'id' },
  )
  if (upsertError) return fail(`Could not update your profile: ${upsertError.message}`)

  const { data: own, error: profileError } = await supabase.from('profiles')
    .select('id,email,full_name,role').eq('id', user.id).maybeSingle()
  if (profileError || !own) return fail(`Could not load your profile: ${profileError?.message || 'not found'}`)

  let profile = own
  const metaName = String(user.user_metadata?.full_name || '').trim().slice(0, 80)
  if (!own.full_name && metaName) {
    const { error } = await supabase.from('profiles').update({ full_name: metaName }).eq('id', user.id)
    if (!error) profile = { ...own, full_name: metaName }
  }

  const { data: approval, error: approvalError } = await supabase.from('staff_approvals')
    .select('user_id').eq('user_id', user.id).maybeSingle()
  if (approvalError) return fail(`Could not check your access: ${approvalError.message}`)
  return { access: approval ? 'approved' : 'pending', profile }
}

export function AccessGate({ session, notify, children }) {
  const [access, setAccess] = useState('loading')
  const [profile, setProfile] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  const apply = useCallback((result) => {
    setProfile(result.profile ?? null)
    setErrorMessage(result.message ?? '')
    setAccess(result.access)
  }, [])

  useEffect(() => {
    let active = true
    runAccessCheck(session.user).then((result) => { if (active) apply(result) })
    return () => { active = false }
  }, [session.user, apply])

  function recheck() {
    setAccess('loading')
    runAccessCheck(session.user).then(apply)
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut()
    if (error) notify(`Could not sign out: ${error.message}`, true)
  }

  if (access === 'approved') return children({ profile, setProfile })
  const title = access === 'loading' ? 'Checking access…' : access === 'pending' ? 'Waiting for approval' : 'Access check failed'
  const text = access === 'pending'
    ? 'An administrator must approve you as a staff member. After approval, check again.'
    : access === 'error' ? errorMessage : 'Please wait.'
  return <main className="authwrap"><div className="authcard">
    <div className="authbrand"><Brand /></div>
    <div className="card"><h1>{title}</h1><p className="mu" style={{ marginTop: 8 }}>{text}</p>
      {access !== 'loading' && <div className="acts"><button type="button" className="btn pri" onClick={recheck}>Check again</button><button type="button" className="btn" onClick={signOut}>Sign out</button></div>}
    </div>
  </div></main>
}
