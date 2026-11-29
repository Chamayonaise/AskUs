import { expect, test } from '@playwright/test'

test('administration : état, invitations et banque de secours', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Alice (admin)' }).click()
  await page.getByRole('banner').getByRole('link', { name: 'Administration' }).click()
  await expect(page.getByRole('heading', { name: 'Administration' })).toBeVisible()

  const state = page.getByRole('region', { name: 'État' })
  await expect(state.getByText('Banque de secours')).toBeVisible()

  // Calendrier : aujourd'hui + 30 jours, les jours libres ont une question de ChatGPT prévue.
  const calendar = page.getByRole('region', { name: 'Calendrier' })
  await expect(calendar.getByRole('article').first()).toContainText('publiée')
  await expect(calendar.getByText(/ChatGPT · prévue/).first()).toBeVisible()

  // Invitations : ouverture, lien à partager, fermeture.
  const invitations = page.getByRole('region', { name: 'Invitations' })
  await invitations.getByRole('button', { name: 'Ouvrir les invitations' }).click()
  await expect(invitations.getByRole('textbox', { name: "Lien d'invitation" })).toHaveValue(
    /\/rejoindre\?invitation=[0-9A-F]{12}$/,
  )
  await invitations.getByRole('button', { name: 'Fermer les invitations' }).click()
  await invitations.getByRole('button', { name: 'Oui, fermer' }).click()
  await expect(invitations.getByRole('status')).toContainText('Invitations fermées.')
  await expect(invitations.getByRole('button', { name: 'Ouvrir les invitations' })).toBeVisible()

  // Photo d'un membre : envoi (recadrée et réduite par le navigateur), affichage, retrait.
  const gaspard = page
    .getByRole('region', { name: 'Membres' })
    .getByRole('article', { name: 'Gaspard' })
  await gaspard.getByLabel('Photo de Gaspard').setInputFiles('e2e/fixtures/avatar.jpg')
  // Avatar décoratif (masqué aux lecteurs d'écran) : on le cible par son attribut alt.
  await expect(gaspard.locator('img[alt="Gaspard"]')).toHaveAttribute(
    'src',
    /^data:image\/jpeg;base64,/,
  )
  await gaspard.getByRole('button', { name: 'Retirer la photo' }).click()
  await expect(gaspard.getByRole('button', { name: 'Ajouter une photo' })).toBeVisible()

  // Banque de secours : ajout (doublon ignoré), recherche, suppression.
  const bank = page.getByRole('region', { name: 'Banque de secours' })
  await bank
    .getByRole('textbox', { name: 'Ajouter des questions (une par ligne)' })
    .fill('[E2E] Qui va casser la prod ?\n[e2e] qui va casser la prod ?')
  await bank.getByRole('button', { name: 'Ajouter 2 questions' }).click()
  await expect(bank.getByRole('status')).toHaveText('1 question ajoutée (1 doublon ignoré).')

  await bank.getByRole('searchbox').fill('[E2E]')
  const added = bank.getByRole('article', { name: '[E2E] Qui va casser la prod ?' })
  await expect(added).toBeVisible()
  await added.getByRole('button', { name: 'Supprimer' }).click()
  await added.getByRole('button', { name: 'Oui, supprimer' }).click()
  await expect(added).toBeHidden()
  await expect(bank.getByText('Aucune question ne correspond.')).toBeVisible()
})
