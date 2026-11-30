import { expect, test } from '@playwright/test'

test('plusieurs groupes : l’admin passe d’un groupe à l’autre sans rien mélanger', async ({
  page,
}) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Alice (admin)' }).click()

  // Groupe par défaut : 3e1i (le plus ancien), avec sa question du jour.
  const group = page.getByRole('banner').getByRole('combobox', { name: 'Groupe' })
  await expect(group.locator('option:checked')).toHaveText('3e1i')
  await expect(
    page.getByText('[E2E] Qui est le plus susceptible de gagner ce test ?'),
  ).toBeVisible()

  // Passage dans « Les cousins » : leur question, leurs membres, rien de 3e1i.
  await group.selectOption({ label: 'Les cousins' })
  await expect(page.getByText('Qui est le plus susceptible de gagner au Monopoly ?')).toBeVisible()
  await expect(
    page.getByRole('banner').getByRole('combobox', { name: 'Groupe' }).locator('option:checked'),
  ).toHaveText('Les cousins')
  await expect(page.getByText('[E2E] Qui est le plus susceptible de gagner ce test ?')).toBeHidden()

  await page.getByRole('link', { name: 'Historique' }).click()
  await expect(
    page.getByText("Qui est le plus susceptible d'arriver en retard au repas de famille ?"),
  ).toBeVisible()
  await expect(page.getByText('Quel duo gagnerait un marathon de séries ?')).toBeHidden()

  // Retour dans 3e1i.
  await page
    .getByRole('banner')
    .getByRole('combobox', { name: 'Groupe' })
    .selectOption({ label: '3e1i' })
  await expect(
    page.getByText('[E2E] Qui est le plus susceptible de gagner ce test ?'),
  ).toBeVisible()
})
