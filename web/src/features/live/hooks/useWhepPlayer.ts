import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { WhepClient, type WhepClientOptions, type WhepState } from '../lib/whepClient'

interface NetworkInformationLike extends EventTarget {
  type?: string
}

export interface UseWhepPlayerResult extends WhepState {
  /** Force a new connection attempt now (user "retry" button). */
  retry: () => void
}

/**
 * React binding for WhepClient + browser lifecycle:
 * - auto-connects while `enabled`
 * - reconnects when the network comes back (online), when the connection type changes
 *   (Wi-Fi <-> 4G, Android), and when the app returns to the foreground
 * - releases the server session when the page is closed (pagehide), resumes from bfcache
 */
export function useWhepPlayer(enabled: boolean, options: WhepClientOptions): UseWhepPlayerResult {
  const { url } = options
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recreate only when the endpoint changes
  const client = useMemo(() => new WhepClient(options), [url])
  const state = useSyncExternalStore(client.subscribe, client.getState, client.getState)

  useEffect(() => {
    if (!enabled) {
      client.stop()
      return
    }
    client.start()

    const onOnline = () => client.reconnectNow()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') client.reconnectNow()
    }
    const onPageHide = (e: PageTransitionEvent) => {
      if (!e.persisted) client.stop()
    }
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        client.stop()
        client.start()
      }
    }

    // NetworkInformation fires "change" for bandwidth estimates too: only react to a
    // real interface change (type), where the old ICE path is certainly dead.
    const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection
    let lastType = connection?.type
    const onConnectionChange = () => {
      if (connection?.type !== undefined && connection.type !== lastType) {
        lastType = connection.type
        client.reconnectNow(true)
      }
    }

    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onPageShow)
    connection?.addEventListener('change', onConnectionChange)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('pageshow', onPageShow)
      connection?.removeEventListener('change', onConnectionChange)
      client.stop()
    }
  }, [client, enabled])

  return { ...state, retry: () => client.reconnectNow(true) }
}
