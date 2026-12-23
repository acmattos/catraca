import { expect, test, type Page } from '@playwright/test';

// The test environment scales the gateway delays by 0.1 and runs its own worker.
async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function signUp(page: Page, name: string) {
  const email = `${name}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('password-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL('/login');
  await logIn(page, email, 'password-123');
}

async function publishEvent(page: Page, name: string, capacity: string): Promise<string> {
  await logIn(page, 'organizer.a@catraca.test', 'organizer-a-password');
  await page.getByRole('link', { name: 'Novo evento' }).click();
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Início').fill('2030-12-01T20:00');
  await page.getByLabel('Local').fill('Porão');
  await page.getByLabel('Lotação').fill(capacity);
  await page.getByLabel('Preço').fill('100,00');
  await page.getByRole('button', { name: 'Criar rascunho' }).click();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.locator('[data-field="status"]')).toHaveText('Publicado');
  return page.url().split('/').pop()!;
}

async function buy(page: Page, eventId: string, ending: string) {
  await page.goto(`/events/${eventId}`);
  await page.getByLabel('Número do cartão').fill(`400000000000${ending}`);
  await page.getByRole('button', { name: 'Comprar' }).click();
  await expect(page).toHaveURL('/my-tickets');
}

/** The newest ticket comes first. Reloading is how the product shows a new status. */
async function expectStatus(page: Page, eventId: string, label: string) {
  await expect(async () => {
    await page.reload();
    const row = page.locator(`[data-testid="ticket"][data-event-id="${eventId}"]`).first();
    await expect(row).toContainText(label, { timeout: 100 });
  }).toPass({ timeout: 15_000 });
}

test('X02 X03 F03-C03 F03-C05 F03-C06 F03-C09 a new account buys and follows its ticket', async ({
  page,
  browser,
  baseURL,
}) => {
  const stamp = Date.now();
  const newPage = async () => (await browser.newContext({ baseURL })).newPage();
  const eventName = `Compra E2E ${stamp}`;
  const eventId = await publishEvent(page, eventName, '1');

  const buyer = await newPage();
  await signUp(buyer, `comprador-${stamp}`);
  await buy(buyer, eventId, '0002');
  await expectStatus(buyer, eventId, 'recusado');

  // The refusal freed the only seat.
  await buy(buyer, eventId, '0001');
  const rows = buyer.locator(`[data-testid="ticket"][data-event-id="${eventId}"]`);
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText(eventName);
  const code = await rows.first().getAttribute('data-code');
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  await expectStatus(buyer, eventId, 'confirmado');

  const other = await newPage();
  await signUp(other, `outro-${stamp}`);
  await other.goto(`/events/${eventId}`);
  await expect(other.getByText('Ingressos esgotados')).toBeVisible();
  await expect(other.getByRole('button', { name: 'Comprar' })).toHaveCount(0);
  await other.getByRole('link', { name: 'Meus ingressos' }).click();
  await expect(other.getByText(code!)).toHaveCount(0);
  await expect(other.getByText(eventName)).toHaveCount(0);
});
