import { describe, expect, test } from 'bun:test'
import { dropOffset, nearestSlot } from '../../src/utils/tabbar'

// 390 px phone: 366 px bar, 6 px padding, active tab 120 px, others 46.8 px.
const width = 366
const slots = [
  { left: 6, width: 46.8 },
  { left: 52.8, width: 120 },
  { left: 172.8, width: 46.8 },
  { left: 219.6, width: 46.8 },
  { left: 266.4, width: 46.8 },
  { left: 313.2, width: 46.8 },
]

describe('dropOffset', () => {
  test('moves the drop under the centre of a slot', () => {
    for (const slot of slots) {
      const centre = slot.left + slot.width / 2
      // The drop sits at the track centre: one viewport width from its start.
      expect(width - dropOffset(width, slot)).toBeCloseTo(centre, 6)
    }
  })

  test('stays inside the scroll range of a track twice as wide', () => {
    for (const slot of slots) {
      const offset = dropOffset(width, slot)
      expect(offset).toBeGreaterThanOrEqual(0)
      expect(offset).toBeLessThanOrEqual(width)
    }
  })

  test('tabs further right need less scrolling', () => {
    const offsets = slots.map((slot) => dropOffset(width, slot))
    expect([...offsets].sort((a, b) => b - a)).toEqual(offsets)
  })
})

describe('nearestSlot', () => {
  test('finds the slot the drop rests on', () => {
    slots.forEach((slot, index) => {
      expect(nearestSlot(width, slots, dropOffset(width, slot))).toBe(index)
    })
  })

  test('rounds to the closer neighbour between two slots', () => {
    const second = dropOffset(width, slots[1] ?? { left: 0, width: 0 })
    const third = dropOffset(width, slots[2] ?? { left: 0, width: 0 })
    expect(nearestSlot(width, slots, second - 1)).toBe(1)
    expect(nearestSlot(width, slots, third + 1)).toBe(2)
  })

  test('clamps rubber-banding past either end', () => {
    expect(nearestSlot(width, slots, -80)).toBe(5)
    expect(nearestSlot(width, slots, width + 80)).toBe(0)
  })

  test('returns -1 without slots', () => {
    expect(nearestSlot(width, [], 10)).toBe(-1)
  })
})
