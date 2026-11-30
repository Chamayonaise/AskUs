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

test('réorganiser mes questions programmées : elles changent de jour, les dates restent', async ({
  page,
}) => {
  await openCreate(page, 'Emma')

  // Deux mois plus loin, pour ne pas croiser le test de création qui prend le premier jour libre.
  async function schedule(text: string) {
    await page.getByRole('textbox', { name: 'Question' }).fill(text)
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Mois suivant' }).click()
    const freeDay = page.getByRole('grid').getByRole('button', { disabled: false }).first()
    const label = (await freeDay.getAttribute('aria-label')) ?? ''
    await freeDay.click()
    await page.getByRole('button', { name: 'Programmer la question' }).click()
    await expect(page.getByRole('status')).toContainText(label)
    return label
  }
  const first = await schedule('[E2E] Qui sera servi en premier ?')
  const second = await schedule('[E2E] Qui est ma préférée ?')

  await page.getByRole('button', { name: 'Réorganiser' }).click()
  const order = page.getByRole('list', { name: 'Ordre de mes questions' })
  await expect(order.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'Avancer « [E2E] Qui est ma préférée ? »' }).click()
  await expect(order.getByRole('listitem').first()).toHaveAccessibleName(
    `${first} : [E2E] Qui est ma préférée ?`,
  )
  await page.getByRole('button', { name: 'Enregistrer l’ordre' }).click()

  // Enregistré en base : après rechargement, la préférée a pris la première date.
  await page.reload()
  const atFirst = page.getByRole('article', { name: `Question du ${first}` })
  const atSecond = page.getByRole('article', { name: `Question du ${second}` })
  await expect(atFirst).toContainText('[E2E] Qui est ma préférée ?')
  await expect(atSecond).toContainText('[E2E] Qui sera servi en premier ?')

  for (const item of [atFirst, atSecond]) {
    await item.getByRole('button', { name: 'Supprimer' }).click()
    await item.getByRole('button', { name: 'Oui, supprimer' }).click()
    await expect(item).toHaveCount(0)
  }
})
