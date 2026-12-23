import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// Real HTTP against the running application. The test environment scales the gateway
// delays by 0.1 and runs its own worker; the official timings are those of the contract,
// measured on `npm run up`.
const headers = { 'x-api-key': 'catraca-demo-partner-key' };

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function organizerLogIn(page: Page) {
  await logIn(page, 'organizer.a@catraca.test', 'organizer-a-password');
  await expect(page).toHaveURL('/organizer');
}

/** Leaves the page on the management of the new event. */
async function publishEvent(page: Page, name: string, capacity: string, price: string) {
  await page.goto('/organizer/events/new');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Início').fill('2030-12-01T20:00');
  await page.getByLabel('Local').fill('Porão');
  await page.getByLabel('Lotação').fill(capacity);
  await page.getByLabel('Preço').fill(price);
  await page.getByRole('button', { name: 'Criar rascunho' }).click();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.locator('[data-field="status"]')).toHaveText('Publicado');
  return page.url().split('/').pop()!;
}

async function edit(page: Page, eventId: string, capacity: string, price: string) {
  await page.goto(`/organizer/events/${eventId}`);
  await page.getByLabel('Lotação').fill(capacity);
  await page.getByLabel('Preço').fill(price);
  await page.getByRole('button', { name: 'Salvar' }).click();
}

/** confirmed, pending, checkins, available, revenue, refunded. */
const METRICS = ['confirmed', 'pending', 'checkins', 'available', 'revenue', 'refunded'];

async function expectDashboard(page: Page, values: string[]) {
  await expect(page.locator('[data-testid="dashboard"] [data-metric]')).toHaveCount(6);
  for (const [i, metric] of METRICS.entries()) {
    await expect(page.locator(`[data-metric="${metric}"]`)).toHaveText(values[i]!);
  }
}

async function checkIn(page: Page, code: string, message: string) {
  await page.getByLabel('Código do ingresso').fill(code);
  await page.getByRole('button', { name: 'Fazer check-in' }).click();
  await expect(page.getByTestId('checkin-result')).toHaveText(message);
}

async function apiBuy(
  request: APIRequestContext,
  eventId: string,
  buyerEmail: string,
  ending: string,
) {
  const response = await request.post(`/api/partner/events/${eventId}/purchases`, {
    headers,
    data: { buyerEmail, cardNumber: `400000000000${ending}` },
  });
  return { status: response.status(), body: await response.json() };
}

async function apiTicket(request: APIRequestContext, ticketId: string) {
  const response = await request.get(`/api/partner/tickets/${ticketId}`, { headers });
  return response.json();
}

async function waitForStatus(request: APIRequestContext, ticketId: string, status: string) {
  await expect
    .poll(async () => (await apiTicket(request, ticketId)).status, { timeout: 15_000 })
    .toBe(status);
}

test('X17 an API sale is confirmed, checked in and shown on the dashboard', async ({
  page,
  request,
}) => {
  await organizerLogIn(page);
  const eventId = await publishEvent(page, `X17 ${Date.now()}`, '3', '10,00');

  const sale = await apiBuy(request, eventId, 'x17@example.com', '0001');
  expect(sale.status).toBe(202);
  const { ticketId, code } = sale.body;
  await waitForStatus(request, ticketId, 'confirmed');
  expect(await apiTicket(request, ticketId)).toMatchObject({
    status: 'confirmed',
    checkedIn: false,
  });
  await page.reload();
  await expectDashboard(page, ['1', '0', '0', '2', 'R$ 10,00', '0']);

  await checkIn(page, code, 'Entrada liberada');

  expect(await apiTicket(request, ticketId)).toMatchObject({
    status: 'confirmed',
    checkedIn: true,
  });
  await expectDashboard(page, ['1', '0', '1', '2', 'R$ 10,00', '0']);
});

test('F06-C03 F06-C04 scenario E1 on the dashboard, then the door', async ({
  page,
  request,
  browser,
  baseURL,
}) => {
  const stamp = Date.now();
  await organizerLogIn(page);
  const eventId = await publishEvent(page, `E1 ${stamp}`, '2', '100,00');

  const buyer = await (await browser.newContext({ baseURL })).newPage();
  await logIn(buyer, 'participant@catraca.test', 'participant-password');
  await expect(buyer).toHaveURL('/account');
  await buyer.goto(`/events/${eventId}`);
  await buyer.getByLabel('Número do cartão').fill('4000000000000001');
  await buyer.getByRole('button', { name: 'Comprar' }).click();
  await expect(buyer).toHaveURL('/my-tickets');
  const webCode = (await buyer
    .locator(`[data-testid="ticket"][data-event-id="${eventId}"]`)
    .getAttribute('data-code'))!;

  const t2 = await apiBuy(request, eventId, `t2-${stamp}@example.com`, '0004');
  expect(t2.status).toBe(202);
  expect((await apiBuy(request, eventId, `x-${stamp}@example.com`, '0001')).status).toBe(409);
  await waitForStatus(request, t2.body.ticketId, 'declined');

  const t3 = await apiBuy(request, eventId, `t3-${stamp}@example.com`, '0001');
  expect(t3.status).toBe(202);
  await waitForStatus(request, t3.body.ticketId, 'confirmed');

  await edit(page, eventId, '1', '100,00');
  await expect(
    page.getByText('A lotação não pode ficar menor que as vagas ocupadas'),
  ).toBeVisible();
  await edit(page, eventId, '3', '150,00');
  await expect(page.locator('[data-metric="available"]')).toHaveText('1');

  const t4 = await apiBuy(request, eventId, `t4-${stamp}@example.com`, '0001');
  expect(t4.status).toBe(202);
  await waitForStatus(request, t4.body.ticketId, 'confirmed');

  await page.goto(`/organizer/events/${eventId}`);
  await expectDashboard(page, ['3', '0', '0', '0', 'R$ 350,00', '0']);

  const afterEntry = ['3', '0', '1', '0', 'R$ 350,00', '0'];
  await checkIn(page, webCode, 'Entrada liberada');
  await expectDashboard(page, afterEntry);
  await checkIn(page, webCode, 'Ingresso já utilizado');
  await checkIn(page, t2.body.code, 'Ingresso não confirmado');
  await checkIn(page, 'ZZZZZZZZ', 'Ingresso inválido para este evento');
  await expectDashboard(page, afterEntry);
});

test('F06-C05 the dashboard of two bursts of 30 purchases shows 5 confirmed', async ({
  page,
  request,
}) => {
  await organizerLogIn(page);
  for (const round of ['E4', 'E5']) {
    const eventId = await publishEvent(page, `${round} ${Date.now()}`, '5', '10,00');
    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        apiBuy(request, eventId, `carga${i}-${round}@example.com`, '0001'),
      ),
    );
    expect(answers.filter((answer) => answer.status === 202)).toHaveLength(5);
    expect(answers.filter((answer) => answer.status === 409)).toHaveLength(25);

    await expect(async () => {
      await page.reload();
      await expect(page.locator('[data-metric="confirmed"]')).toHaveText('5', { timeout: 100 });
    }).toPass({ timeout: 10_000 });
    await expectDashboard(page, ['5', '0', '0', '0', 'R$ 50,00', '0']);
  }
});
