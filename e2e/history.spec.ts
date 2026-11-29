import { expect, test } from '@playwright/test'

// Question du seed (J-3, une personne), sur laquelle Alice n'a pas voté (cf. global-setup).
const PAST = /inviter des inconnus/

test('rattraper un vote depuis l’historique', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Alice (admin)', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Historique' })
    .click()

  const item = page.getByRole('link', { name: PAST })
  await expect(item).toContainText('À voter')
  await item.click()

  await expect(page).toHaveURL(/\/q\/\d{4}-\d{2}-\d{2}$/)
  await expect(page.getByText(/Question passée/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Résultats' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Farid' }).click()
  await page.getByRole('button', { name: 'Voter pour Farid' }).click()
  const results = page.getByRole('region', { name: 'Résultats' })
  await expect(results.getByText('5 votes', { exact: true })).toBeVisible()
  await expect(results).toContainText('ton vote')

  await page.getByRole('link', { name: "Retour à l'historique" }).click()
  await expect(page.getByRole('link', { name: PAST })).not.toContainText('À voter')
  await expect(page.getByRole('link', { name: PAST })).toContainText('5 votes')
})
