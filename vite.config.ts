import { defineConfig, loadEnv, type PreviewServer, type ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { transcriptionApi } from './library.mjs'

function installApi(server: ViteDevServer | PreviewServer) {
  const env = loadEnv(server.config.mode, server.config.root, 'VANARANA_')
  server.middlewares.use(transcriptionApi({ server: server.httpServer, directory: env.VANARANA_DATA_DIR }))
}

export default defineConfig({
  plugins: [react(), { name: 'transcriptions', configureServer: installApi, configurePreviewServer: installApi }],
})
