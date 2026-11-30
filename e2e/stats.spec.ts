import { expect, test } from '@playwright/test'

// Question du seed (J-3) : Bastien y a voté, Farid l'a remportée (3 votes sur 4).
const PAST = /inviter des inconnus/

test('profil d’un membre et ses statistiques, depuis les résultats', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Bastien', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Historique' })
    .click()
  await page.getByRole('link', { name: PAST }).click()

  await page
    .getByRole('region', { name: 'Résultats' })
    .getByRole('link', { name: 'Profil de Farid' })
    .click()

  await expect(page).toHaveURL(/\/membre\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Farid', level: 1 })).toBeVisible()
  // Sur les questions où Bastien a voté : J-3 (Farid seul) et J-1 (binôme Emma + Farid).
  const victories = page.locator('article', {
    has: page.getByRole('heading', { name: 'Victoires' }),
  })
  await expect(victories).toContainText('2')
  const fan = page.locator('article', { has: page.getByRole('heading', { name: 'Fan n°1' }) })
  await expect(fan).toContainText('Bastien')
  await expect(page.getByRole('heading', { name: 'Questions remportées' })).toBeVisible()

  await fan.getByRole('link', { name: 'Profil de Bastien' }).click()
  await expect(page.getByRole('heading', { name: 'Bastien', level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: /Modifier mon profil/ })).toBeVisible()
})
