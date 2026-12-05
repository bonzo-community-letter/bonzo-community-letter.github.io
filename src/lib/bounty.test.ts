import { describe, expect, it } from 'vitest'
import {
  BOUNTY_POSTED_AT,
  BOUNTY_PRINCIPAL_USD,
  BOUNTY_STARTS_AT,
  bountyAt,
  daysSinceStart,
  formatBounty,
  formatStamp,
  wheelOf,
} from './bounty'

const YEAR_MS = 365 * 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The figure on the page is a claim about what he said. These tests pin it to his words:
 * the hundred thousand, the ten per cent, the 72 hours, and the cents the wheel turns on.
 */
describe('the bounty', () => {
  it('starts counting when the 72-hour window closed, not when he posted', () => {
    expect(BOUNTY_STARTS_AT - BOUNTY_POSTED_AT).toBe(72 * 60 * 60 * 1000)
  })

  it('is the plain hundred thousand until the window has closed', () => {
    expect(bountyAt(BOUNTY_STARTS_AT)).toBe(BOUNTY_PRINCIPAL_USD)
    expect(bountyAt(BOUNTY_STARTS_AT - 1)).toBe(BOUNTY_PRINCIPAL_USD)
    expect(bountyAt(BOUNTY_POSTED_AT)).toBe(BOUNTY_PRINCIPAL_USD)
  })

  it('is ten per cent higher after a year', () => {
    expect(bountyAt(BOUNTY_STARTS_AT + YEAR_MS)).toBeCloseTo(110_000, 6)
  })

  it('compounds, so two years are twenty-one per cent, not twenty', () => {
    expect(bountyAt(BOUNTY_STARTS_AT + 2 * YEAR_MS)).toBeCloseTo(121_000, 6)
  })

  it('stands at $103,735.48 after 140.447 days', () => {
    const at = BOUNTY_STARTS_AT + 140.447 * DAY_MS
    expect(formatBounty(bountyAt(at))).toBe('$103,735.48')
  })

  it('never runs backwards', () => {
    let previous = 0
    for (let day = 0; day <= 3650; day += 7) {
      const value = bountyAt(BOUNTY_STARTS_AT + day * DAY_MS)
      expect(value).toBeGreaterThanOrEqual(previous)
      previous = value
    }
  })

  it('counts the days the page shows', () => {
    expect(daysSinceStart(BOUNTY_STARTS_AT)).toBe(0)
    expect(daysSinceStart(BOUNTY_STARTS_AT + 140.9 * DAY_MS)).toBe(140)
    expect(daysSinceStart(BOUNTY_STARTS_AT - DAY_MS)).toBe(0)
  })
})

/**
 * The wheel is the only moving part. It has to be split exactly: a head that ends on the
 * tenths, one digit, and the fraction that turns it. An off-by-one here shows a figure
 * that is a cent out, or a wheel that sticks.
 */
describe('the wheel', () => {
  it('splits the figure without losing a cent', () => {
    const wheel = wheelOf(103_735.4787)
    expect(wheel.head).toBe('103,735.4')
    expect(wheel.digit).toBe(7)
    expect(wheel.fraction).toBeCloseTo(0.87, 6)
    expect(wheel.text).toBe('$103,735.47')
  })

  it('sits on a whole digit at a whole cent', () => {
    const wheel = wheelOf(BOUNTY_PRINCIPAL_USD)
    expect(wheel).toEqual({ head: '100,000.0', digit: 0, fraction: 0, text: '$100,000.00' })
  })

  it('rolls from nine into the next cent instead of sticking', () => {
    const before = wheelOf(103_735.499)
    const after = wheelOf(103_735.501)
    expect(before.digit).toBe(9)
    expect(before.fraction).toBeGreaterThan(0.9)
    expect(after.head).toBe('103,735.5')
    expect(after.digit).toBe(0)
  })

  it('turns one whole step every 31.5 seconds', () => {
    // 10 % of $100,000 a year is $27.397 a day — a cent every 31.5 seconds.
    const perSecond = (BOUNTY_PRINCIPAL_USD * 0.1) / 365 / 86_400
    expect(0.01 / perSecond).toBeCloseTo(31.54, 1)
  })
})

describe('the lines around the figure', () => {
  it('writes the frozen value with cents', () => {
    expect(formatBounty(103_735.4787)).toBe('$103,735.48')
    expect(formatBounty(110_000)).toBe('$110,000.00')
  })

  it('stamps a time in UTC, the way the page reads it', () => {
    expect(formatStamp(Date.UTC(2026, 11, 3, 22, 16))).toBe('3 December 2026, 22:16 UTC')
  })
})
