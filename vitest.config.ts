// FE-04: Vitest + Testing Library (jsdom). MSW simula a API só nos testes.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    include: ['{src,build}/**/*.test.{ts,tsx}'],
    env: { VITE_API_BASE_URL: 'http://api.test' },
  },
});
