/**
 * The bounty Supra put on the head of the person who exploited the oracle.
 *
 * On 13 July 2026, 11:32:40 UTC, the CEO posted an open letter to the attacker:
 * "Keep $100K - All charges dropped", and if he did not, "there will be a $100K bounty
 * on your head. Growing 10% a year on top of inflation. Forever. Payable to anyone who
 * turns you in." The offer was "open for 72 hours".
 *
 * The count therefore starts when that window closed — 16 July 2026, 11:32:40 UTC — and
 * runs at ten per cent a year. The inflation part of his sentence is not in the figure:
 * CPI needs an index and a base, and choosing one is our reading of his words, not his.
 * The page says so instead of picking quietly.
 *
 * One year is 365 days, as he wrote it. Nothing here reads the clock; `bountyAt` takes
 * the time, so the same instant always gives the same figure and a test can pin it.
 */

/** The sum he named. */
export const BOUNTY_PRINCIPAL_USD = 100_000

/** "Growing 10% a year". */
export const BOUNTY_APY = 0.1

/** 13 July 2026, 11:32:40 UTC — the post. */
export const BOUNTY_POSTED_AT = Date.UTC(2026, 6, 13, 11, 32, 40)

/** "The offer is open for 72 hours" — the count starts when that window closed. */
export const BOUNTY_STARTS_AT = BOUNTY_POSTED_AT + 72 * 60 * 60 * 1000

export const BOUNTY_POST_ID = '2076630890017587515'

const YEAR_MS = 365 * 24 * 60 * 60 * 1000

/**
 * The bounty as it stands at `atMs`, compounding. Before the 72 hours were up it is the
 * plain hundred thousand: the offer had not yet turned into a standing bounty, and a
 * figure below the principal would be a discount he never offered.
 */
export function bountyAt(atMs: number): number {
  const elapsed = atMs - BOUNTY_STARTS_AT
  if (elapsed <= 0) return BOUNTY_PRINCIPAL_USD
  return BOUNTY_PRINCIPAL_USD * Math.pow(1 + BOUNTY_APY, elapsed / YEAR_MS)
}

/** Whole days since the count began, floored — "Day 140". */
export function daysSinceStart(atMs: number): number {
  return Math.max(0, Math.floor((atMs - BOUNTY_STARTS_AT) / (24 * 60 * 60 * 1000)))
}

/**
 * The last two places of the figure, split for the wheel.
 *
 * `head` is everything up to and including the tenths ("103,735.4"); `digit` is the
 * hundredths digit; `fraction` is how far the wheel has already turned towards the next
 * one, 0…1. The fraction is what makes the wheel creep between two whole cents instead
 * of jumping: at ten per cent a year the value grows by $0.000317 a second, so the
 * hundredths digit moves one full step every 31.5 seconds, and in between it is always
 * part-way there.
 */
export type Wheel = {
  head: string
  digit: number
  fraction: number
  /** The whole figure as text, for the accessible label and the "as of" line. */
  text: string
}

export function wheelOf(usd: number): Wheel {
  // Floating point: 103735.47 * 100 must not land on 10373546.999… and lose a cent.
  const cents = Math.floor(usd * 100 + 1e-6)
  const digit = cents % 10
  const fraction = Math.min(1, Math.max(0, usd * 100 - cents))
  const dollars = Math.floor(cents / 100)
  const tenths = Math.floor(cents / 10) % 10
  const head = `${dollars.toLocaleString('en-US')}.${tenths}`
  return { head, digit, fraction, text: `$${head}${digit}` }
}

/** "$103,735.48" — the figure at one instant, for the line that does not move. */
export function formatBounty(usd: number): string {
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** "3 December 2026, 22:16 UTC" — when a frozen figure was read. */
export function formatStamp(atMs: number): string {
  const d = new Date(atMs)
  const date = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  })
  return `${date}, ${time} UTC`
}
