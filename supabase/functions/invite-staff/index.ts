import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (request.method !== 'POST') return respond({ error: 'Method not supported.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const authorization = request.headers.get('Authorization')
  if (!url || !key || !serviceKey) return respond({ error: 'The invitation service is not configured.' }, 500)
  if (!authorization) return respond({ error: 'Sign in to invite staff.' }, 401)

  try {
    const client = createClient(url, key, { global: { headers: { Authorization: authorization } } })
    const { data: { user }, error: authError } = await client.auth.getUser()
    if (authError || !user) return respond({ error: 'Your session has expired. Sign in again.' }, 401)

    const [{ data: approval, error: approvalError }, { data: profile, error: profileError }] = await Promise.all([
      client.from('staff_approvals').select('user_id').eq('user_id', user.id).maybeSingle(),
      client.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    ])
    if (approvalError || profileError) return respond({ error: 'Could not verify your access.' }, 500)
    if (!approval || !['owner', 'admin'].includes((profile?.role ?? '').trim().toLowerCase())) {
      return respond({ error: 'Only an approved owner can invite staff.' }, 403)
    }

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      return respond({ error: 'Invalid request.' }, 400)
    }
    if (!payload || typeof payload !== 'object' || !('email' in payload) || !('redirectTo' in payload) ||
        typeof payload.email !== 'string' || typeof payload.redirectTo !== 'string') {
      return respond({ error: 'Enter an email address.' }, 400)
    }
    const email = payload.email.trim()
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return respond({ error: 'Enter a valid email address.' }, 400)
    }

    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, email_confirm: false })
    if (createError || !created.user) {
      console.error('Invitation account creation failed:', createError?.message ?? 'No user was created.')
      return respond({ error: `Could not create a new account: ${createError?.message ?? 'No user was created.'} Existing accounts need manual approval.` }, 400)
    }

    const { data, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: payload.redirectTo })
    if (inviteError || !data.user || data.user.id !== created.user.id) {
      console.error('Invitation email failed:', inviteError?.message ?? 'Unexpected user returned.')
      return respond({ error: `The account was created, but the invitation could not be sent: ${inviteError?.message ?? 'Unexpected user returned.'} Contact the administrator before retrying.` }, 500)
    }

    const { error: grantError } = await admin.from('staff_approvals').insert({ user_id: data.user.id })
    if (grantError) {
      console.error('Invitation sent but staff approval failed:', grantError.message)
      return respond({ error: 'The email was sent, but staff access could not be granted. Contact the administrator to approve this user in Supabase.' }, 500)
    }
    return respond({ sent: true })
  } catch (error) {
    console.error('Invitation failed:', error instanceof Error ? error.message : 'unknown error')
    return respond({ error: 'The invitation service failed. Check whether the account or invitation was created before retrying.' }, 500)
  }
})
