import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
const fragment = new URLSearchParams(window.location.hash.slice(1))

export const invitationAccessToken = fragment.get('type') === 'invite' ? fragment.get('access_token') : null

if (!url || !key || key.startsWith('sb_secret_')) {
  throw new Error('Укажите URL Supabase и публичный ключ в файле .env.')
}

export const supabase = createClient(url, key)
