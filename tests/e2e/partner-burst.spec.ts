import { expect, test, type APIRequestContext } from '@playwright/test';

// Real HTTP against the running application. The test environment scales the gateway
// delays by 0.1, so this proves the counts and that the payments complete; the official
// timing of F04-V09 is measured on `npm run up`, with the real delays.
const headers = { 'x-api-key': 'catraca-demo-partner-key' };

async function publishEvent(request: APIRequestContext, name: string): Promise<string> {
  const created = await request.post('/organizer/events', {
    form: { name, startsAt: '2030-12-01T20:00', location: 'Porão', capacity: '5', price: '10,00' },
    maxRedirects: 0,
  });
  const id = created.headers()['location']!.split('/').pop()!;
  const published = await request.post(`/organizer/events/${id}/publish`, { maxRedirects: 0 });
  expect(published.status()).toBe(303);
  return id;
}

test('F04-C09 two bursts of 30 purchases each sell and confirm exactly 5', async ({ request }) => {
  await request.post('/login', {
    form: { email: 'organizer.a@catraca.test', password: 'organizer-a-password' },
  });

  for (const round of [1, 2]) {
    const eventId = await publishEvent(request, `Rajada ${round} ${Date.now()}`);
    const start = Date.now();
    const answers = await Promise.all(
      Array.from({ length: 30 }, async (_, i) => {
        const response = await request.post(`/api/partner/events/${eventId}/purchases`, {
          headers,
          data: { buyerEmail: `load${i}-${round}@example.com`, cardNumber: '4000000000000001' },
        });
        const body = await response.json();
        return { status: response.status(), body, ms: Date.now() - start };
      }),
    );
    const burstEnd = Date.now();

    const accepted = answers.filter((answer) => answer.status === 202);
    const refused = answers.filter((answer) => answer.status === 409);
    expect(accepted).toHaveLength(5);
    expect(refused).toHaveLength(25);
    for (const answer of accepted) expect(answer.body.status).toBe('pending');
    for (const answer of refused) expect(answer.body).toEqual({ error: 'sold_out' });

    await expect(async () => {
      for (const { body } of accepted) {
        const ticket = await request.get(`/api/partner/tickets/${body.ticketId}`, { headers });
        expect((await ticket.json()).status).toBe('confirmed');
      }
    }).toPass({ timeout: 10_000, intervals: [100] });

    console.log(
      `round ${round}: 202=${accepted.length} 409=${refused.length} ` +
        `slowest answer ${Math.max(...answers.map((answer) => answer.ms))}ms, ` +
        `all confirmed ${Date.now() - burstEnd}ms after the burst (delays scaled by 0.1)`,
    );
  }
});
