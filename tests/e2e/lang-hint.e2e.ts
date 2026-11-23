import { expect, test } from '@playwright/test'

test.skip(
  ({ javaScriptEnabled }) => !javaScriptEnabled,
  'the language hint is shown by JavaScript',
)

const cases = [
  {
    browser: 'en-US',
    from: '/work',
    choice: 'de',
    to: /\/de\/work\/?$/,
    hintPage: '/de/work',
    hintText: 'Prefer English?',
  },
  {
    browser: 'de-DE',
    from: '/de/work',
    choice: 'en',
    to: /\/work\/?$/,
    hintPage: '/work',
    hintText: 'Bevorzugst du Deutsch?',
  },
] as const

for (const { browser, from, choice, to, hintPage, hintText } of cases) {
  test.describe(`browser language ${browser}`, () => {
    test.use({ locale: browser })

    test('suggests the browser language on the other language', async ({
      page,
    }) => {
      await page.goto(hintPage)
      await expect(page.locator('#lang-hint')).toBeVisible()
      await expect(page.locator('#lang-hint-text')).toContainText(hintText)
    })

    test(`shows no hint after choosing ${choice} explicitly`, async ({
      page,
    }) => {
      await page.goto(from)
      await expect(page.locator('#lang-hint')).toBeHidden()
      await page.locator(`[data-lang-option="${choice}"]`).click()
      await expect(page).toHaveURL(to)
      await page.waitForLoadState('load')
      await expect(page.locator('#lang-hint')).toBeHidden()
    })
  })
}
