/**
 * The released version this build was made from, plus its commit, so a
 * deployment can be identified: curl https://patwoz.dev/version.json
 * VERSION is written by `bun run release` (scripts/changeset.py); before the
 * first release it does not exist and the build reports "unreleased". The
 * deploy gate (`bun run release:check`) never lets such a build go out.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const prerender = true

/** Read at build time from the project root, where Astro runs. */
function version(): string {
  try {
    return (
      readFileSync(join(process.cwd(), 'VERSION'), 'utf8').trim() ||
      'unreleased'
    )
  } catch {
    return 'unreleased'
  }
}

function commit(): string | null {
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
      encoding: 'utf8',
    }).trim()
  } catch {
    return null
  }
}

export function GET() {
  const body = { version: version(), commit: commit() }
  return new Response(`${JSON.stringify(body, null, 2)}\n`, {
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}
