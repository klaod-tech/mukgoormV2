import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// 로컬 개발: 화면(5173)이 받은 API 요청을 Rust API(8000)로 넘긴다. 그래서 개발 중에는 CORS 설정이 필요 없다.
const api = 'http://localhost:8000'

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': api, '/health': api } },
  test: { environment: 'jsdom', setupFiles: './src/test/setup.ts' },
})
