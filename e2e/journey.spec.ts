// Jornada completa de uma barbearia nova, só pela interface.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { emailLink, login, resetRateLimits, toast, watch } from './support';

test.describe.configure({ mode: 'serial' });

const run = Date.now().toString(36);
const slug = `e2e-${run}`;
const owner = `dono-${run}@e2e.test`;
const barber = `barbeiro-${run}@e2e.test`;
const customer = `cliente-${run}@e2e.test`;
const PASSWORD = 'Navalha#2026forte';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let ownerPage: Page;
let customerPage: Page;
let barberPage: Page;
const problems: Record<string, string[]> = {};

const open = async (browser: Browser, name: string) => {
  const page = await (await browser.newContext()).newPage();
  problems[name] = watch(page);
  return page;
};

/** Dia útil daqui a 3+ dias (fora da janela de 24 h), yyyy-mm-dd. */
const day = (() => {
  const d = new Date(Date.now() + 3 * 86_400_000);
  if (d.getDay() === 0) d.setDate(d.getDate() + 1);
  return d;
})();
const isoDay = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
const pickDay = async (page: Page) => {
  if (day.getMonth() !== new Date().getMonth()) await page.getByRole('button', { name: 'Próximo mês' }).click();
  await page.locator('button[aria-pressed].aspect-square:not(.invisible)').filter({ hasText: new RegExp(`^${day.getDate()}$`) }).click();
};

test.beforeAll(async ({ browser }) => {
  await resetRateLimits();
  ownerPage = await open(browser, 'dono');
  customerPage = await open(browser, 'cliente');
  barberPage = await open(browser, 'barbeiro');
});
test.afterEach(() => expect(problems).toEqual({ dono: [], cliente: [], barbeiro: [] }));

test('dono se cadastra e confirma o e-mail', async () => {
  const p = ownerPage;
  await p.goto('/cadastro-barbearia');
  await p.getByLabel('Nome da barbearia').fill(`E2E ${run}`);
  await p.getByLabel('Endereço da sua página').fill(slug);
  await p.getByLabel('Seu nome').fill('Dona Teste');
  await p.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await p.getByLabel('E-mail').fill(owner);
  await p.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await p.getByRole('checkbox').check();
  await p.getByRole('button', { name: 'Começar teste grátis' }).click();
  await expect(p).toHaveURL(/\/dashboard/);
  await p.goto(await emailLink(owner, /http:\/\/localhost:4300\/verify-email\?token=\S+/));
  await expect(p.getByText('E-mail confirmado!')).toBeVisible();
});

test('dono cria filial, serviço e envia o logo', async () => {
  const p = ownerPage;
  await p.goto('/dashboard/filiais/nova');
  await p.getByLabel('Nome da filial').fill('Matriz');
  await p.getByLabel('CEP').fill('01310-100');
  await p.getByLabel('Rua').fill('Avenida Paulista');
  await p.getByLabel('Número').fill('1000');
  await p.getByLabel('Cidade').fill('São Paulo');
  await p.getByLabel('UF').selectOption('SP');
  await p.locator('button[type=submit]').click();
  await expect(toast(p, 'Filial criada.')).toBeVisible();
  await p.goto('/dashboard/servicos');
  await p.getByRole('button', { name: /serviço/i }).first().click();
  const modal = p.getByRole('dialog');
  await modal.getByLabel('Nome').fill('Corte E2E');
  await modal.getByLabel('Descrição').fill('Corte completo');
  await modal.getByLabel('Preço (R$)').fill('45,90');
  await modal.getByLabel('Duração (min)').fill('30');
  await modal.getByRole('button').last().click();
  await expect(toast(p, 'Serviço criado.')).toBeVisible();
  await expect(p.getByText(/45,90/).first()).toBeVisible();

  await p.goto('/dashboard/configuracoes');
  await p.locator('input[type=file]').last().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect(toast(p, 'Imagem atualizada.')).toBeVisible();
  const logo = p.getByAltText(`Logo de E2E ${run}`);
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
});

test('barbeiro aceita o convite recebido por e-mail', async () => {
  const p = ownerPage;
  await p.goto('/dashboard/barbeiros');
  await p.getByRole('button', { name: /adicionar|novo/i }).first().click();
  const modal = p.getByRole('dialog');
  const branch = modal.getByLabel('Filial');
  if (!(await branch.inputValue())) await branch.selectOption({ label: 'Matriz' });
  await modal.getByLabel('E-mail do barbeiro').fill(barber);
  await modal.getByLabel('Nome de exibição').fill('Barba Ruiva');
  await modal.getByRole('button').last().click();
  await expect(toast(p, /Convite enviado/)).toBeVisible();

  const b = barberPage;
  await b.goto(await emailLink(barber, /http:\/\/localhost:4300\/convite\/[\w-]+/));
  await b.getByLabel('Seu nome').fill('Barba Ruiva');
  await b.getByLabel('Crie uma senha').fill(PASSWORD);
  await b.getByRole('button', { name: 'Criar conta e aceitar' }).click();
  await expect(b).toHaveURL(/\/barbeiro/);
});

test('cliente agenda pela página pública, criando a conta no fim', async () => {
  const p = customerPage;
  await p.goto(`/b/${slug}/agendar`);
  await p.getByRole('button', { name: /Corte E2E/ }).click();
  await p.getByRole('button', { name: /Barba Ruiva|Sem preferência/ }).first().click();
  await pickDay(p);
  await p.getByRole('button', { name: '10:00', exact: true }).click();
  await p.getByRole('button', { name: 'Continuar' }).click();
  await p.getByRole('button', { name: 'Entrar e confirmar' }).click();
  await p.getByRole('link', { name: 'Criar conta' }).click();
  await p.getByLabel('Nome completo').fill('Cliente Teste');
  await p.getByLabel('E-mail').fill(customer);
  await p.getByLabel('Senha', { exact: true }).fill(PASSWORD);
  await p.getByRole('checkbox').check();
  await p.getByRole('button', { name: 'Criar Conta' }).click();
  await p.getByLabel('Celular com DDD').fill('(11) 97777-6666');
  await p.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(p.getByRole('heading', { name: 'Agendamento confirmado!' })).toBeVisible();
  await emailLink(customer, /Corte E2E/);
});

test('cliente remarca; o horário antigo volta a ficar livre', async () => {
  const p = customerPage;
  await p.getByRole('link', { name: 'Ver meu agendamento' }).click();
  await p.getByRole('button', { name: 'Reagendar horário' }).click();
  const modal = p.getByRole('dialog');
  await modal.getByRole('listbox', { name: 'Dia' }).getByRole('option').nth(0).waitFor();
  const days = modal.getByRole('listbox', { name: 'Dia' }).getByRole('option');
  for (let i = 4; i < 8; i += 1) {
    await days.nth(i).click();
    const free = modal.getByRole('listbox', { name: 'Horário' }).getByRole('option', { name: '11:00' });
    if (await free.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      await free.click();
      break;
    }
  }
  await modal.getByRole('button', { name: /Confirmar 11:00/ }).click();
  await expect(toast(p, /remarcado para/)).toBeVisible();
  await p.goto(`/b/${slug}/agendar`);
  await p.getByRole('button', { name: /Corte E2E/ }).click();
  await p.getByRole('button', { name: /Sem preferência/ }).click();
  await pickDay(p);
  await expect(p.getByRole('button', { name: '10:00', exact: true })).toBeVisible();
});

test('sessão sobrevive à recarga e o cliente cancela', async () => {
  const p = customerPage;
  await p.goto('/cliente/agendamentos');
  await p.reload();
  await expect(p.getByText('Corte E2E').first()).toBeVisible();
  const id = await p.locator('a[href^="/cliente/agendamentos/"]').first().getAttribute('href');
  await p.goto(id!);
  await p.getByRole('button', { name: 'Cancelar agendamento' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Cancelar agendamento' }).click();
  await expect(toast(p, 'Agendamento cancelado.')).toBeVisible();
});

test('dono agenda no balcão e barbeiro vê o atendimento', async () => {
  const p = ownerPage;
  await p.goto('/dashboard/agendamentos/novo');
  await p.getByRole('button', { name: 'Novo', exact: true }).click();
  const modal = p.getByRole('dialog');
  await modal.getByLabel('Nome completo').fill('Seu Balcão');
  await modal.getByLabel('Telefone / WhatsApp').fill('(11) 96666-5555');
  await modal.locator('button[type=submit]').click();
  await p.getByRole('button', { name: /Corte E2E/ }).click();
  await p.getByRole('listbox', { name: 'Dia' }).locator('button').nth(3).waitFor();
  const days = p.getByRole('listbox', { name: 'Dia' }).locator('button');
  for (let i = 3; i < 6; i += 1) {
    await days.nth(i).click();
    const slot = p.getByRole('listbox', { name: 'Horário' }).locator('button').first();
    if (await slot.waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      await slot.click();
      break;
    }
  }
  await p.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(toast(p, /Agendado para Seu/)).toBeVisible();
  await barberPage.goto('/barbeiro/agendamentos');
  // O horário escolhido está nos próximos dias: avança na agenda do barbeiro até achar.
  const found = barberPage.getByText('Seu Balcão').first();
  for (let i = 1; i <= 7 && !(await found.isVisible()); i += 1) {
    const d = new Date(Date.now() + i * 86_400_000);
    if (d.getDay() === 0 || i === 1) await barberPage.goto('/barbeiro/agendamentos');
    const cell = barberPage.locator('button[aria-pressed]').filter({ hasText: new RegExp(`${String(d.getDate()).padStart(2, '0')}$`) });
    if (!(await cell.waitFor({ timeout: 2000 }).then(() => true, () => false))) await barberPage.getByRole('button', { name: 'Próxima semana' }).click();
    await cell.click();
    await found.waitFor({ timeout: 2500 }).catch(() => {});
  }
  await expect(found).toBeVisible();
});

test('barbeiro cria um bloqueio e o horário some da página pública', async () => {
  const b = barberPage;
  await b.goto('/barbeiro/folgas');
  await b.getByRole('button', { name: 'Novo bloqueio' }).click();
  const far = new Date(day);
  far.setDate(far.getDate() + 14);
  const iso = `${far.getFullYear()}-${String(far.getMonth() + 1).padStart(2, '0')}-${String(far.getDate()).padStart(2, '0')}`;
  const modal = b.getByRole('dialog');
  await modal.getByLabel('De', { exact: true }).fill(iso);
  await modal.getByLabel('Até', { exact: true }).fill(iso);
  await modal.getByRole('button', { name: 'Bloquear' }).click();
  await expect(toast(b, 'Bloqueio criado.')).toBeVisible();
  const shop = await fetch(`http://localhost:3300/api/v1/barbershop/slug/${slug}`).then((r) => r.json());
  const slots = async (date: string) =>
    JSON.stringify(await fetch(`http://localhost:3300/api/v1/availability?branch_id=${shop.branches[0].id}&service_id=${shop.services[0].id}&date=${date}`).then((r) => r.json()));
  expect(await slots(isoDay)).toContain('start_at');
  expect(await slots(iso)).not.toContain('"start_at"');
});

test('dono assina um plano: checkout, pagamento, webhook e ativação', async () => {
  const p = ownerPage;
  await p.goto('/dashboard/assinatura');
  await p.getByRole('link', { name: /Assinar Profissional/ }).click();
  await p.getByLabel('CPF ou CNPJ').fill('529.982.247-25');
  await p.getByRole('button', { name: 'Ir para o pagamento' }).click();
  await p.getByRole('button', { name: 'Pagar (simulado)' }).click();
  await expect(p.getByText('Pagamento em processamento')).toBeVisible();
  await expect(async () => {
    await p.goto('/dashboard/assinatura');
    await expect(p.getByRole('button', { name: 'Plano atual' })).toBeVisible({ timeout: 4000 });
    await expect(p.getByRole('button', { name: /Trocar para Rede/ })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 80_000 });
});

test('cliente recupera a senha por e-mail e a antiga deixa de valer', async ({ browser }) => {
  await resetRateLimits();
  const page = await (await browser.newContext()).newPage();
  await page.goto('/recuperar-senha');
  await page.getByLabel('E-mail registrado').fill(customer);
  await page.getByRole('button', { name: 'Enviar link de recuperação' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await emailLink(customer, /http:\/\/localhost:4300\/\S*recuperar-senha\S*token=\S+/));
  await page.getByLabel('Nova senha', { exact: true }).fill(`${PASSWORD}X`);
  await page.getByLabel('Confirme a nova senha').fill(`${PASSWORD}X`);
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByText('Senha redefinida!')).toBeVisible();
  await login(page, customer, `${PASSWORD}X`);
  await expect(page).toHaveURL(/\/cliente/);
  const old = await fetch('http://localhost:3300/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: customer, password: PASSWORD }) });
  expect(old.status).toBe(401);
});
