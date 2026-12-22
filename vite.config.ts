import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/MindSpace/',
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      input: ["index.html", "practices.html"],
    },
  },
})
