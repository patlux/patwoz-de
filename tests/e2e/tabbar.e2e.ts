import { expect, test, type Page } from '@playwright/test'

async function openPage(page: Page, path: string) {
  await page.goto(path)
  // The development-only toolbar overlaps the bottom navigation. It is absent
  // from production and must not intercept the navigation under test.
  // Insert synchronously in Playwright's utility world: addStyleTag waits for
  // a main-world load event that never arrives with JavaScript disabled.
  await page.locator('head').evaluate((head) => {
    const style = document.createElement('style')
    style.textContent = 'astro-dev-toolbar { display: none !important; }'
    head.append(style)
  })
}

/** Waits until the capsule hand-over has finished. */
async function settleTransitions(page: Page) {
  await page.locator('[data-tabbar-slot]').evaluate(async (slot) => {
    getComputedStyle(slot).opacity
    await Promise.all(
      slot
        .getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => undefined)),
    )
  })
}

async function expectShown(page: Page, selector: string) {
  const bar = page.locator(selector)
  await expect(bar).toHaveCSS('visibility', 'visible')
  await expect(bar).toHaveCSS('opacity', '1')
}

async function expectHidden(page: Page, selector: string) {
  const bar = page.locator(selector)
  await expect(bar).toHaveCSS('visibility', 'hidden')
  await expect(bar).toHaveCSS('opacity', '0')
}

async function expectBottomTabBar(page: Page) {
  const bar = page.locator('[data-tabbar]')
  const slot = page.locator('[data-tabbar-slot]')
  await expect(slot).toHaveCSS('position', 'fixed')
  await expect(bar).toHaveCSS('height', '56px')
  await expect(bar).toHaveCSS('opacity', '1')
  await expect(page.locator('[data-tabbar-full]')).toBeHidden()

  const geometry = await bar.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const slot = element.parentElement
    if (!slot) throw new Error('Tab bar slot is missing')
    return {
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      bottomInset: Number.parseFloat(getComputedStyle(slot).bottom),
    }
  })
  expect(geometry.bottom).toBeCloseTo(
    geometry.viewportHeight - geometry.bottomInset,
    0,
  )
  expect(geometry.bottomInset).toBeGreaterThanOrEqual(12)
  expect(geometry.left).toBeGreaterThanOrEqual(12)
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth - 12)
  await expect(bar.locator('[aria-current="page"] svg')).toHaveCSS(
    'width',
    '18px',
  )

  const tabs = bar.locator('[data-tabbar-tab]')
  await expect(tabs).toHaveCount(6)
  for (const tab of await tabs.all()) {
    const rect = await tab.boundingBox()
    expect(rect).not.toBeNull()
    if (!rect) throw new Error('Navigation target is not visible')
    expect(rect.width).toBeGreaterThanOrEqual(44)
    expect(rect.height).toBeGreaterThanOrEqual(44)
    expect(rect.x).toBeGreaterThanOrEqual(geometry.left)
    expect(rect.x + rect.width).toBeLessThanOrEqual(geometry.right)
    await expect(tab).toHaveAttribute('aria-label', /.+/)
  }
}

for (const width of [320, 390, 639]) {
  test(`mobile tab bar stays at the bottom at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openPage(page, '/de/what-i-built')
    await expectBottomTabBar(page)
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
      'content',
      /viewport-fit=cover/,
    )

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expectBottomTabBar(page)
    const clearance = await page.evaluate(() => {
      const content = document.querySelector('[data-site-content]')
      const bar = document.querySelector('[data-tabbar]')
      if (!content || !bar) throw new Error('Page layout is missing')
      return (
        bar.getBoundingClientRect().top - content.getBoundingClientRect().bottom
      )
    })
    // Scroll offsets can round by a fraction of a CSS pixel at page end.
    expect(clearance).toBeGreaterThanOrEqual(11)
  })
}

test('mobile navigation works in both languages without hover expansion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [path, destination, label] of [
    ['/de/work', '/de/skills', 'Kompetenzen'],
    ['/work', '/skills', 'Skills'],
  ]) {
    await openPage(page, path)
    const link = page.locator(
      `[data-tabbar] [data-tabbar-tab][href="${destination}"]`,
    )
    await link.hover()
    await expect(page.locator('[data-tabbar-slot]')).not.toHaveAttribute(
      'data-hover',
    )
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${destination}/?$`))
    await expect(
      page.locator('[data-tabbar] [data-tabbar-tab][aria-current="page"]'),
    ).toHaveAttribute('aria-label', label)
    await expectBottomTabBar(page)
  }
})

test('desktop full bar hands over to the compact capsule once it sticks', async ({
  page,
  javaScriptEnabled,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/work')
  const slot = page.locator('[data-tabbar-slot]')
  await expect(slot).toHaveCSS('position', 'sticky')
  await expectShown(page, '[data-tabbar-full]')
  await expectHidden(page, '[data-tabbar]')

  await page.evaluate(() => window.scrollTo(0, 600))
  const top = await slot.evaluate((element) => {
    return element.getBoundingClientRect().top
  })
  expect(top).toBeCloseTo(12, 0)

  if (!javaScriptEnabled) {
    // Without script the full bar simply stays, sticky.
    await expect(slot).not.toHaveAttribute('data-compact')
    await expectShown(page, '[data-tabbar-full]')
    return
  }

  await expect(slot).toHaveAttribute('data-compact', '')
  await settleTransitions(page)
  await expectShown(page, '[data-tabbar]')
  await expectHidden(page, '[data-tabbar-full]')
  await expect(page.locator('[data-tabbar] .tabbar__home')).toBeVisible()

  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(slot).not.toHaveAttribute('data-compact')
  await settleTransitions(page)
  await expectShown(page, '[data-tabbar-full]')
  await expectHidden(page, '[data-tabbar]')
})

test('desktop scrolling changes nothing on the bar but the compact flag', async ({
  page,
  javaScriptEnabled,
}) => {
  test.skip(!javaScriptEnabled, 'the hand-over needs JavaScript')
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/work')
  await page.locator('[data-tabbar-slot]').evaluate((slot) => {
    const changes: string[] = []
    Reflect.set(window, '__tabbarChanges', changes)
    new MutationObserver((records) => {
      for (const record of records) {
        const name = record.attributeName
        // The dev server strips its source annotations after load.
        if (name && !name.startsWith('data-astro-source')) changes.push(name)
      }
    }).observe(slot, { attributes: true, subtree: true })
  })

  for (let y = 0; y <= 900; y += 30) {
    await page.evaluate((top) => window.scrollTo(0, top), y)
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    )
  }
  await expect(page.locator('[data-tabbar-slot]')).toHaveAttribute(
    'data-compact',
    '',
  )

  const changes = await page.evaluate(() =>
    Reflect.get(window, '__tabbarChanges'),
  )
  // One state change for the crossing: no per-frame style writes.
  expect(changes).toEqual(['data-compact'])
})

test('hovering the compact capsule brings back the full bar', async ({
  page,
  javaScriptEnabled,
}) => {
  test.skip(!javaScriptEnabled, 'hover expansion needs JavaScript')
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/work')
  const slot = page.locator('[data-tabbar-slot]')
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect(slot).toHaveAttribute('data-compact', '')
  await settleTransitions(page)

  // Move the mouse directly: hover() expects its target to stay on top, but
  // here the full bar replaces it under the pointer.
  const tab = await page
    .locator('[data-tabbar] [data-tabbar-tab]')
    .nth(3)
    .boundingBox()
  if (!tab) throw new Error('Compact tab is not visible')
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2)
  await expect(slot).toHaveAttribute('data-hover', '')
  await settleTransitions(page)
  await expectShown(page, '[data-tabbar-full]')
  await expectHidden(page, '[data-tabbar]')

  // The full bar is now under the pointer and keeps the hover alive.
  await page.locator('[data-tabbar-full] [data-tabbar-tab]').nth(4).hover()
  await expect(slot).toHaveAttribute('data-hover', '')

  await page.mouse.move(640, 700)
  await expect(slot).not.toHaveAttribute('data-hover')
  await settleTransitions(page)
  await expectShown(page, '[data-tabbar]')
})

test('hovering the full bar at the top keeps its layout', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/work')
  const bar = page.locator('[data-tabbar-full]')
  const tabs = bar.locator('[data-tabbar-tab]')
  const layout = async () => ({
    bar: await bar.boundingBox(),
    tabs: await Promise.all((await tabs.all()).map((tab) => tab.boundingBox())),
  })

  const before = await layout()
  await tabs.nth(2).hover()
  await expect(page.locator('[data-tabbar-slot]')).not.toHaveAttribute(
    'data-hover',
  )
  expect(await layout()).toEqual(before)
})

test('the hover pill appears on the hovered tab, not where it was last', async ({
  page,
  javaScriptEnabled,
}) => {
  test.skip(!javaScriptEnabled, 'the hover pill needs JavaScript')
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/what-i-use')
  const tabs = page.locator('[data-tabbar-full] [data-tabbar-tab]')
  const pill = page.locator('[data-tabbar-pill]')

  await tabs.nth(0).hover()
  await expect(pill).toHaveClass(/is-visible/)
  await page.mouse.move(640, 700)
  await expect(pill).not.toHaveClass(/is-visible/)
  await expect(pill).toHaveCSS('opacity', '0')

  await tabs.nth(4).hover()
  const placement = await pill.evaluate((element) => {
    const tab = document.querySelectorAll<HTMLElement>(
      '[data-tabbar-full] [data-tabbar-tab]',
    )[4]
    if (!tab) throw new Error('Tab is missing')
    const moving = element
      .getAnimations()
      .filter((animation) => animation instanceof CSSTransition)
      .map((animation) => animation.transitionProperty)
    return {
      moving,
      pillX: element.getBoundingClientRect().left,
      tabX: tab.getBoundingClientRect().left,
    }
  })
  // Only the fade runs; the pill does not glide in from the first tab.
  expect(placement.moving).not.toContain('transform')
  expect(placement.moving).not.toContain('width')
  expect(Math.abs(placement.pillX - placement.tabX)).toBeLessThan(1)
})

test('the full bar keeps its layout from page to page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  const layout = async (path: string) => {
    await openPage(page, path)
    return page
      .locator('[data-tabbar-full] [data-tabbar-tab]')
      .evaluateAll((tabs) =>
        tabs.map((tab) => {
          const rect = tab.getBoundingClientRect()
          return [Math.round(rect.left * 10), Math.round(rect.width * 10)]
        }),
      )
  }
  // The bold active label must not move its neighbours.
  const work = await layout('/de/work')
  expect(await layout('/de/skills')).toEqual(work)
  expect(await layout('/de/what-i-use')).toEqual(work)
})

test('only the text-free lens glides between pages', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/work')
  const active = page.locator(
    '[data-tabbar-full] [data-tabbar-tab][aria-current="page"]',
  )
  await expect(active).toHaveCSS('view-transition-name', 'none')
  const lens = active.locator('.tabbar__lens')
  await expect(lens).toHaveCSS('view-transition-name', 'tab-lens')
  await expect(lens).toHaveText('')
  await expect(page.locator('[data-tabbar-full] .tabbar__lens')).toHaveCount(1)
})

test('resizing switches between the desktop and the bottom bar', async ({
  page,
  javaScriptEnabled,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openPage(page, '/de/work')
  const slot = page.locator('[data-tabbar-slot]')
  await expect(slot).toHaveCSS('position', 'sticky')
  await page.evaluate(() => window.scrollTo(0, 500))
  await page.setViewportSize({ width: 390, height: 844 })
  await expectBottomTabBar(page)
  await expect(slot).not.toHaveAttribute('data-compact')
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(slot).toHaveCSS('position', 'sticky')
  if (javaScriptEnabled) {
    await expect(slot).toHaveAttribute('data-compact', '')
    await settleTransitions(page)
    await expectShown(page, '[data-tabbar]')
  } else {
    await expectShown(page, '[data-tabbar-full]')
  }
})

test('reduced motion disables mobile press scaling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await openPage(page, '/de/work')
  const link = page.locator(
    '[data-tabbar] [data-tabbar-tab][aria-current="page"]',
  )
  await link.hover()
  await page.mouse.down()
  try {
    await expect(link).toHaveCSS('transform', 'none')
    await expect(link).toHaveCSS('transition-duration', '0s')
  } finally {
    // Release in place so cleanup cannot start a native link drag.
    await page.mouse.up()
  }
})

test.describe('touch screens', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })

  /** Centre of a bottom-bar tab in viewport coordinates. */
  async function tabCentre(page: Page, index: number) {
    const box = await page
      .locator('[data-tabbar] [data-tabbar-tab]')
      .nth(index)
      .boundingBox()
    if (!box) throw new Error(`Tab ${index} is not visible`)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  /** A real touch drag through Chromium's input pipeline, without fling. */
  async function drag(page: Page, from: { x: number; y: number }, dx: number) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.synthesizeScrollGesture', {
      x: Math.round(from.x),
      y: Math.round(from.y),
      // Positive values move the finger to the right.
      xDistance: Math.round(dx),
      yDistance: 0,
      gestureSourceType: 'touch',
      speed: 600,
      preventFling: true,
    })
    await cdp.detach()
  }

  test('the bottom bar becomes a drag controller', async ({
    page,
    javaScriptEnabled,
  }) => {
    await openPage(page, '/de/work')
    const bar = page.locator('[data-tabbar]')
    if (!javaScriptEnabled) {
      await expect(bar).not.toHaveAttribute('data-drag-ready')
      await expect(bar.locator('[data-tabbar-scroller]')).toHaveCSS(
        'overflow-x',
        'hidden',
      )
      return
    }
    await expect(bar).toHaveAttribute('data-drag-ready', '')
    await expect(bar.locator('[data-tabbar-scroller]')).toHaveCSS(
      'scroll-snap-type',
      'x mandatory',
    )
    // At rest the drop already waits, invisible, under the current tab.
    const geometry = await bar.evaluate((element) => {
      const scroller = element.querySelector('[data-tabbar-scroller]')
      const item = element.querySelector('[data-tabbar-list] [data-active]')
      const drop = element.querySelector('.tabbar__drop')
      if (
        !(scroller instanceof HTMLElement) ||
        !(item instanceof HTMLElement) ||
        !(drop instanceof HTMLElement)
      ) {
        throw new Error('Controller is missing')
      }
      const centre = (rect: DOMRect) => rect.left + rect.width / 2
      return {
        item: centre(item.getBoundingClientRect()),
        drop: centre(drop.getBoundingClientRect()),
      }
    })
    expect(Math.abs(geometry.drop - geometry.item)).toBeLessThan(1)
    await expect(bar.locator('.tabbar__drop')).toHaveCSS('opacity', '0')
  })

  test('dragging the lens to another tab opens it', async ({
    page,
    javaScriptEnabled,
  }) => {
    test.skip(!javaScriptEnabled, 'the drag controller needs JavaScript')
    await openPage(page, '/de/work')
    const from = await tabCentre(page, 1)
    const to = await tabCentre(page, 3)
    await drag(page, from, to.x - from.x)
    await expect(page).toHaveURL(/\/de\/blog\/?$/)
    await expect(
      page.locator('[data-tabbar] [data-tabbar-tab][aria-current="page"]'),
    ).toHaveAttribute('aria-label', 'Blog')
  })

  test('dragging back to the current tab stays on the page', async ({
    page,
    javaScriptEnabled,
  }) => {
    test.skip(!javaScriptEnabled, 'the drag controller needs JavaScript')
    await openPage(page, '/de/work')
    const bar = page.locator('[data-tabbar]')
    const from = await tabCentre(page, 1)
    // Less than half a neighbouring tab: it snaps back to the current one.
    await drag(page, from, 18)
    await expect(bar).not.toHaveAttribute('data-dragging')
    await expect(bar.locator('.tabbar__drop')).toHaveCSS('opacity', '0')
    await expect(page).toHaveURL(/\/de\/work\/?$/)
  })

  test('a tap still opens a tab', async ({ page }) => {
    await openPage(page, '/de/work')
    const target = await tabCentre(page, 4)
    await page.touchscreen.tap(target.x, target.y)
    await expect(page).toHaveURL(/\/de\/what-i-built\/?$/)
  })
})
