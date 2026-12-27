import { useState } from 'react'
import { supabase } from './supabaseClient'
import { Brand } from './ui'

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL

export function Auth({ notify }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    const result = mode === 'login'
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
      : await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim() } } })
    setBusy(false)
    if (result.error) {
      notify(`Authentication error: ${result.error.message}`, true)
    } else if (mode === 'signup' && !result.data.session) {
      notify('Check your email and confirm the registration, then sign in.')
    }
  }

  async function resetPassword(event) {
    if (!event.currentTarget.form.elements.email.reportValidity()) return
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/` })
    setBusy(false)
    if (error) notify(`Could not send the reset link: ${error.message}`, true)
    else notify('If an account with this email exists, a reset link is on its way. Check your spam folder too.')
  }

  return <main className="authwrap">
    <div className="authcard">
      <div className="authbrand"><Brand /></div>
      <div className="card">
        <h1>Welcome</h1>
        <p className="mu" style={{ marginTop: 6 }}>Sign in to manage your restaurant tables.</p>
        <div className="seg authseg">
          {[['login', 'Sign in'], ['signup', 'Register']].map(([value, label]) => <button key={value} type="button" className={mode === value ? 'on' : ''} onClick={() => setMode(value)}>{label}</button>)}
        </div>
        <form className="fr authform" onSubmit={submit}>
          {mode === 'signup' && <label className="mu">Full name<input className="in" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Anna Smith" /></label>}
          <label className="mu">Email<input className="in" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
          <label className="mu">Password<input className="in" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'signup' ? 6 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'} /></label>
          <button className="btn pri" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          {mode === 'login' && <button type="button" className="btn" disabled={busy} onClick={resetPassword}>Forgot password?</button>}
        </form>
      </div>
      <p className="mu authnote">After registration an administrator must approve your staff access.</p>
      {supportEmail && <p className="mu authnote">
        Forgot your password? Email <a href={`mailto:${supportEmail}?subject=${encodeURIComponent('Reset my password')}`}>{supportEmail}</a> from your account address and ask for a reset.
      </p>}
    </div>
  </main>
}
