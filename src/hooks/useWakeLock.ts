import { useEffect, useState } from 'react'

/**
 * - pending: asked for, no answer yet
 * - active: the screen is being kept on
 * - unsupported: the browser has no Screen Wake Lock API
 * - unavailable: the browser said no (e.g. battery saver)
 */
export type WakeLockStatus = 'pending' | 'active' | 'unsupported' | 'unavailable'

function isSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator && Boolean(navigator.wakeLock)
}

/**
 * Keeps the screen on while the calling component is mounted, where the browser allows it.
 * The browser drops the lock when the page is hidden, so it is asked for again when the page
 * is visible again. Released on unmount.
 */
export function useWakeLock(): WakeLockStatus {
  const [status, setStatus] = useState<WakeLockStatus>(() =>
    isSupported() ? 'pending' : 'unsupported',
  )

  useEffect(() => {
    if (!isSupported()) return
    let sentinel: WakeLockSentinel | null = null
    let requesting = false
    let left = false

    async function request() {
      if (requesting) return
      requesting = true
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (left) {
          void lock.release().catch(() => {})
          return
        }
        sentinel = lock
        setStatus('active')
      } catch {
        if (!left) setStatus('unavailable')
      } finally {
        requesting = false
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible' && (sentinel === null || sentinel.released)) {
        void request()
      }
    }

    void request()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      left = true
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (sentinel) void sentinel.release().catch(() => {})
      sentinel = null
    }
  }, [])

  return status
}
