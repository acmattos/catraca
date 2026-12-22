import { expect, test, type Page } from '@playwright/test';

// Seed accounts, as documented in the README.
async function logIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('F01-C01 F01-C04 a visitor signs up, logs in and logs out', async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Nome').fill('Pessoa E2E');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill('e2e-password');
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL('/login');

  await logIn(page, email, 'e2e-password');
  await expect(page).toHaveURL('/account');
  await expect(page.locator('[data-field="role"]')).toHaveText('participant');

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/account');
  await expect(page).toHaveURL('/login');
});

test('F01-C03 wrong credentials show the message and open no session', async ({ page, context }) => {
  await logIn(page, 'participant@catraca.test', 'wrong');
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos');
  expect(await context.cookies()).toEqual([]);
});

test('F01-C06 F01-C07 an organizer reaches the organizer area', async ({ page }) => {
  for (const id of ['a', 'b']) {
    await logIn(page, `organizer.${id}@catraca.test`, `organizer-${id}-password`);
    await expect(page).toHaveURL('/organizer');
    await expect(page.getByRole('heading', { name: 'Área do organizador' })).toBeVisible();
  }
});

test('F01-C07 participant and visitor are kept out, even by direct URL', async ({ page }) => {
  await page.goto('/organizer');
  await expect(page).toHaveURL('/login');

  await logIn(page, 'participant@catraca.test', 'participant-password');
  await expect(page).toHaveURL('/account');
  const response = await page.goto('/organizer');
  expect(response?.status()).toBe(403);
});
