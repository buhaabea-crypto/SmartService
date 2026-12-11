import { useContext, useEffect, useRef, useState } from 'react'
import { Ctx } from './context'

const SERVICE = 'http://127.0.0.1:8765/analyze'

export function CameraPreview() {
  const { st } = useContext(Ctx)
  const video = useRef(null)
  const streamRef = useRef(null)
  const generation = useRef(0)
  const [stream, setStream] = useState(null)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState('')
  const [first, setFirst] = useState(null)
  const [zones, setZones] = useState([])
  const [observations, setObservations] = useState(null)

  useEffect(() => () => {
    generation.current += 1
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  useEffect(() => {
    if (!stream) return
    const element = video.current
    element.srcObject = stream
    const controller = new AbortController()
    let timer
    const canvas = document.createElement('canvas')
    async function analyze() {
      if (controller.signal.aborted) return
      if (element.readyState < 2 || !element.videoWidth || !element.videoHeight || zones.length === 0) {
        timer = setTimeout(analyze, 500)
        return
      }
      const scale = 640 / Math.max(element.videoWidth, element.videoHeight)
      canvas.width = Math.max(1, Math.round(element.videoWidth * scale))
      canvas.height = Math.max(1, Math.round(element.videoHeight * scale))
      canvas.getContext('2d').drawImage(element, 0, 0, canvas.width, canvas.height)
      const request = new AbortController()
      const abortRequest = () => request.abort()
      controller.signal.addEventListener('abort', abortRequest, { once: true })
      const timeout = setTimeout(abortRequest, 30000)
      try {
        const response = await fetch(SERVICE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: canvas.toDataURL('image/jpeg', 0.7).split(',')[1], zones }),
          signal: request.signal,
        })
        const body = await response.json()
        if (!response.ok) throw new Error(body.detail || `HTTP ${response.status}`)
        if (!controller.signal.aborted) { setObservations(body.zones); setError('') }
      } catch (e) {
        if (!controller.signal.aborted) {
          setObservations(null)
          setError(`Camera analysis failed: ${request.signal.aborted ? 'request timed out' : e.message}. Check that the local CV service is running.`)
        }
      } finally {
        clearTimeout(timeout)
        controller.signal.removeEventListener('abort', abortRequest)
      }
      if (!controller.signal.aborted) timer = setTimeout(analyze, 1000)
    }
    analyze()
    return () => {
      controller.abort()
      clearTimeout(timer)
      element.srcObject = null
    }
  }, [stream, zones])

  async function start() {
    const current = ++generation.current
    setStarting(true)
    setError('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost.')
      const next = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      if (current !== generation.current) { next.getTracks().forEach((track) => track.stop()); return }
      streamRef.current = next
      next.getVideoTracks()[0].addEventListener('ended', () => {
        if (generation.current === current) {
          streamRef.current = null
          setStream(null)
          setZones([])
          setObservations(null)
          setError('Camera disconnected or access was revoked.')
        }
      })
      setStream(next)
    } catch (e) {
      if (current === generation.current) setError(`Could not start camera: ${e.message}`)
    } finally {
      if (current === generation.current) setStarting(false)
    }
  }

  function stop() {
    generation.current += 1
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setStream(null)
    setStarting(false)
    setFirst(null)
    setZones([])
    setObservations(null)
  }

  function markPoint(event) {
    if (!stream || !selected) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const point = [(event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height]
    if (!first) { setFirst(point); return }
    const [left, right] = [first[0], point[0]].sort((a, b) => a - b)
    const [top, bottom] = [first[1], point[1]].sort((a, b) => a - b)
    setFirst(null)
    if (right - left < 0.01 || bottom - top < 0.01) { setError('Select two distinct corners.'); return }
    const table_id = Number(selected)
    if (zones.length >= 32 && !zones.some((zone) => zone.table_id === table_id)) {
      setError('At most 32 zones are supported.')
      return
    }
    setZones((old) => [...old.filter((zone) => zone.table_id !== table_id), { table_id, left, top, right, bottom }])
    setObservations(null)
    setError('')
  }

  function removeZone(id) {
    setZones((old) => old.filter((zone) => zone.table_id !== id))
    setFirst(null)
    setObservations(null)
  }

  return <div className="page">
    <div className="ph"><div><h1>Camera Preview</h1><span className="mu">Experimental observations only — real table statuses never change.</span></div></div>
    <div className="card">
      <p>Start the camera, select a table, then click two opposite corners of its zone. Include the people seated at the table. Zones are temporary and overlap is assigned to the first zone.</p>
      <p className="mu">Frames are sent only to the local CV service, not to Supabase. Counts are individual-frame estimates, not confirmed occupancy or cleanliness.</p>
      <div className="acts">
        <button type="button" className="btn pri" onClick={start} disabled={Boolean(stream) || starting}>Start camera</button>
        <button type="button" className="btn" onClick={stop} disabled={!stream && !starting}>Stop camera</button>
        <select className="in" aria-label="Table to map" value={selected} onChange={(e) => { setSelected(e.target.value); setFirst(null) }}>
          <option value="">Select a table</option>
          {st.tables.map((table) => <option key={table.id} value={table.id}>{table.name}</option>)}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {first && <p>Click the opposite corner.</p>}
      <div style={{ position: 'relative', width: 'fit-content', maxWidth: '100%', marginTop: 16 }}>
        <video ref={video} autoPlay muted playsInline style={{ display: 'block', maxWidth: '100%', maxHeight: '65vh' }} />
        {stream && <svg aria-label="Camera zones" onClick={markPoint} viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: selected ? 'crosshair' : 'default' }}>
          {zones.map((zone) => <rect key={zone.table_id} x={zone.left} y={zone.top} width={zone.right - zone.left} height={zone.bottom - zone.top} fill="rgba(53,214,181,0.12)" stroke="#35d6b5" strokeWidth="0.004" />)}
        </svg>}
      </div>
      {zones.map((zone) => {
        const table = st.tables.find((item) => item.id === zone.table_id)
        const observation = observations?.find((item) => item.table_id === zone.table_id)
        return <div className="kv" key={zone.table_id}><span>{table?.name || `Table ${zone.table_id}`}</span>
          <span>{observation ? `People: ${observation.people}, items: ${observation.items}` : 'No current observation'} · <button type="button" className="lnk" onClick={() => removeZone(zone.table_id)}>Remove zone</button></span></div>
      })}
    </div>
  </div>
}
