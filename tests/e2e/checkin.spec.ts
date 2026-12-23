import { expect, test, type Page } from '@playwright/test';

// The test environment scales the gateway delays by 0.1 and runs its own worker.
async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function publishEvent(page: Page, name: string): Promise<string> {
  await page.goto('/organizer/events/new');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Início').fill('2030-12-01T20:00');
  await page.getByLabel('Local').fill('Porão');
  await page.getByLabel('Lotação').fill('3');
  await page.getByLabel('Preço').fill('100,00');
  await page.getByRole('button', { name: 'Criar rascunho' }).click();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.locator('[data-field="status"]')).toHaveText('Publicado');
  return page.url().split('/').pop()!;
}

/** Returns the code of the new ticket, as shown in "Meus ingressos". */
async function buy(page: Page, eventId: string, ending: string): Promise<string> {
  await page.goto(`/events/${eventId}`);
  await page.getByLabel('Número do cartão').fill(`400000000000${ending}`);
  await page.getByRole('button', { name: 'Comprar' }).click();
  await expect(page).toHaveURL('/my-tickets');
  const row = page.locator(`[data-testid="ticket"][data-event-id="${eventId}"]`).first();
  return (await row.getAttribute('data-code'))!;
}

const ticket = (page: Page, code: string) =>
  page.locator(`[data-testid="ticket"][data-code="${code}"]`);

async function checkIn(page: Page, code: string, message: string) {
  await page.getByLabel('Código do ingresso').fill(code);
  await page.getByRole('button', { name: 'Fazer check-in' }).click();
  await expect(page.getByTestId('checkin-result')).toHaveCount(1);
  await expect(page.getByTestId('checkin-result')).toHaveText(message);
}

test('X07 F05-C01 F05-C02 F05-C03 F05-C04 a bought ticket is checked in at the door', async ({
  page: organizer,
  browser,
  baseURL,
}) => {
  const stamp = Date.now();
  await logIn(organizer, 'organizer.a@catraca.test', 'organizer-a-password');
  await expect(organizer).toHaveURL('/organizer');
  const otherId = await publishEvent(organizer, `Outra porta ${stamp}`);
  const eventId = await publishEvent(organizer, `Porta ${stamp}`);

  const buyer = await (await browser.newContext({ baseURL })).newPage();
  await logIn(buyer, 'participant@catraca.test', 'participant-password');
  await expect(buyer).toHaveURL('/account');
  const elsewhere = await buy(buyer, otherId, '0001');
  // The slow card: still pending when the organizer tries it right away.
  const code = await buy(buyer, eventId, '0003');

  await checkIn(organizer, code, 'Ingresso não confirmado');

  await expect(async () => {
    await buyer.reload();
    await expect(ticket(buyer, code)).toContainText('confirmado', { timeout: 100 });
  }).toPass({ timeout: 15_000 });

  await checkIn(organizer, ` ${code.toLowerCase()} `, 'Entrada liberada');
  await checkIn(organizer, code, 'Ingresso já utilizado');
  await checkIn(organizer, elsewhere, 'Ingresso inválido para este evento');

  await buyer.reload();
  await expect(ticket(buyer, code)).toHaveAttribute('data-status', 'confirmed');
});
