import { describe, expect, test } from 'bun:test'
import { switchLocalePath } from '../../src/data/i18n'

describe('switchLocalePath', () => {
  test('adds and removes the German prefix', () => {
    expect(switchLocalePath('/')).toBe('/de')
    expect(switchLocalePath('/de')).toBe('/')
    expect(switchLocalePath('/de/')).toBe('/')
    expect(switchLocalePath('/work/abl')).toBe('/de/work/abl')
    expect(switchLocalePath('/de/work/abl')).toBe('/work/abl')
  })

  test('keeps a trailing slash', () => {
    expect(switchLocalePath('/work/abl/')).toBe('/de/work/abl/')
    expect(switchLocalePath('/de/work/abl/')).toBe('/work/abl/')
  })

  test('pairs pages whose slug differs between the languages', () => {
    expect(switchLocalePath('/privacy')).toBe('/de/datenschutz')
    expect(switchLocalePath('/privacy/')).toBe('/de/datenschutz/')
    expect(switchLocalePath('/de/datenschutz')).toBe('/privacy')
    expect(switchLocalePath('/de/datenschutz/')).toBe('/privacy/')
  })
})
