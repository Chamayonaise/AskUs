import { expect, test, type Page } from '@playwright/test'

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321'

async function devLogin(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
}

test('un visiteur non connecté est envoyé sur la page de connexion', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login\?next=%2F$/)
  await expect(page.getByRole('button', { name: 'Se connecter avec Google' })).toBeVisible()
})

test('connexion, session conservée au rechargement, puis déconnexion', async ({ page }) => {
  await page.goto('/login')
  await devLogin(page, 'Bastien')

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText('Question du jour')).toBeVisible()
  await expect(page.getByRole('banner').getByLabel('Bastien')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Question du jour')).toBeVisible()

  await page.getByRole('banner').getByRole('link', { name: 'Réglages' }).click()
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible()
  await page.getByRole('button', { name: 'Se déconnecter' }).click()
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('button', { name: 'Se connecter avec Google' })).toBeVisible()
})

test('après connexion, on revient sur la page demandée au départ', async ({ page }) => {
  await page.goto('/une-page-precise?x=1')
  await expect(page).toHaveURL(/\/login\?next=/)
  await devLogin(page, 'Chloé')
  await expect(page).toHaveURL(/\/une-page-precise\?x=1$/)
})

test('le serveur d’auth refuse l’inscription d’un email hors liste blanche', async ({
  request,
}) => {
  const response = await request.post(`${SUPABASE_URL}/auth/v1/signup`, {
    headers: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '' },
    data: { email: `intrus-${Date.now()}@exemple.com`, password: 'motdepasse123' },
  })
  expect(response.status()).toBe(403)
  expect(await response.text()).toContain('pas invitée')
})
