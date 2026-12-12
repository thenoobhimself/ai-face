import { useEffect, useState } from 'react'

/** Current time, refreshed every `intervalMs` (default 1 min): greeting and date follow 18:00 and midnight. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}
