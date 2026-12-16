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
    // pages: the site, the Order page and Our Story
    rollupOptions: { input: { main: resolve(__dirname, 'index.html'), order: resolve(__dirname, 'order.html'), story: resolve(__dirname, 'story.html'), rewards: resolve(__dirname, 'rewards.html') } },
  },
})
