import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// Steps 12 to 14 of the evaluator flow over real HTTP. The test environment scales the
// gateway delays by 0.1, so "30 seconds" is 3 and "45 seconds" is 4.5 here; the official
// timings are those of the contract, measured on `npm run up`.
const headers = { 'x-api-key': 'catraca-demo-partner-key' };
const SCALE = 0.1;

async function organizerLogIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('organizer.a@catraca.test');
  await page.getByLabel('Senha').fill('organizer-a-password');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL('/organizer');
}

async function publishEvent(page: Page, name: string): Promise<string> {
  await page.goto('/organizer/events/new');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Início').fill('2030-12-01T20:00');
  await page.getByLabel('Local').fill('Porão');
  await page.getByLabel('Lotação').fill('5');
  await page.getByLabel('Preço').fill('50,00');
  await page.getByRole('button', { name: 'Criar rascunho' }).click();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.locator('[data-field="status"]')).toHaveText('Publicado');
  return page.url().split('/').pop()!;
}

async function apiBuy(request: APIRequestContext, eventId: string, ending: string) {
  const response = await request.post(`/api/partner/events/${eventId}/purchases`, {
    headers,
    data: { buyerEmail: `e3-${ending}@example.com`, cardNumber: `400000000000${ending}` },
  });
  return { status: response.status(), body: await response.json() };
}

async function apiStatus(request: APIRequestContext, ticketId: string): Promise<string> {
  const response = await request.get(`/api/partner/tickets/${ticketId}`, { headers });
  return (await response.json()).status;
}

async function checkIn(page: Page, code: string, message: string) {
  await page.getByLabel('Código do ingresso').fill(code);
  await page.getByRole('button', { name: 'Fazer check-in' }).click();
  await expect(page.getByTestId('checkin-result')).toHaveCount(1);
  await expect(page.getByTestId('checkin-result')).toHaveText(message);
}

async function expectCancelledDashboard(page: Page) {
  const values = { confirmed: '0', pending: '0', checkins: '0', available: '0', refunded: '1' };
  for (const [metric, value] of Object.entries({ ...values, revenue: 'R$ 0,00' })) {
    await expect(page.locator(`[data-metric="${metric}"]`)).toHaveText(value);
  }
}

for (const [slow, answer] of [
  ['0003', 'approval'],
  ['0004', 'refusal'],
] as const) {
  test(`X12 X13 X14 X15 X16 F07-C05 F07-C06 E3 with a late ${answer}`, async ({
    page,
    request,
    browser,
    baseURL,
  }) => {
    await organizerLogIn(page);
    const name = `E3 ${answer} ${Date.now()}`;
    const eventId = await publishEvent(page, name);
    const manage = `/organizer/events/${eventId}`;

    const bought = Date.now();
    const t5 = await apiBuy(request, eventId, slow);
    const t6 = await apiBuy(request, eventId, '0001');
    expect([t5.status, t6.status]).toEqual([202, 202]);

    // Two pages left open before the cancellation still have the check-in field.
    const openPage = async () => {
      const stale = await page.context().newPage();
      await stale.goto(manage);
      await expect(stale.getByTestId('checkin-form')).toBeVisible();
      return stale;
    };
    const stale = [await openPage(), await openPage()] as const;

    await expect
      .poll(() => apiStatus(request, t6.body.ticketId), { intervals: [100] })
      .toBe('confirmed');
    await page.getByRole('button', { name: 'Cancelar evento' }).click();
    await expect(page.locator('[data-field="status"]')).toHaveText('Cancelado');
    // Cancelled while the slow answer was still to come.
    expect(Date.now() - bought).toBeLessThan(30_000 * SCALE);

    expect(await apiStatus(request, t5.body.ticketId)).toBe('cancelled');
    expect(await apiStatus(request, t6.body.ticketId)).toBe('refunded');
    const listing = await request.get('/api/partner/events', { headers });
    expect(await listing.text()).not.toContain(eventId);
    expect(await apiBuy(request, eventId, '0001')).toEqual({
      status: 404,
      body: { error: 'event_not_available' },
    });
    const visitor = await (await browser.newContext({ baseURL })).newPage();
    await visitor.goto('/');
    await expect(visitor.getByText(name)).toHaveCount(0);
    for (const form of ['edit-form', 'publish-form', 'cancel-form', 'checkin-form']) {
      await expect(page.getByTestId(form)).toHaveCount(0);
    }
    await expect(page.getByTestId('checkin-result')).toHaveText('Evento cancelado');

    // Past the time of the slow answer: "45 seconds" after its purchase.
    await page.waitForTimeout(Math.max(0, 45_000 * SCALE - (Date.now() - bought)));
    expect(await apiStatus(request, t5.body.ticketId)).toBe('cancelled');
    await page.reload();
    await expectCancelledDashboard(page);

    // Where the field is still there, the order of R10 decides.
    await checkIn(stale[0], t6.body.code, 'Evento cancelado');
    await checkIn(stale[1], 'ZZZZZZZZ', 'Ingresso inválido para este evento');
    await expectCancelledDashboard(stale[1]);
  });
}
