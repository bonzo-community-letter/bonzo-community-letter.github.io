import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { bountyAt, formatBounty, formatStamp, wheelOf } from '../lib/bounty'

/** How much of the cycle the wheel holds still: it rolls only over the last 15 %. */
const ROLL_FROM = 0.85

/** 0…9 and a repeat of 0, so the wheel can roll out of the nine instead of snapping back. */
const WHEEL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0]

/** A run of the original post. `mark` is the passage the section is about. */
type Segment = { text: string; mark?: boolean }

type Post = {
  day: string
  time: string
  /** The post, cut to the sentences around the passage that matters. */
  segments: Segment[]
  url: string
  archive: string
}

/**
 * The posts the figure rests on.
 *
 * Verbatim, with only the edges cut: the section is a claim about what he said, and a
 * paraphrase is the one thing that could be argued with. The passage that matters is
 * picked out in the accent colour rather than in quotation marks — quotes around a
 * fragment suggest he wrote a sentence he did not write, while a highlight on the
 * original wording says "this part".
 */
const POSTS: Post[] = [
  {
    day: '13 July 2026',
    time: '11:32 UTC',
    segments: [
      {
        text:
          '…To the specific person holding our partners’ customer’s funds right now: please return the funds. \n\n' +
          'Keep $100K - All charges dropped. Guaranteed job offer on the table. Walk away richer, employed, and able to sleep. That’s the deal. It’s real. It’s on the record.\n\n' +
          'If you don’t... ',
      },
      {
        text:
          'there will be a $100K bounty on your head. Growing 10% a year on top of inflation. Forever. Payable to anyone who turns you in.',
        mark: true,
      },
      {
        text:
          ' Your partner. Your friend. The girl you bragged about it to at the pub. \n\n' +
          'Someone always talks. \n\n' +
          'Every year that passes, that number grows. Every year, more people looking. Every year you’ll feel less safe. That’s no way to live.\n\n' +
          '…',
      },
    ],
    url: 'https://x.com/JoshuaTobkin/status/2076630890017587515',
    archive:
      'https://web.archive.org/web/20261203193532/https://nitter.gq/JoshuaTobkin/status/2076630890017587515',
  },
  {
    day: '3 December 2026',
    time: '11:29 UTC',
    segments: [
      {
        text:
          '4. Our smart contracts were live for 2 years+ public facing (meaning anyone could inspect them for years) and passed 2 independent audits and also like 5 phds reviewed them — audit firms missed the edge case, AI assisted hacking found it. Crazy new world we entered into. It sucked badly. One of my worst experiences ever. \n\n' +
          'If any of the aforementioned were addressed it wouldn’t have happened. We never changed anything in our code or process since passing the multiple audits and deploying. \n\n' +
          'Yes, \n',
      },
      {
        text:
          'once we are in a better position in the future we will see what we can do to contribute more to the Hedera ecosystem and those affected by the Bonzo exploit.',
        mark: true,
      },
    ],
    url: 'https://x.com/JoshuaTobkin/status/2128451513030992091',
    archive:
      'https://web.archive.org/web/20261203192641/https://nitter.gq/JoshuaTobkin/status/2128451513030992091',
  },
]

/**
 * The same panel on paper.
 *
 * Every colour in the section is a theme variable — type, hairlines, the accent — so
 * re-pointing those variables at the sheet palette flips the whole block without touching
 * a single class. The accent has to change with them: #d97a5a is 3.0:1 on the sheet,
 * which is a highlight, not a readable passage; the deep one is 4.9:1.
 */
const PAPER = {
  backgroundColor: 'var(--color-sheet)',
  '--color-ink': 'var(--color-sheet-ink)',
  '--color-ink-soft': 'var(--color-sheet-ink-soft)',
  '--color-ink-faint': 'var(--color-sheet-ink-faint)',
  '--color-rule': 'var(--color-sheet-rule)',
  '--color-accent': 'var(--color-accent-deep)',
} as unknown as CSSProperties

/**
 * What SupraLabs put on the table, counted.
 *
 * The figure is his: $100,000 on the head of whoever exploited the oracle, growing ten
 * per cent a year from the moment his 72-hour window closed. It is shown next to the zero
 * the users were paid, because the figure alone is a curiosity and the pair is the point.
 *
 * The last digit is a wheel, not a text swap. At ten per cent a year the value grows by
 * $0.000317 a second — one cent every 31.5 seconds — so a digit that only changes when
 * the cent changes looks broken, and one that creeps the whole time is never quite on its
 * baseline. The wheel therefore holds the digit and rolls over the last stretch: legible
 * at a glance, visibly counting, and rounded down so it never claims a cent more than the
 * figure really is.
 *
 * Nothing is added up over time. Every frame recomputes from the constant, so a tab that
 * slept for an hour comes back to the right number, and the same instant always shows the
 * same value.
 *
 * The posts the figure rests on are folded away: the number is the claim, and the evidence
 * is there for whoever wants it, not in the way of whoever does not.
 */
export function BountyCounter() {
  // Frozen at mount: what the number was when the page was opened, for the label a
  // screen reader hears and for the tooltip. The visible line stays short.
  const [openedAt] = useState(() => Date.now())
  const [first] = useState(() => wheelOf(bountyAt(openedAt)))

  const wheelRef = useRef<HTMLSpanElement | null>(null)
  const headRef = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    const wheel = wheelRef.current
    const head = headRef.current
    if (!wheel || !head) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    let frame = 0
    let headText = ''

    const draw = () => {
      const value = wheelOf(bountyAt(Date.now()))
      const t = Math.min(1, Math.max(0, (value.fraction - ROLL_FROM) / (1 - ROLL_FROM)))
      const eased = t * t * (3 - 2 * t)
      const turn = reduced ? value.digit : value.digit + eased
      wheel.style.transform = `translateY(${-turn.toFixed(4)}em)`
      if (value.head !== headText) {
        head.textContent = value.head
        headText = value.head
      }
      frame = requestAnimationFrame(draw)
    }

    draw()
    return () => cancelAnimationFrame(frame)
  }, [])

  // Local comparison, not a decision: the panel is on paper by default so it can be seen
  // in place, and ?tone=dark gives the old one back. One line to remove when one is chosen.
  const tone =
    typeof location === 'undefined'
      ? 'paper'
      : (new URLSearchParams(location.search).get('tone') ?? 'paper')
  const inverted = tone !== 'dark'

  // A link to #bounty is meant to land on the panel, but the page is rendered after the
  // browser has already looked for the anchor, so nothing would scroll on its own.
  useEffect(() => {
    if (typeof location === 'undefined' || location.hash !== '#bounty') return
    document.getElementById('bounty')?.scrollIntoView({ block: 'start' })
  }, [])

  const snapshot = formatBounty(bountyAt(openedAt))

  return (
    <section
      className="border-y border-rule/40 bg-hero/80 pb-16 pt-16"
      style={inverted ? PAPER : undefined}
    >
      <div className="mx-auto w-full max-w-5xl px-4 text-center sm:px-6">
        <p className="eyebrow">From SupraLabs’ CEO</p>
        <h2 className="mt-2 font-serif text-2xl leading-tight text-ink">The Tobkin Bounty</h2>

        <div className="mt-9 flex flex-col items-center gap-7 sm:flex-row sm:items-start sm:justify-center sm:gap-0">
          <div className="sm:pr-14">
            <p className="eyebrow">Current bounty value</p>
            <p
              className="mt-2 font-serif text-[clamp(2.5rem,8.5vw,4.5rem)] leading-none text-ink tnum"
              aria-label={`The Tobkin Bounty: ${snapshot}, as of ${formatStamp(openedAt)}`}
              title={`as of ${formatStamp(openedAt)} — ${snapshot}`}
            >
              <span aria-hidden="true">$</span>
              <span aria-hidden="true" ref={headRef}>
                {first.head}
              </span>
              <span
                aria-hidden="true"
                className="relative inline-block overflow-hidden text-left align-text-bottom"
                style={{
                  width: '1ch',
                  // Exactly one em: the window has to end where the digit's box ends, or the
                  // digit rolling out stays visible below the baseline and reads as a stray
                  // glyph. The ink sits between 20 % and 75 % of the cell, so the fade only
                  // ever touches the edges of a digit that is caught mid-roll.
                  height: '1em',
                  lineHeight: 1,
                  maskImage:
                    'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, transparent 0%, #000 8%, #000 92%, transparent 100%)',
                }}
              >
                <span
                  ref={wheelRef}
                  className="absolute left-0 top-0 block will-change-transform"
                  style={{ transform: `translateY(${-first.digit}em)` }}
                >
                  {WHEEL.map((digit, index) => (
                    <span key={index} className="block" style={{ height: '1em', lineHeight: 1 }}>
                      {digit}
                    </span>
                  ))}
                </span>
              </span>
            </p>
          </div>

          <div className="border-t border-rule/60 pt-6 sm:border-t-0 sm:border-l sm:border-rule/60 sm:pl-14 sm:pt-0">
            <p className="eyebrow">Current User Recovery (SupraLabs)</p>
            {/* Same size as the figure on the left on purpose: the pair is the argument,
                and a small zero next to a large number reads as a footnote. */}
            <p className="mt-2 font-serif text-[clamp(2.5rem,8.5vw,4.5rem)] leading-none text-ink tnum">
              $0
            </p>
          </div>
        </div>

        <p className="mx-auto mt-7 max-w-xl text-sm leading-relaxed text-ink">
          $100,000 growing by 10% a year on top of inflation.
        </p>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-ink-faint">
          Counted from 16 July 2026, 11:32 UTC. Displayed figure not inflation adjusted.
        </p>
      </div>

      <details className="group mx-auto mt-10 w-full max-w-5xl px-4 sm:px-6">
        <summary className="eyebrow flex cursor-pointer list-none items-center justify-center gap-2 [&::-webkit-details-marker]:hidden hover:text-ink-soft">
          Where does the bounty originate from?
          <svg
            aria-hidden="true"
            viewBox="0 0 12 8"
            className="h-[6px] w-3 fill-none stroke-current transition-transform duration-200 group-open:rotate-180"
            strokeWidth="1.5"
          >
            <path d="M1 1.5 6 6.5l5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </summary>

        <ul className="mt-6 grid gap-px overflow-hidden border-y border-rule/60 sm:grid-cols-2">
          {POSTS.map((post) => (
            <li
              key={post.url}
              className="flex flex-col border-t border-rule/60 py-5 first:border-t-0 sm:border-t-0 sm:border-l sm:px-6 sm:first:border-l-0"
            >
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <p className="text-[0.6875rem] leading-snug text-ink-faint">
                  SupraLabs’ CEO{' '}
                  <a
                    href="https://x.com/JoshuaTobkin"
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline decoration-rule underline-offset-4 transition-colors hover:text-ink-soft"
                  >
                    @JoshuaTobkin
                  </a>{' '}
                  on X
                </p>
                <p className="ml-auto text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-ink-faint tnum">
                  {post.day}, {post.time}
                </p>
              </div>
              <blockquote
                className="mt-3 whitespace-pre-line font-serif text-[0.9375rem] leading-relaxed text-ink-soft"
                // The top is cut, so the top fades: the text says it continues without a
                // rule, a badge or an arrow. The bottom ends on its own ellipsis and stays
                // solid.
                style={{
                  maskImage: 'linear-gradient(to bottom, transparent 0, #000 2rem, #000 100%)',
                  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 2rem, #000 100%)',
                }}
              >
                {post.segments.map((segment, index) =>
                  segment.mark ? (
                    <span key={index} className="text-accent">
                      {segment.text}
                    </span>
                  ) : (
                    <span key={index}>{segment.text}</span>
                  ),
                )}
              </blockquote>
              <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-4 text-[0.625rem] uppercase tracking-[0.14em]">
                <a
                  href={post.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-ink-faint underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                >
                  Full post
                </a>
                <a
                  href={post.archive}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-ink-faint underline decoration-rule underline-offset-4 transition-colors hover:text-ink"
                >
                  Archived
                </a>
              </p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
