import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { fetchSnapshot } from './api'

export function useSnapshot(userId) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [live, setLive] = useState(false)

  const load = useCallback(() => fetchSnapshot(userId)
    .then((snapshot) => { setData(snapshot); setError('') })
    .catch((e) => setError(e.message || 'Failed to load data')), [userId])

  useEffect(() => {
    let timer
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(load, 300)
    }
    const channel = supabase.channel(`live-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_logs' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cleaning_tasks' }, schedule)
      .subscribe((state) => {
        if (state === 'SUBSCRIBED') { setLive(true); load() }
        else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT' || state === 'CLOSED') setLive(false)
      })
    load()
    // Резервное обновление, если соединение Realtime временно потеряно.
    const poll = setInterval(load, 30000)
    return () => {
      clearTimeout(timer)
      clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [userId, load])

  return { data, error, live, reload: load }
}
