// E2E contra a homologação local (Back-End/docker-compose.staging.yml) — API, banco, e-mail e storage de verdade.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4300',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run build && node e2e/serve-dist.mjs',
    url: 'http://localhost:4300',
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      VITE_API_BASE_URL: 'http://localhost:3300',
      VITE_APP_URL: 'http://localhost:4300',
      VITE_IMAGES_ORIGIN: 'http://s3.localhost:9190',
      VITE_UPLOADS_ORIGIN: 'http://s3.localhost:9190',
    },
  },
});
