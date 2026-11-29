import { expect, test, type Page } from '@playwright/test'

async function openCreate(page: Page, name: string) {
  await page.goto('/login')
  await page.getByRole('button', { name, exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Créer' })
    .click()
  await expect(page.getByRole('heading', { name: 'Créer une question' })).toBeVisible()
}

test('programmer, corriger puis supprimer une question ; les autres ne voient que la date prise', async ({
  browser,
}) => {
  const bastien = await (await browser.newContext()).newPage()
  await openCreate(bastien, 'Bastien')

  await bastien.getByRole('textbox', { name: 'Question' }).fill('[E2E] Qui va réussir ce test ?')
  const freeDay = bastien.getByRole('grid').getByRole('button', { disabled: false }).first()
  await expect(freeDay).toBeVisible()
  const dayLabel = (await freeDay.getAttribute('aria-label')) ?? ''
  await freeDay.click()
  await bastien.getByRole('button', { name: 'Programmer la question' }).click()

  await expect(bastien.getByRole('status')).toContainText(dayLabel)
  const mine = bastien.getByRole('article', { name: `Question du ${dayLabel}` })
  await expect(mine).toContainText('[E2E] Qui va réussir ce test ?')

  await mine.getByRole('button', { name: 'Modifier le texte' }).click()
  await mine
    .getByRole('textbox', { name: 'Texte de la question' })
    .fill('[E2E] Qui va réussir ce test, vraiment ?')
  await mine.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(mine).toContainText('vraiment ?')

  // Chloé voit la date comme prise, sans le contenu de la question.
  const chloe = await (await browser.newContext()).newPage()
  await openCreate(chloe, 'Chloé')
  await expect(chloe.getByRole('button', { name: `${dayLabel}, date déjà prise` })).toBeDisabled()
  await expect(chloe.getByText('Qui va réussir ce test')).toHaveCount(0)

  await mine.getByRole('button', { name: 'Supprimer' }).click()
  await mine.getByRole('button', { name: 'Oui, supprimer' }).click()
  await expect(bastien.getByRole('article', { name: `Question du ${dayLabel}` })).toHaveCount(0)
})
