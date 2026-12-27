import { useCallback, useEffect, useState } from 'react'
import { invitationAccessToken, supabase } from './supabaseClient'
import { Auth } from './Auth'
import { AccessGate } from './AccessGate'
import { Shell } from './Shell'
import { InvitationSetup } from './InvitationSetup'
import { Brand } from './ui'

const RECOVERY_KEY = 'smartservice.recoveryUser'

function PasswordReset({ session, notify }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) notify(`Could not change your password: ${error.message}`, true)
    else notify('Password changed.')
  }

  async function cancel() {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) notify(`Could not sign out: ${error.message}`, true)
  }

  return <main className="authwrap"><div className="authcard">
    <div className="authbrand"><Brand /></div>
    <div className="card">
      <h1>Set a new password</h1>
      <p className="mu" style={{ marginTop: 6 }}>Choose a new password for {session.user.email}.</p>
      <form className="fr authform" onSubmit={submit}>
        <label className="mu">New password<input className="in" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" /></label>
        <button className="btn pri" disabled={busy}>{busy ? 'Please wait…' : 'Save password'}</button>
        <button type="button" className="btn" disabled={busy} onClick={cancel}>Cancel and sign out</button>
      </form>
    </div>
  </div></main>
}

function App() {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState(null)
  const [invitation, setInvitation] = useState(() => new URLSearchParams(window.location.search).get('invite') === '1')
  const [recoveryUser, setRecoveryUser] = useState(() => sessionStorage.getItem(RECOVERY_KEY))
  const notify = useCallback((message, error = false) => setNotice({ message, error }), [])

  function finishInvitation() {
    sessionStorage.removeItem('smartservice.invitedUser')
    const url = new URL(window.location.href)
    url.searchParams.delete('invite')
    window.history.replaceState(null, '', url)
    setInvitation(false)
  }

  const invitedSession = session && (
    (invitationAccessToken && invitationAccessToken === session.access_token) ||
    sessionStorage.getItem('smartservice.invitedUser') === session.user.id
  )

  useEffect(() => {
    if (invitation && invitedSession) sessionStorage.setItem('smartservice.invitedUser', session.user.id)
  }, [invitation, invitedSession, session])

  useEffect(() => {
    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY') {
        sessionStorage.setItem(RECOVERY_KEY, nextSession.user.id)
        setRecoveryUser(nextSession.user.id)
      } else if (event === 'USER_UPDATED' || event === 'SIGNED_OUT') {
        sessionStorage.removeItem(RECOVERY_KEY)
        setRecoveryUser(null)
      }
      setSession(nextSession)
      setReady(true)
    })
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) notify(`Could not restore the session: ${error.message}`, true)
      else setSession(data.session)
      setReady(true)
    })
    return () => { active = false; subscription.unsubscribe() }
  }, [notify])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), notice.error ? 6500 : 3500)
    return () => clearTimeout(timer)
  }, [notice])

  return <>
    {!ready
      ? <div className="authwrap mu">Loading…</div>
      : invitation
        ? <InvitationSetup session={invitedSession ? session : null} notify={notify} onDone={finishInvitation} />
        : session && recoveryUser === session.user.id
        ? <PasswordReset session={session} notify={notify} />
        : session
        ? <AccessGate key={session.user.id} session={session} notify={notify}>
          {({ profile, setProfile }) => <Shell session={session} profile={profile} setProfile={setProfile} notify={notify} />}
        </AccessGate>
        : <Auth notify={notify} />}
    {notice && <div role={notice.error ? 'alert' : 'status'} className={`toast${notice.error ? ' err' : ''}`}>{notice.message}</div>}
  </>
}

export default App
