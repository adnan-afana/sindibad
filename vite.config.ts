import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // relative base so the build works from any folder or host path
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    assetsDir: 'static',
    // two pages: the site and the Order page
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), order: resolve(__dirname, 'order.html') } },
  },
})
