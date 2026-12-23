// Notifications only invalidate the snapshot. Always read through the same
// HTTP endpoint, including on reconnect after a missed event.
export function watchRevisions(
  url: string,
  load: (signal: AbortSignal) => Promise<unknown>,
  currentRevision?: () => string,
  fallbackMs = 3000,
) {
  const controller = new AbortController()
  let socket: WebSocket | undefined
  let reconnect: number | undefined
  let delay = 1000
  let refreshing = false
  let requested = false
  const refresh = async () => {
    if (document.hidden || controller.signal.aborted) return
    requested = true
    if (refreshing) return
    refreshing = true
    try {
      while (requested && !controller.signal.aborted) {
        requested = false
        await load(controller.signal)
      }
    } catch {
      // Retry on the next focus, change or fallback poll.
    } finally {
      refreshing = false
    }
  }
  function connect() {
    if (!window.WebSocket || controller.signal.aborted) return
    const address = new URL(url + '/events', window.location.href)
    address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:'
    try {
      socket = new window.WebSocket(address)
    } catch {
      return // Some environments block WebSockets but allow HTTP.
    }
    socket.onopen = () => { delay = 1000; void refresh() }
    socket.onmessage = event => {
      if (event.data !== currentRevision?.()) void refresh()
    }
    socket.onclose = () => {
      if (controller.signal.aborted) return
      reconnect = window.setTimeout(connect, delay)
      delay = Math.min(30000, delay * 2)
    }
  }
  connect()
  const fallback = window.setInterval(() => {
    if (socket?.readyState !== 1) void refresh()
  }, fallbackMs)
  const catchUp = window.setInterval(refresh, 60000)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    controller.abort()
    socket?.close()
    window.clearTimeout(reconnect)
    window.clearInterval(fallback)
    window.clearInterval(catchUp)
    window.removeEventListener('focus', refresh)
    document.removeEventListener('visibilitychange', refresh)
  }
}
