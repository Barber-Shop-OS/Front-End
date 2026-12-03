// Todas as rotas de cada perfil contra a API real: sem erro de JS, CSP, CORS ou resposta 4xx/5xx.
import { expect, test, type Page } from '@playwright/test';
import { login, resetAdminTwoFactor, resetRateLimits, SEED_PASSWORD, toast, totp, watch } from './support';

test.beforeAll(resetRateLimits);

const visit = async (page: Page, routes: string[]) => {
  for (const route of routes) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page, route).toHaveURL(new RegExp(`${route.replace(/[/?]/g, '\\$&')}$`));
    await expect(page.locator('body'), route).not.toContainText(/Não foi possível carregar|Algo deu errado|Página não encontrada/);
  }
};

const DASH = ['', '/agenda', '/agendamentos/novo', '/clientes', '/financeiro', '/rendimentos', '/filiais', '/filiais/nova', '/filiais/1', '/filiais/1/barbeiros', '/barbeiros', '/barbeiros/1', '/servicos', '/equipe', '/assinatura', '/configuracoes'];
const roles: [string, string | null, string[]][] = [
  ['visitante', null, ['/', '/para-barbearias', '/filiais', '/b/navalha-de-ouro', '/b/navalha-de-ouro/1', '/termos', '/privacidade', '/login', '/signup', '/cadastro-barbearia', '/recuperar-senha']],
  ['dono', 'dono.navalha@barberos.dev', DASH.map((r) => `/dashboard${r}`)],
  ['barbeiro', 'barbeiro1@barberos.dev', ['/barbeiro', '/barbeiro/agendamentos', '/barbeiro/rendimentos', '/barbeiro/clientes', '/barbeiro/folgas', '/conta']],
  ['recepção', 'recepcao@barberos.dev', ['/atendimento', '/atendimento/agenda', '/atendimento/agendamentos/novo', '/atendimento/clientes', '/atendimento/clientes/novo', '/atendimento/pagamentos']],
  ['cliente', 'cliente1@barberos.dev', ['/cliente', '/cliente/agendamentos', '/conta']],
];

for (const [name, email, routes] of roles)
  test(`rotas: ${name}`, async ({ page }) => {
    const problems = watch(page);
    if (email) await login(page, email);
    await visit(page, routes);
    expect(problems).toEqual([]);
  });

test('admin ativa o 2FA, acessa o painel e entra de novo com o código', async ({ page }) => {
  resetAdminTwoFactor();
  const problems = watch(page);
  await login(page, 'admin@barberos.dev');
  const secret = await page.evaluate(async () => {
    const opts = { method: 'POST', credentials: 'include' as const, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' } };
    const { token } = await fetch('http://localhost:3300/api/auth/refresh', opts).then((r) => r.json());
    return { token };
  });
  const api = async (path: string, body: unknown) =>
    (await fetch(`http://localhost:3300/api/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret.token}` }, body: JSON.stringify(body) })).json();
  const blocked = await fetch('http://localhost:3300/api/v1/admin/metrics', { headers: { Authorization: `Bearer ${secret.token}` } });
  expect(blocked.status).toBe(403);
  const setup = await api('/me/2fa/setup', {});
  const enabled = await api('/me/2fa/enable', { code: totp(setup.secret) });
  expect(enabled.recovery_codes.length).toBeGreaterThan(0);
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('admin@barberos.dev');
  await page.getByLabel('Senha', { exact: true }).fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Entrar na Plataforma' }).click();
  await page.getByRole('button', { name: /recuperação/i }).click();
  await page.getByLabel('Código de recuperação').fill(enabled.recovery_codes[0]);
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/admin/);
  await visit(page, ['/admin', '/admin/barbearias', '/admin/usuarios']);
  // Admin não pode desligar o 2FA.
  const off = await page.evaluate(() => fetch('http://localhost:3300/api/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).then((r) => r.json()));
  const res = await fetch('http://localhost:3300/api/v1/me/2fa/disable', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${off.token}` }, body: JSON.stringify({ password: SEED_PASSWORD, recovery_code: enabled.recovery_codes[1] }) });
  expect(res.status).toBe(409);
  expect(problems).toEqual([]);
});

test('isolamento: dono de outra barbearia não lê dados do concorrente', async () => {
  await resetRateLimits();
  const { token } = await fetch('http://localhost:3300/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'dono.bigode@barberos.dev', password: SEED_PASSWORD }) }).then((r) => r.json());
  for (const path of ['/barbershop/1/clients', '/barbershop/1/members', '/barbershop/1/subscription', '/dashboard/summary?barbershop_id=1&from=2026-11-01&to=2026-12-01', '/branch/1/invitations']) {
    const res = await fetch(`http://localhost:3300/api/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
    expect([403, 404], path).toContain(res.status);
  }
});

test('recepção registra pagamento de balcão de hoje', async ({ page }) => {
  const problems = watch(page);
  await login(page, 'recepcao@barberos.dev');
  await page.goto('/atendimento/agendamentos/novo');
  await page.getByRole('button', { name: 'Novo', exact: true }).click();
  const client = `Caixa${Date.now().toString(36)}`;
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Nome completo').fill(client);
  await modal.getByLabel('Telefone / WhatsApp').fill(`(11) 9${String(Date.now()).slice(-8, -4)}-${String(Date.now()).slice(-4)}`);
  await modal.locator('button[type=submit]').click();
  await page.getByRole('button', { name: /Corte/ }).first().click();
  const slot = page.getByRole('listbox', { name: 'Horário' }).locator('button').first();
  test.skip(!(await slot.waitFor({ timeout: 8000 }).then(() => true, () => false)), 'sem horário livre hoje');
  await slot.click();
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(toast(page, `Agendado para ${client}`)).toBeVisible();
  await page.goto('/atendimento/pagamentos');
  await page.getByRole('button', { name: new RegExp(client) }).click();
  await page.getByRole('button', { name: 'Confirmar pagamento' }).click();
  await expect(toast(page, /Pagamento de .* registrado/)).toBeVisible();
  expect(problems).toEqual([]);
});
