import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: {
    'import.meta.env.GIT_COMMIT': '"test"',
    'import.meta.env.APP_VERSION': '"0.0.0"',
    'import.meta.env.VITE_COMMUNITY_RELAY_SETS': '[]',
    'import.meta.env.VITE_COMMUNITY_RELAYS': '[]'
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      'react-i18next': path.resolve(import.meta.dirname, './src/i18n/react-i18next.ts'),
      ...Object.fromEntries(
        ['core', 'app', 'local-notifications'].map((name) => [
          `@capacitor/${name}`,
          path.resolve(import.meta.dirname, './src/lib/capacitor-web.ts')
        ])
      )
    }
  },
  test: {
    include: ['src/**/*.spec.ts']
  }
})
