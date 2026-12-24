import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { checkReleaseConfig } from './releaseConfig.js'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: "leadflow-release-check",
    apply: "build",
    config(_, { mode }) {
      if (process.env.VERCEL_ENV === "production" || process.env.LEADFLOW_RELEASE === "1") {
        checkReleaseConfig(loadEnv(mode, process.cwd(), "VITE_"));
      }
    },
  }],
  build: {
    rolldownOptions: {
      output: {
        // Long-lived vendor chunks: they change rarely, so browsers keep them cached between releases.
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'charts', test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.js'],
    globals: true,
  }
})
