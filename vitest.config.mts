import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'v8',
      experimentalAstAwareRemapping: true,
      include: ['src/**/*.{js,jsx,ts,tsx,mjs,mts,cjs,cts}', 'scripts/review-gate.mjs'],
      exclude: [
        'src/generated/**',
        '**/{__tests__,__mocks__}/**',
        '**/*.{test,spec}.*',
        '**/*.d.{ts,mts,cts}',
      ],
      reporter: ['text', 'lcovonly'],
      thresholds: { lines: 95 },
    },
  },
})
