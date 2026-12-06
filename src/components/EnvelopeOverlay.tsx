import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ENVELOPE_VIEW, EnvelopeSvg } from './EnvelopeSvg'

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(query.matches)
    const onChange = (event: MediaQueryListEvent): void => setReduced(event.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  return reduced
}

/** How much scrolling opens the envelope, in pixels. Short, so the flap is well up
 *  by the time the paper reaches the fold: the two cross at about two thirds of the
 *  flap's travel. */
const REVEAL_DISTANCE = 240
/** How much scrolling carries the envelope out of the viewport. It starts together
 *  with the reveal — the envelope sinks while its flap is still coming up. */
const EXIT_DISTANCE = 700

/** The body's proportions: 588 × 363 of the drawing's units. */
const BODY_ASPECT = 588 / 363

/** How much of the body stays below the viewport's bottom edge while the envelope
 *  is still closed. It hangs out of the frame from the start, as it always did. */
const BODY_HIDDEN = 0.32

/** Air kept between the hero's last line and anything drawn over the page. */
export const HERO_CLEARANCE = 28

export const envelopeHidden = (): number => BODY_HIDDEN

/** Whether the browser can run the envelope's motion as a scroll-driven animation.
 *
 *  If it can, the interpolation belongs to the compositor: it is evaluated against the
 *  scroll position itself, on the scrolling thread, so the envelope cannot lag behind the
 *  page. The script then only measures (once per layout) and reports the flap's side. If it
 *  cannot, the old frame loop drives it — same numbers, worse timing. */
const CSS_DRIVEN =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('animation-timeline: scroll()')

/** How much the envelope may rise on a phone, in pixels.
 *
 *  The addressees sit in two columns there now, which freed about 130px under the hero —
 *  the envelope may use some of it instead of leaving a band of empty page above the flap.
 *  The lift is always clamped by the hero clearance the placement already computes, so it
 *  can never carry the flap into the hero's own text.
 */
const PHONE_LIFT = 100

/** On a phone there is no room to watch an envelope open: the hero fills the screen
 *  and the body is only ~230px tall. There it starts open — the flap stands up into
 *  the hero — and scrolling only carries it away. */
export const envelopeOpensOnScroll = (viewportWidth: number): boolean => viewportWidth >= 640

/** Side breathing room for the envelope, so it never sits flush against the screen
 *  edge. Matches the overlay's `px-3`. */
const GUTTER = 12

export const envelopeGutter = (): number => GUTTER

/** The standing flap reaches 223 of the body's 363 units above the fold, so the
 *  envelope is not out of the frame until that much more has passed the bottom edge. */
const FLAP_UP = 223 / 363

/**
 * The envelope's *resting* geometry, in viewport coordinates, as `place()` last computed
 * it: where the fold sits when nothing has been scrolled, how tall the box is, how wide.
 *
 * The letter needs this to know where it starts, and it must not measure the live element:
 * the box carries a transform that grows with the scroll position, so a reading taken while
 * the page is scrolled describes a fold that is already on its way out — which is why the
 * paper moved when the page was reloaded mid-scroll.
 */
let restingGeometry: { fold: number; boxHeight: number; boxWidth: number } | null = null

export const envelopeRestingGeometry = (): typeof restingGeometry => restingGeometry

/** The whole way out, in body heights: the part still in view, then the flap above it.
 *  It depends on how much of the body hangs below the edge to begin with. */
export const envelopeTravel = (): number => 1 - BODY_HIDDEN + FLAP_UP + 0.04

/** The envelope's choreography in one place. The letter needs the same numbers to
 *  know where it should start: the envelope's size follows the viewport, so the
 *  distance the paper sits inside it cannot be a fixed number of pixels. */
export const ENVELOPE = {
  /** body width ÷ height */
  aspect: BODY_ASPECT,
  /** scroll distances */
  reveal: REVEAL_DISTANCE,
  exit: EXIT_DISTANCE,
  /** the drawing's widest, matching the overlay's `max-w-5xl` */
  maxWidth: 1024,
} as const

/**
 * The envelope, pinned to the bottom edge of the viewport — in two layers, with the
 * letter between them.
 *
 * The letter is real HTML in the document flow. It has to emerge in front of the
 * standing flap and behind the body, which is only possible if the drawing is split:
 * `back` holds the standing flap at z-10, `front` holds the body at z-30, and the
 * sheet sits at z-20. Both layers are fixed to the same box, so they move together.
 *
 * Once open, the envelope is carried down and out of the viewport so it stops
 * covering the letter.
 */
export function EnvelopeOverlay() {
  const front = useRef<HTMLDivElement | null>(null)
  const back = useRef<HTMLDivElement | null>(null)
  const shadow = useRef<HTMLDivElement | null>(null)
  const placed = useRef({ width: 0, top: 0, push: 0, heroBottom: -1, boxHeight: 0, shiftPx: 0 })
  const opensOnScrollAtMount = useRef(envelopeOpensOnScroll(window.innerWidth))
  const latest = useRef({ progress: opensOnScrollAtMount.current ? 0 : 1, exit: 0, lifted: !opensOnScrollAtMount.current })
  // on a phone the envelope is open from the first paint, so the flap is already up
  const [lifted, setLifted] = useState(() => !opensOnScrollAtMount.current)
  const reduced = usePrefersReducedMotion()
  const [opensOnScroll, setOpensOnScroll] = useState(opensOnScrollAtMount.current)

  useLayoutEffect(() => {
    // written straight onto the elements: a React render per frame repaints both
    // drawings and their filters, which an iPhone cannot keep up with
    let flapEl: SVGGElement | null = null
    /**
     * Where the hero's own text ends — the line nothing may be painted over.
     *
     * In document coordinates, not viewport ones: a viewport reading changes on every
     * scroll, which would make the offset below a function of the scroll position. The
     * constraint is a fact about the resting page, so it is measured like one.
     */
    const heroTextBottom = (): number => {
      const hero = document.querySelector<HTMLElement>('header.hero-height')
      if (!hero) return -1
      const lines = Array.from(hero.querySelectorAll<HTMLElement>('h1, p, ul, .eyebrow-mark')).filter(
        (el) => !el.classList.contains('sr-only') && el.getBoundingClientRect().height > 4,
      )
      return lines.length > 0
        ? Math.round(Math.max(...lines.map((el) => el.getBoundingClientRect().bottom))) + window.scrollY
        : -1
    }

    const place = (): void => {
      const box = front.current
      if (!box) return
      const width = window.innerWidth
      // the box's top before the drift transform, which then carries it down; the box
      // reaches from the open flap's tip to the body's bottom, so placing its bottom on
      // the viewport's edge leaves the body hanging out by the same amount as before
      const boxHeight = box.offsetHeight
      const top = Math.round(window.innerHeight - boxHeight)
      const shiftPx = BODY_HIDDEN * ENVELOPE_VIEW.bodyShare * boxHeight

      // The open flap stands up into the page and is painted above the hero, so its tip
      // must clear the hero's own text. On a narrow screen the address list is taller than
      // the space the viewport leaves above the tip, and the flap covered the last lines.
      // The fix is one constant offset, applied with the drift: the envelope's bottom edge
      // already hangs below the viewport, so a little more of the body costs nothing.
      const heroBottom = heroTextBottom()
      const wanted = heroBottom >= 0 ? heroBottom + HERO_CLEARANCE : -Infinity
      // What the envelope paints at its top *at rest*. With the flap open — a phone, where
      // it is open from the first paint — that is the box's own top edge, the tip of the
      // standing flap. With the flap closed — a wide screen before any scroll — the box's
      // upper part is the empty space the flap will stand in, and the first painted edge is
      // the body's top. The resting state, not the live one: the flap lifts halfway through
      // the scroll, and a live reading would drop the envelope 460px in a single frame.
      const restLifted = !envelopeOpensOnScroll(width)
      const paintedTop = top + shiftPx + (restLifted ? 0 : ENVELOPE_VIEW.bodyTopShare * boxHeight)
      // positive: the hero text forces the envelope down. negative: a phone lifts it into
      // the space the two-column addressee list left free, never past that clearance.
      const clearance = Math.max(0, Math.ceil(wanted - paintedTop))
      const slack = Math.max(0, Math.ceil(paintedTop - wanted))
      const lift = restLifted ? Math.min(PHONE_LIFT, slack) : 0
      const push = clearance - lift

      placed.current = { width, top, push, heroBottom, boxHeight, shiftPx }
      // The resting fold, in viewport coordinates: box top, the drift the envelope carries
      // even at rest, the clearance the hero forced on it, and the body's own offset inside
      // the box. No scroll term — this is a fact about the resting page, which is what makes
      // it safe to read from anywhere, including while the reader is scrolled halfway down.
      restingGeometry = {
        fold: top + shiftPx + push + ENVELOPE_VIEW.bodyTopShare * boxHeight,
        boxHeight,
        boxWidth: box.offsetWidth,
      }
      box.style.marginTop = `${top}px`
      if (back.current) back.current.style.marginTop = `${top}px`
      // Both ends of the drift, for the scroll-driven animation: the same numbers the
      // frame loop would have interpolated, just handed over once per layout instead.
      const driftFrom = (BODY_HIDDEN * ENVELOPE_VIEW.bodyShare * boxHeight + push).toFixed(2)
      const driftTo = (
        (BODY_HIDDEN + envelopeTravel()) * ENVELOPE_VIEW.bodyShare * boxHeight + push
      ).toFixed(2)
      for (const el of [box, back.current]) {
        if (!el) continue
        el.style.setProperty('--envelope-from', `${driftFrom}px`)
        el.style.setProperty('--envelope-to', `${driftTo}px`)
      }
      // the body's shadow on the page: a box shadow, not an SVG filter, which iOS
      // re-rasterises while the layer moves. It sits on the body's own rectangle behind
      // the letter — on the box it would outline the empty space the flap opens into,
      // and on the front layer it would fall across the fold onto the paper.
      const scale = box.offsetWidth / ENVELOPE_VIEW.width
      if (shadow.current) {
        shadow.current.style.boxShadow =
          `0 ${Math.round(14 * scale)}px ${Math.round(32 * scale)}px rgba(0, 0, 0, 0.55)`
      }
    }

    /** Whether the compositor moves the envelope. Reduced motion switches the animations
     *  off in the stylesheet, so there the script has to drive — and the first real scroll
     *  settles the question for a browser that claims the feature and then does nothing. */
    const driven = { current: CSS_DRIVEN && !reduced }
    const checked = { current: false }
    /** Where the page was when the compositor was last believed, and what it painted. */
    let seenAt = 0
    let seenTransform = ''

    const apply = (): void => {
      const { progress, exit } = latest.current

      // The fold's height above the bottom edge is measured once per width and then kept.
      // The hero is *not* measured here: a getBoundingClientRect on every frame forces a
      // layout on the main thread, which is half of why the drift stuttered on a phone. It
      // is re-measured when the layout can actually have changed — resize, fonts, observer.
      if (placed.current.width !== window.innerWidth || placed.current.boxHeight === 0) place()

      // in body heights, then as a share of the taller box — plus the offset that keeps the
      // flap off the hero's text (negative on a phone, where the envelope is lifted)
      const shiftPx =
        (BODY_HIDDEN + exit * envelopeTravel()) * ENVELOPE_VIEW.bodyShare * placed.current.boxHeight
      const transform = `translateY(${(shiftPx + placed.current.push).toFixed(2)}px)`

      // A browser can claim `animation-timeline` and still not run the animation on this
      // element. The transform is written by the compositor or by this loop, never both:
      // the first frame checks that the animation actually exists, and falls back if not.
      if (!checked.current) {
        checked.current = true
        const anims = typeof front.current?.getAnimations === 'function' ? front.current.getAnimations() : []
        // Reduced motion switches the animations off in the stylesheet, so the compositor
        // cannot be driving anything there whatever `getAnimations` reports.
        driven.current = CSS_DRIVEN && !reduced && anims.length > 0
        seenAt = window.scrollY
        seenTransform = front.current ? getComputedStyle(front.current).transform : ''
      }

      // A scroll-driven animation can be listed and still not advance — some machines
      // report support and then paint a frozen envelope over the letter. One real scroll
      // is enough to tell: if the transform did not move, the script takes over.
      if (driven.current && Math.abs(window.scrollY - seenAt) > 24) {
        const now = front.current ? getComputedStyle(front.current).transform : ''
        if (now === seenTransform) {
          driven.current = false
          if (front.current) front.current.style.transform = transform
          if (back.current) back.current.style.transform = transform
        }
        // checked and passed: never ask again
        seenAt = Number.NaN
      }

      // Compared against the inline style, not against a remembered value: React owns the
      // same property in its `style` prop, so any re-render puts its own transform back.
      // A cache would then believe the work was done and never write again — which is how
      // the envelope came to stand still in front of the letter with reduced motion.
      if (!driven.current) {
        if (front.current && front.current.style.transform !== transform) {
          front.current.style.transform = transform
        }
        if (back.current && back.current.style.transform !== transform) {
          back.current.style.transform = transform
        }
      }

      // the flap element is replaced when it changes layers, so the cache is checked.
      // `style.transform`, not the SVG attribute: the attribute re-rasterises the drawing
      // on every frame, the CSS transform is composited.
      if (!flapEl || !flapEl.isConnected) flapEl = document.querySelector<SVGGElement>('[data-flap]')
      // On a phone the flap never turns — the stylesheet says so, and the script must not
      // undo it: there the envelope is open from the first paint and only leaves.
      if (flapEl && !driven.current && opensOnScroll) {
        const flapTransform = `translateY(${(2 * 256 * progress).toFixed(2)}px) scaleY(${(1 - 2 * progress).toFixed(4)})`
        if (flapEl.style.transform !== flapTransform) flapEl.style.transform = flapTransform
      }

      // the flap changes sides once, when it passes vertical: that is the only thing
      // React has to be asked about again
      const nowLifted = progress >= 0.5
      if (nowLifted !== latest.current.lifted) {
        latest.current.lifted = nowLifted
        setLifted(nowLifted)
      }
    }

    const update = (): void => {
      // the envelope is fixed, so its viewport position never changes — both values
      // are simply how far the page has been scrolled. They start together.
      const scroll = window.scrollY
      const opens = envelopeOpensOnScroll(window.innerWidth)
      // The flap follows the scroll even with reduced motion: that is not an animation
      // running on its own, it is the page's own position — and skipping it leaves the
      // envelope open and standing in the middle of the hero.
      latest.current.progress = opens ? clamp01(scroll / REVEAL_DISTANCE) : 1
      latest.current.exit = clamp01(scroll / EXIT_DISTANCE)
      if (opens !== opensOnScroll) setOpensOnScroll(opens)
      apply()
    }

    // A frame loop, not a scroll listener: iOS delivers scroll events late and coalesced
    // while the page is coasting, so the page moved smoothly and the envelope trailed it.
    // Reading scrollY once per frame keeps the two in step.
    let frame = 0
    let idle = 0
    let running = false

    const tick = (): void => {
      const before = window.scrollY
      update()
      if (window.scrollY === before) {
        idle += 1
        if (idle > 12) {
          // a fifth of a second without movement: stop until the next scroll
          running = false
          return
        }
      } else {
        idle = 0
      }
      frame = requestAnimationFrame(tick)
    }

    const start = (): void => {
      if (running) return
      running = true
      idle = 0
      frame = requestAnimationFrame(tick)
    }

    const onScroll = (): void => start()
    const onResize = (): void => {
      update()
      start()
    }

    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)

    // The hero's height is an input, so it is watched: a late font, a wrapped title or a
    // seventh addressee must move the envelope with it, not leave a stale placement.
    /** Re-measure the hero, then paint: only where the layout can have changed. */
    const refresh = (): void => {
      place()
      apply()
    }
    const observer = new ResizeObserver(refresh)
    const hero = document.querySelector('header.hero-height')
    if (hero) observer.observe(hero)
    void document.fonts?.ready.then(refresh)
    // The hero's box is min-height-driven: its *text* can settle later (fonts, a wrapped
    // title) without the box resizing, so the observer above may never fire. Re-place on
    // the same schedule the paper uses, then leave it alone.
    //
    // `update`, not `apply`: a reload or a back-navigation restores the scroll position
    // after this effect has run and fires no scroll event for it, so the envelope would
    // otherwise paint as if the page were still at the top — closed, and in the wrong place.
    const timers = [
      setTimeout(() => {
        refresh()
        update()
      }, 120),
      setTimeout(() => {
        refresh()
        update()
      }, 600),
    ]
    const onPageShow = (): void => update()
    window.addEventListener('pageshow', onPageShow)

    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pageshow', onPageShow)
      observer.disconnect()
      timers.forEach(clearTimeout)
      cancelAnimationFrame(frame)
    }
  }, [reduced, opensOnScroll])

  const layer = (part: 'back' | 'front', z: string) => (
    /* Anchored from the top with a measured offset, not to the bottom edge: iOS keeps a
       fixed element inside the *visible* area, so a bottom-anchored envelope moved with
       the address bar every time it collapsed — that is what made the drift stutter. */
    <div aria-hidden="true" className={`pointer-events-none fixed inset-x-0 top-0 ${z}`}>
      {/* a little air at the sides, at every width: the envelope reaches past the
          letter's edges, but never touches the screen's */}
      <div className="relative mx-auto w-full max-w-5xl px-3">
        <div
          ref={part === 'front' ? front : back}
          data-envelope={part}
          className={`relative${CSS_DRIVEN ? ' envelope-drift' : ''}`}
          style={{
            aspectRatio: `${ENVELOPE_VIEW.width} / ${ENVELOPE_VIEW.height}`,
            marginBottom: '0',
            transform: `translateY(${(BODY_HIDDEN * ENVELOPE_VIEW.bodyShare * 100).toFixed(2)}%)`,
            willChange: 'transform',
          }}
        >
          <EnvelopeSvg part={part} progress={latest.current.progress} lifted={lifted} className="h-full w-full" />
          {/* the body's shadow, on the body's own rectangle: the box is taller than the
              body now, so a shadow on it would outline the space the flap opens into */}
          {part === 'back' ? (
            <div
              ref={shadow}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0"
              style={{ top: `${(ENVELOPE_VIEW.bodyTopShare * 100).toFixed(3)}%` }}
            />
          ) : null}
        </div>
      </div>
    </div>
  )

  return (
    <>
      {layer('back', 'z-10')}
      {layer('front', 'z-30')}
      {/* iOS Safari stops a fixed element at the bottom bar, so the envelope cannot reach
          behind it — but an element that touches the bar tints it with its own background
          colour. Only a touch device has that bar; on a desktop the strip would just be a
          dark band across the envelope's foot. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 toolbar-tint">
        <div className="mx-auto w-full max-w-5xl px-3">
          <div className="h-2 bg-page" />
        </div>
      </div>
    </>
  )
}
