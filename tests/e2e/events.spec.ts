import { expect, test, type Page } from '@playwright/test';

async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('X01 F02-C01 F02-C04 F02-C05 an organizer creates, edits and publishes', async ({
  page,
  browser,
  baseURL,
}) => {
  const name = `Show E2E ${Date.now()}`;
  const visitor = await (await browser.newContext({ baseURL })).newPage();

  await logIn(page, 'organizer.a@catraca.test', 'organizer-a-password');
  await page.getByRole('link', { name: 'Novo evento' }).click();
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Início').fill('2030-12-01T20:00');
  await page.getByLabel('Local').fill('Porão');
  await page.getByLabel('Lotação').fill('2');
  await page.getByLabel('Preço').fill('100,00');
  await page.getByRole('button', { name: 'Criar rascunho' }).click();
  await expect(page).toHaveURL(/\/organizer\/events\/evt_[a-z0-9]{12}$/);
  const managementUrl = page.url();
  await expect(page.locator('[data-field="status"]')).toHaveText('Rascunho');

  await visitor.goto('/');
  await expect(visitor.getByRole('link', { name })).toHaveCount(0);

  await page.getByLabel('Local').fill('Sala 2');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByTestId('edit-form').getByLabel('Local')).toHaveValue('Sala 2');
  await page.getByRole('button', { name: 'Publicar' }).click();
  await expect(page.locator('[data-field="status"]')).toHaveText('Publicado');

  await visitor.goto('/');
  await visitor.getByRole('link', { name }).click();
  await expect(visitor.getByRole('heading', { name })).toBeVisible();
  await expect(visitor.getByText('R$ 100,00')).toBeVisible();

  await visitor.goto(managementUrl);
  await expect(visitor).toHaveURL('/login');
  await logIn(visitor, 'organizer.b@catraca.test', 'organizer-b-password');
  await expect(visitor.getByRole('link', { name })).toHaveCount(0);
  const response = await visitor.goto(managementUrl);
  expect(response?.status()).toBe(404);
  await expect(visitor.getByText(name)).toHaveCount(0);
});
