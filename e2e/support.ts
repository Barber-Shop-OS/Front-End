import { execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';

export const SEED_PASSWORD = 'Barberos#Dev2026';

/** Os limites de login por IP ficam na memória da API: reiniciar zera a cota entre as suítes. */
export const resetRateLimits = async () => {
  execSync('docker restart barberos-staging-api-1', { stdio: 'ignore' });
  await expect.poll(() => fetch('http://localhost:3300/ready').then((r) => r.status, () => 0), { timeout: 60_000 }).toBe(200);
};

/** Tira o 2FA da conta admin semente (a API não permite desativar para admin), para a suíte ser repetível. */
export const resetAdminTwoFactor = () =>
  execSync(
    `docker exec barberos-staging-db-1 psql -U barberos barberos -c "UPDATE users SET totp_secret=NULL, totp_pending_secret=NULL, totp_enabled_at=NULL, totp_recovery_codes=NULL, totp_last_step=NULL WHERE email='admin@barberos.dev'"`,
    { stdio: 'ignore' }
  );

/** Link recebido por e-mail (Mailpit). O worker envia a cada minuto. */
export const emailLink = async (to: string, pattern: RegExp): Promise<string> => {
  let link = '';
  await expect
    .poll(
      async () => {
        const list = await fetch(`http://localhost:8325/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) => r.json());
        for (const item of list.messages) {
          const message = await fetch(`http://localhost:8325/api/v1/message/${item.ID}`).then((r) => r.json());
          link = pattern.exec(message.Text)?.[0] ?? '';
          if (link) return true;
        }
        return false;
      },
      { timeout: 80_000, intervals: [1000] }
    )
    .toBe(true);
  return link;
};

// Respostas normais: visitante sem sessão (401) e "este atendimento já foi pago?" (404).
const EXPECTED = /^(401 .*\/auth\/refresh|404 .*\/payment\/appointment\/\d+)$/;

/** Reúne tudo que indica integração quebrada: erro JS, violação de CSP/CORS e respostas 4xx/5xx da API. */
export const watch = (page: Page) => {
  const problems: string[] = [];
  const add = (text: string) => problems.push(text);
  page.on('pageerror', (e) => add(`JS ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) add(`console ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.url().startsWith('http://localhost:3300') && r.status() >= 400 && !EXPECTED.test(`${r.status()} ${r.url()}`)) add(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return problems;
};

export const login = async (page: Page, email: string, password = SEED_PASSWORD) => {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar na Plataforma' }).click();
  await expect(page).not.toHaveURL(/\/login/);
};

export const toast = (page: Page, text: string | RegExp): Locator => page.getByText(text).first();

const base32 = (value: string) => {
  const bits = [...value.replace(/=+$/, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
};
/** Código TOTP (RFC 6238) do app autenticador. */
export const totp = (secret: string) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hmac = createHmac('sha1', base32(secret)).update(counter).digest();
  return String((hmac.readUInt32BE(hmac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};
