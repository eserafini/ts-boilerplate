import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    clearMocks: true,
    env: {
      DATABASE_URL: 'postgres://localhost:5432/boilerplate',
      EVENT_STORE_CONNECTION_STRING: 'esdb://localhost:2113?tls=false',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/main.ts'],
    },
  },
})
