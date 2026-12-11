import { useState } from 'react'
import { supabase } from './supabaseClient'
import { Brand } from './ui'

export function InvitationSetup({ session, notify, onDone }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) { notify(`Could not set your password: ${error.message}`, true); return }
    onDone()
    notify('Password saved. Welcome!')
  }

  return <main className="authwrap"><div className="authcard">
    <div className="authbrand"><Brand /></div>
    <div className="card">
      {session ? <>
        <h1>Accept your invitation</h1>
        <p className="mu" style={{ marginTop: 6 }}>Set a password for {session.user.email} to finish joining.</p>
        <form className="fr authform" onSubmit={submit}>
          <label className="mu">Password<input className="in" type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" /></label>
          <button className="btn pri" disabled={busy}>{busy ? 'Please wait…' : 'Set password'}</button>
        </form>
      </> : <>
        <h1>Invitation unavailable</h1>
        <p className="mu" style={{ marginTop: 6 }}>The invitation link may have expired or already been used. Ask the owner for help, or sign in if you have already set a password.</p>
        <div className="acts"><button type="button" className="btn" onClick={onDone}>Go to sign in</button></div>
      </>}
    </div>
  </div></main>
}
