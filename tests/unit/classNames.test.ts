import { describe, expect, test } from 'bun:test'
import { classNames } from '../../src/utils/classNames'

describe('classNames', () => {
  test('drops falsy values and joins the rest', () => {
    expect(classNames('flex', false, null, undefined, { hidden: false })).toBe(
      'flex',
    )
    expect(classNames('flex', { 'gap-2': true }, ['items-center'])).toBe(
      'flex gap-2 items-center',
    )
  })

  test('later classes win within the same group', () => {
    expect(classNames('px-4 py-2', 'px-2')).toBe('py-2 px-2')
    expect(classNames('bg-black', 'dark:bg-white', 'bg-warm-200')).toBe(
      'dark:bg-white bg-warm-200',
    )
  })

  test('keeps font size and text color of the custom theme apart', () => {
    expect(classNames('text-2xs', 'text-foreground')).toBe(
      'text-2xs text-foreground',
    )
    expect(classNames('text-sm', 'text-2xs')).toBe('text-2xs')
  })

  test('keeps Tailwind 4 utilities next to colors of the same prefix', () => {
    expect(classNames('bg-linear-to-r', 'bg-warm-200')).toBe(
      'bg-linear-to-r bg-warm-200',
    )
    expect(classNames('text-shadow-sm', 'text-foreground')).toBe(
      'text-shadow-sm text-foreground',
    )
    expect(classNames('outline-hidden', 'outline-accent-500')).toBe(
      'outline-hidden outline-accent-500',
    )
  })
})
