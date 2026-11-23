import { test, expect } from '@playwright/test'

const BASE_URL = process.env.BASE_URL

if (BASE_URL == null) {
  throw new Error(`Missing environment variable "BASE_URL".`)
}

test.beforeEach(async ({ page }) => {
  await page.goto(BASE_URL)
})

test('Should see home page', async ({ page }) => {
  await expect(
    page.getByRole('heading', { name: 'Patrick Wozniak' }),
  ).toBeVisible()
})

// The legacy global heading rules must not override the home page utilities.
test('Home headings keep their utility sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.locator('h1')).toHaveCSS('font-size', '24px')
  await expect(page.locator('#work h2')).toHaveCSS('font-size', '11px')
  await expect(page.locator('#projects h3').first()).toHaveCSS(
    'font-size',
    '15px',
  )
})
