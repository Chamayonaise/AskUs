import { expect, test, type Page } from '@playwright/test'

// Les tests de ce fichier partagent la question du jour préparée par global-setup.ts.
test.describe.configure({ mode: 'serial' })

const QUESTION = /gagner ce test/

async function loginAs(page: Page, name: string) {
  await page.goto('/login')
  await page.getByRole('button', { name, exact: true }).click()
  await expect(page.getByRole('heading', { name: QUESTION })).toBeVisible()
}

test('avant de voter, on voit la question et son auteur mais aucun résultat', async ({ page }) => {
  await loginAs(page, 'Bastien')
  await expect(page.getByText('Question de')).toContainText('Emma')
  await expect(page.getByRole('region', { name: 'Voter' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Résultats' })).toHaveCount(0)
})

test('vote puis résultats, mis à jour en direct quand un autre membre vote', async ({
  browser,
}) => {
  const alice = await (await browser.newContext()).newPage()
  const bastien = await (await browser.newContext()).newPage()

  await loginAs(alice, 'Alice (admin)')
  await alice.getByRole('button', { name: 'Driss' }).click()
  await alice.getByRole('button', { name: 'Voter pour Driss' }).click()

  const results = alice.getByRole('region', { name: 'Résultats' })
  await expect(results.getByText('1 vote', { exact: true })).toBeVisible()
  await expect(results.getByRole('listitem').first()).toContainText('ton vote')

  // Bastien vote dans un autre navigateur : la page d'Alice se met à jour sans rechargement.
  await loginAs(bastien, 'Bastien')
  await bastien.getByRole('button', { name: 'Driss' }).click()
  await bastien.getByRole('button', { name: 'Voter pour Driss' }).click()
  await expect(
    bastien.getByRole('region', { name: 'Résultats' }).getByText('2 votes', { exact: true }),
  ).toBeVisible()

  await expect(results.getByText('2 votes', { exact: true })).toBeVisible({ timeout: 10_000 })
  await expect(results.getByRole('listitem').first()).toContainText('Alice, Bastien')
})

test('le vote est définitif : après rechargement, on revoit les résultats', async ({ page }) => {
  await loginAs(page, 'Alice (admin)')
  await expect(page.getByRole('region', { name: 'Résultats' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Voter' })).toHaveCount(0)
})
