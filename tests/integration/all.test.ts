import { afterAll, beforeAll, expect, test } from 'bun:test'
import { killServer, startServer } from './test-utils'

let pid: number | null = null
let port: number | null = null
let baseUrl: string

beforeAll(async () => {
  const server = await startServer()
  pid = server.pid
  port = server.port
  baseUrl = `http://localhost:${port}`
}, 15_000)

afterAll(() => {
  console.log(`KILL SERVER "${pid}".`)
  killServer(pid)
})

test('Should open /', async () => {
  const req = new Request(baseUrl)

  const res = await fetch(req)
  expect(res.status).toBe(200)

  const html = await res.text()
  expect(html).toContain('Patrick Wozniak')
})

test('Should open /de/imprint', async () => {
  const req = new Request(`${baseUrl}/de/imprint`)
  const res = await fetch(req)
  expect(res.status).toBe(200)
})

test('Should open equivalent contact pages with static form markup', async () => {
  for (const [path, heading, privacyPath] of [
    ['/contact', 'Start a project conversation', '/privacy'],
    ['/de/contact', 'Projekt anfragen', '/de/datenschutz'],
  ]) {
    const res = await fetch(`${baseUrl}${path}`)
    expect(res.status).toBe(200)

    const html = await res.text()
    expect(html).toContain(heading)
    expect(html).toContain('action="/api/contact"')
    expect(html).toContain('name="name"')
    expect(html).toContain('name="email"')
    expect(html).toContain('name="category"')
    expect(html).toContain('name="description"')
    expect(html).toContain('name="company"')
    expect(html).toContain('name="desiredStart"')
    expect(html).toContain('name="collaborationType"')
    expect(html).toContain('name="budget"')
    expect(html).toContain('name="projectLink"')
    expect(html).toContain(`href="${privacyPath}"`)
    expect(html).toContain('href="mailto:hi@patwoz.de"')
  }
})

test('Should link project inquiry CTAs to localized contact pages', async () => {
  for (const [path, contactPath] of [
    ['/', '/contact'],
    ['/de', '/de/contact'],
  ]) {
    const res = await fetch(`${baseUrl}${path}`)
    const html = await res.text()
    expect(html).toContain(`href="${contactPath}"`)
  }
})

test('Should render the header capsule with theme toggle and language segment', async () => {
  for (const [path, current, other, otherHref, toggleLabel] of [
    ['/', 'en', 'de', '/de', 'Switch to dark theme'],
    ['/de', 'de', 'en', '/', 'Zu dunklem Design wechseln'],
  ]) {
    const res = await fetch(`${baseUrl}${path}`)
    expect(res.status).toBe(200)

    const html = await res.text()
    expect(html).toContain('data-header-capsule')
    expect(html).toContain('data-theme-toggle')
    expect(html).toContain(`aria-label="${toggleLabel}"`)
    expect(html).toMatch(
      new RegExp(`href="${otherHref}"[^>]*hreflang="${other}"`),
    )
    expect(html).toMatch(
      new RegExp(`hreflang="${current}"[^>]*aria-current="true"`),
    )
    expect(html).not.toMatch(
      new RegExp(`hreflang="${other}"[^>]*aria-current="true"`),
    )
  }
})

test('Should link the privacy pages to each other across languages', async () => {
  for (const [path, otherPath, other] of [
    ['/privacy', '/de/datenschutz', 'de'],
    ['/de/datenschutz', '/privacy', 'en'],
  ]) {
    const res = await fetch(`${baseUrl}${path}`)
    expect(res.status).toBe(200)

    const html = await res.text()
    expect(html).toMatch(
      new RegExp(`href="${otherPath}"[^>]*hreflang="${other}"`),
    )
    expect(html).toContain(
      `hreflang="${other}" href="https://patwoz.dev${otherPath}"`,
    )
    expect(html).toContain('rel="sitemap" href="/sitemap-index.xml"')
  }
})

test('Should open piparo.party work pages', async () => {
  for (const path of ['/work/piparo-party', '/de/work/piparo-party']) {
    const res = await fetch(`${baseUrl}${path}`)
    expect(res.status).toBe(200)

    const html = await res.text()
    expect(html).toContain('piparo.party')
    expect(html).toContain('https://apps.apple.com/app/id6769931734')
    expect(html).toContain(
      'https://play.google.com/store/apps/details?id=tech.piparo.party',
    )
  }
})

test('Should open bilingual app case studies', async () => {
  const projects = [
    ['glowing-blox', 'Glowing Blox'],
    ['goory', 'Goory'],
    ['yuuyoga', 'Yuu Yoga'],
    ['greensp', 'GreenSP'],
    ['me-sense', 'ME SENSE'],
  ]

  for (const [slug, title] of projects) {
    for (const prefix of ['', '/de']) {
      const res = await fetch(`${baseUrl}${prefix}/work/${slug}`)
      expect(res.status).toBe(200)

      const html = await res.text()
      expect(html).toContain(title)
      expect(html).toContain('application/ld+json')
    }
  }
})

test('Should report the released version for deployments', async () => {
  const res = await fetch(`${baseUrl}/version.json`)
  expect(res.status).toBe(200)
  expect(res.headers.get('content-type')).toContain('application/json')

  const body: unknown = await res.json()
  const file = Bun.file('VERSION')
  // Before the first `bun run release` there is no VERSION file yet.
  const released = (await file.exists())
    ? (await file.text()).trim()
    : 'unreleased'
  if (released !== 'unreleased') {
    expect(released).toMatch(/^\d{4}\.\d{2}\.\d{2}-[1-9]\d*$/)
  }
  expect(body).toEqual({
    version: released,
    commit: expect.stringMatching(/^[0-9a-f]{12}$/),
  })
})

test('Should throw 404 if page was not found', async () => {
  const req = new Request(`${baseUrl}/doesnt-exist`)
  const res = await fetch(req)
  expect(res.status).toBe(404)
})

// test('Should build remix server', () => {
//   const response = bun.spawnSync(['bun', 'run', 'build:remix']);
//   expect(response.exitCode).toBe(0);
// });
