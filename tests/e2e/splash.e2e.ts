import { expect, test } from '@playwright/test'

test.skip(
  ({ javaScriptEnabled }) => !javaScriptEnabled,
  'the hand-over to the header mark needs JavaScript',
)

// The page column rises while the signature flies into the header mark. The
// flight must end where the header mark rests, or the mark jumps at the swap.
test('splash signature lands on the resting header mark', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')

  const flight = await page.waitForFunction(() => {
    const mark = document.getElementById('splash-mark')
    const stage = mark?.parentElement
    const animation = mark
      ?.getAnimations()
      .find((candidate) => !(candidate instanceof CSSAnimation))
    const effect = animation?.effect
    if (!stage || !(effect instanceof KeyframeEffect)) return null
    const transform = effect.getKeyframes().at(-1)?.transform
    const match =
      typeof transform === 'string'
        ? /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(transform)
        : null
    if (!match) return null
    const from = stage.getBoundingClientRect()
    return {
      left: from.left + Number(match[1]),
      top: from.top + Number(match[2]),
    }
  })
  const landing = await flight.jsonValue()

  await expect(page.locator('html')).toHaveClass(/intro-done/)
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-site-column]')
        ?.getAnimations()
        .every((animation) => animation.playState === 'finished') ?? false,
  )
  const header = await page.locator('#site-mark').boundingBox()
  if (!header) throw new Error('Header mark is not visible')
  expect(Math.abs(landing.left - header.x)).toBeLessThan(1)
  expect(Math.abs(landing.top - header.y)).toBeLessThan(1)
})

// A transform animation that keeps filling makes the page column the
// containing block of the fixed bottom bar: Safari then shows the bar at the
// end of the page instead of above the bottom edge of the screen.
test('the bottom tab bar floats again once the intro is over', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/de')
  await page.locator('head').evaluate((head) => {
    const style = document.createElement('style')
    style.textContent = 'astro-dev-toolbar { display: none !important; }'
    head.append(style)
  })

  await expect(page.locator('html')).toHaveClass(/intro-done/)
  const column = page.locator('[data-site-column]')
  await expect
    .poll(() => column.evaluate((element) => element.getAnimations().length))
    .toBe(0)
  await expect
    .poll(() =>
      page
        .locator('[data-tabbar-slot]')
        .evaluate((element) => element.getAnimations().length),
    )
    .toBe(0)
  await expect(column).toHaveCSS('transform', 'none')

  const bar = await page.locator('[data-tabbar]').boundingBox()
  if (!bar) throw new Error('Bottom tab bar is not visible')
  // 12 px above the bottom edge of the viewport, not at the end of the page.
  expect(bar.y + bar.height).toBeCloseTo(844 - 12, 0)
})
