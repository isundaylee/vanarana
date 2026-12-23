import { WebSocket, WebSocketServer } from 'ws'

// Route only our upgrade path so Vite can keep using its own WebSocket.
export function revisionFeed(server, path) {
  const feed = new WebSocketServer({ noServer: true, maxPayload: 256 })
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== path) return
    const origin = req.headers.origin
    if (!origin || !['http://', 'https://'].some(scheme => origin === scheme + req.headers.host)) {
      socket.destroy()
      return
    }
    feed.handleUpgrade(req, socket, head, client => {
      client.on('error', () => client.terminate())
      client.on('message', () => client.close(1008))
    })
  })
  server.once('close', () => feed.close())
  return revision => {
    for (const client of feed.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(revision)
    }
  }
}
