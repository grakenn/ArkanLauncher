import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'ARKAN_')
  return {
    main: {
      define: {
        __ARKAN_MS_CLIENT_ID__: JSON.stringify(env.ARKAN_MICROSOFT_CLIENT_ID ?? ''),
      },
      plugins: [externalizeDepsPlugin()],
      build: {
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'electron/main/index.ts'),
          },
        },
      },
    },
    preload: {
      plugins: [externalizeDepsPlugin()],
      build: {
        rollupOptions: {
          input: {
            index: resolve(__dirname, 'electron/preload/index.ts'),
          },
        },
      },
    },
    renderer: {
      root: resolve(__dirname, 'src'),
      resolve: {
        alias: {
          '@': resolve(__dirname, 'src'),
        },
      },
      plugins: [react()],
      build: {
        rollupOptions: {
          input: resolve(__dirname, 'src/index.html'),
        },
      },
    },
  }
})
