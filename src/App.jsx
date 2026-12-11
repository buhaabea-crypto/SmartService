import { useCallback, useEffect, useState } from 'react'
import { invitationAccessToken, supabase } from './supabaseClient'
import { Auth } from './Auth'
import { AccessGate } from './AccessGate'
import { Shell } from './Shell'
import { InvitationSetup } from './InvitationSetup'

function App() {
  const [session, setSession] = useState(null)
  const [ready, setReady] = useState(false)
  const [notice, setNotice] = useState(null)
  const [invitation, setInvitation] = useState(() => new URLSearchParams(window.location.search).get('invite') === '1')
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
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) { setSession(nextSession); setReady(true) }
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
        : session
        ? <AccessGate key={session.user.id} session={session} notify={notify}>
          {({ profile, setProfile }) => <Shell session={session} profile={profile} setProfile={setProfile} notify={notify} />}
        </AccessGate>
        : <Auth notify={notify} />}
    {notice && <div role={notice.error ? 'alert' : 'status'} className={`toast${notice.error ? ' err' : ''}`}>{notice.message}</div>}
  </>
}

export default App
