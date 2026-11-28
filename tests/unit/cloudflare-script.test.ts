import { afterEach, describe, expect, test } from 'bun:test'
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const SCRIPT = resolve(import.meta.dir, '../../scripts/cloudflare')
const ACCOUNT_ID = '7bdba1aca3b17ad758a3a03a5ae7f823'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      rmSync(dir, { recursive: true, force: true })
    }
  }
})

function createStubWrangler(body: string): { bin: string; log: string } {
  const dir = mkdtempSync(join(tmpdir(), 'patwoz-cf-test-'))
  tempDirs.push(dir)
  const log = join(dir, 'calls.log')
  const bin = join(dir, 'wrangler')
  writeFileSync(
    bin,
    `#!/usr/bin/env bash
set -euo pipefail
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
${body}
`,
    'utf8',
  )
  chmodSync(bin, 0o755)
  return { bin, log }
}

function runPreflight(
  wranglerBin: string,
  extraEnv: Record<string, string | undefined> = {},
): { exitCode: number; stdout: string; stderr: string } {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'CLOUDFLARE_API_TOKEN') {
      env[key] = value
    }
  }
  env.WRANGLER_BIN = wranglerBin
  for (const [key, value] of Object.entries(extraEnv)) {
    if (value === undefined) {
      delete env[key]
    } else {
      env[key] = value
    }
  }

  const proc = Bun.spawnSync(['bash', SCRIPT, 'preflight'], {
    env,
    stdout: 'pipe',
    stderr: 'pipe',
  })

  return {
    exitCode: proc.exitCode,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  }
}

describe('scripts/cloudflare preflight', () => {
  test('skips whoami when CLOUDFLARE_API_TOKEN is set and verifies account and project', () => {
    const { bin, log } = createStubWrangler(`
if [[ "$1" == "whoami" ]]; then
  echo "whoami must not be called for scoped API tokens" >&2
  exit 1
fi
if [[ "$1" == "pages" && "$2" == "project" && "$3" == "list" ]]; then
  [[ "\${CLOUDFLARE_ACCOUNT_ID:-}" == "${ACCOUNT_ID}" ]]
  [[ "\${CI:-}" == "1" ]]
  echo "patwoz-dev"
  exit 0
fi
exit 2
`)

    const result = runPreflight(bin, {
      CLOUDFLARE_API_TOKEN: 'test-scoped-token',
    })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain(
      `Cloudflare preflight passed: patwoz-dev in account ${ACCOUNT_ID}.`,
    )
    expect(readFileSync(log, 'utf8').trim()).toBe('pages project list')
  })

  test('reports a token hint instead of cloudflare:login when pages project list fails with CLOUDFLARE_API_TOKEN', () => {
    const { bin } = createStubWrangler(`
echo "Authentication error" >&2
exit 1
`)

    const result = runPreflight(bin, {
      CLOUDFLARE_API_TOKEN: 'test-invalid-token',
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Check CLOUDFLARE_API_TOKEN')
    expect(result.stderr).not.toContain('bun run cloudflare:login')
  })

  test('fails closed when patwoz-dev is missing from the account project list', () => {
    const { bin } = createStubWrangler(`
echo "other-project"
exit 0
`)

    const result = runPreflight(bin, {
      CLOUDFLARE_API_TOKEN: 'test-scoped-token',
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(
      `Cloudflare Pages project patwoz-dev was not found in account ${ACCOUNT_ID}.`,
    )
  })

  test('keeps whoami check for OAuth logins when CLOUDFLARE_API_TOKEN is unset', () => {
    const { bin, log } = createStubWrangler(`
if [[ "$1" == "whoami" ]]; then
  echo "logged in"
  exit 0
fi
if [[ "$1" == "pages" && "$2" == "project" && "$3" == "list" ]]; then
  echo "patwoz-dev"
  exit 0
fi
exit 2
`)

    const result = runPreflight(bin)

    expect(result.exitCode).toBe(0)
    expect(readFileSync(log, 'utf8').trim().split('\n')).toEqual([
      `whoami --account ${ACCOUNT_ID}`,
      'pages project list',
    ])
  })

  test('suggests cloudflare:login when OAuth whoami fails', () => {
    const { bin } = createStubWrangler(`
echo "Not logged in" >&2
exit 1
`)

    const result = runPreflight(bin)

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain('Run: bun run cloudflare:login')
  })
})
