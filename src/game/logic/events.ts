import { FOG_FADE, HERB_PICK, LAMB_FIND, LAMB_SPEED, NIGHT_HOME_RADIUS, PEN } from './config.ts'
import type { Body, DayEvent, DayState } from './day.ts'
import { pushOut } from './valley.ts'

/**
 * v1 events, all readable without sound (Petr: most people play muted): a lost lamb (blinking on the map and at
 * the screen edge, shaking behind a bush), the neighbour's cabbage field (fence, scarecrow, coins flying off while
 * sheep are in it), fog (the valley greys out beyond the shepherd, the bell ewe's bell and the wolves' eyes still
 * show). Herb bunches on the herb meadows are picked by walking past them.
 */

export interface Lamb extends Body {
  id: number
  /** lost: waiting where it got lost; following: trotting after the shepherd; home: in the pen. */
  state: 'lost' | 'following' | 'home'
}

function insidePen(x: number, y: number): boolean {
  return x > PEN.x0 && x < PEN.x1 && y > PEN.y0 && y < PEN.y1
}

export function stepEvents(state: DayState, dt: number, events: DayEvent[]): void {
  const level = state.level!
  const sh = state.shepherd
  // Fog thickens in and thins out over FOG_FADE seconds.
  if (level.fog) {
    const f = state.time / state.length
    const want = f >= level.fog.from && f < level.fog.to ? 1 : 0
    const before = state.fog
    state.fog = Math.min(1, Math.max(0, state.fog + (want ? 1 : -1) * (dt / FOG_FADE)))
    if (before === 0 && state.fog > 0) events.push({ type: 'fog', on: true })
    if (before > 0 && state.fog === 0) events.push({ type: 'fog', on: false })
  }

  // Lost lambs: found by walking up to them, then they trot after the shepherd and into the pen.
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  state.lambs.forEach((lamb, k) => {
    if (lamb.state === 'home') {
      lamb.vx = lamb.vy = 0
      return
    }
    if (lamb.state === 'lost') {
      if (Math.hypot(lamb.x - sh.x, lamb.y - sh.y) < LAMB_FIND) {
        lamb.state = 'following'
        events.push({ type: 'lambFound', lamb: lamb.id })
      }
      return
    }
    // Following: a spot just behind the shepherd (lambs fan out), or the gate and in once he is in the pen.
    const inPen = insidePen(sh.x, sh.y)
    const nearGate = Math.hypot(lamb.x - gateX, lamb.y - state.valley.gate.y) < 10
    const back = sh.heading + Math.PI + (k - (state.lambs.length - 1) / 2) * 0.6
    let gx = inPen || nearGate ? state.valley.home.x : sh.x + Math.cos(back) * 2.4
    let gy = inPen || nearGate ? state.valley.home.y : sh.y + Math.sin(back) * 2.4
    if ((inPen || nearGate) && lamb.y < state.valley.gate.y) {
      gx = gateX
      gy = state.valley.gate.y + 3
    }
    const dx = gx - lamb.x
    const dy = gy - lamb.y
    const d = Math.hypot(dx, dy)
    const v = d > 0.4 ? Math.min(LAMB_SPEED, d * 2.2) : 0
    lamb.vx += ((d > 1e-6 ? (dx / d) * v : 0) - lamb.vx) * Math.min(1, 8 * dt)
    lamb.vy += ((d > 1e-6 ? (dy / d) * v : 0) - lamb.vy) * Math.min(1, 8 * dt)
    lamb.x += lamb.vx * dt
    lamb.y += lamb.vy * dt
    if (Math.hypot(lamb.vx, lamb.vy) > 0.3) lamb.heading = Math.atan2(lamb.vy, lamb.vx)
    pushOut(state.valley, lamb, 0.4, false)
    if (insidePen(lamb.x, lamb.y)) {
      lamb.state = 'home'
      events.push({ type: 'lambHome', lamb: lamb.id })
    }
  })

  // Herb bunches: picked as the shepherd walks past.
  state.valley.herbs.forEach((h, i) => {
    if (!state.herbsPicked[i] && Math.hypot(h.x - sh.x, h.y - sh.y) < HERB_PICK) {
      state.herbsPicked[i] = true
      events.push({ type: 'herb', herb: i })
    }
  })

  // The neighbour's cabbage: every sheep-second in it costs coins; once a second a cue over one of them.
  const c = state.valley.cabbage
  if (c) {
    let inside = -1
    let n = 0
    for (const s of state.sheep) {
      if (s.state === 'out' && s.x > c.x0 && s.x < c.x1 && s.y > c.y0 && s.y < c.y1) {
        n++
        inside = s.id
      }
    }
    const before = Math.floor(state.cabbage)
    state.cabbage += n * dt
    if (n > 0 && Math.floor(state.cabbage) > before && Math.floor(state.time * 1.5) !== Math.floor((state.time - dt) * 1.5)) events.push({ type: 'cabbage', sheep: inside })
  }
}

/** Lambs the player still has to find, and how far the nearest one is from the shepherd. */
export function lostLambs(state: DayState): number {
  return state.lambs.filter((l) => l.state === 'lost').length
}

/** A lamb counts as home at nightfall when it is in the pen or following close to the gate. */
export function lambCounts(state: DayState, lamb: { x: number; y: number; state: string }): boolean {
  const gateX = (state.valley.gate.x0 + state.valley.gate.x1) / 2
  return lamb.state === 'home' || (lamb.state === 'following' && Math.hypot(lamb.x - gateX, lamb.y - state.valley.gate.y) < NIGHT_HOME_RADIUS)
}
