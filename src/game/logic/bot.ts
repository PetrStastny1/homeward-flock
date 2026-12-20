import { HOME_CALL_LEAD, PEN } from './config.ts'
import { pursuable } from './pursuit.ts'
import type { DayInput, DayState } from './day.ts'
import { seeded } from './rng.ts'
import type { Vec } from './vec.ts'

/**
 * A simple one-thumb player for the kill-criteria check, using the tap-to-move controls: it taps a spot on the
 * ground (or a wolf, or the shepherd to stop him), or the whistle. It looks again twice a second like a person
 * reacting, taps only when the plan changes, and aims a little off. It never commands the dog. Careful waits for the flock, answers wolves and fetches herded sheep; naive just walks its
 * route; greedy is careful but stays out until it is almost too late; safe is careful but skips the alpine meadow.
 *
 * v6, how Petr plays: human runs after every wolf it sees (a second after the wolf shows, like a person noticing
 * the arrow and tapping it), never whistles, and sets off home only when the home call shows (banner, glowing
 * Home button: visual cues only, the sound is assumed off), by pressing Home. linger is the same player who
 * ignores the call and presses Home LINGER seconds late.
 */
export type BotStyle = 'careful' | 'naive' | 'greedy' | 'safe' | 'human' | 'linger'

export interface ThumbBot {
  /** careful: waits for the flock, whistles, walks at wolves. greedy: the same, but stays out late. */
  careful: boolean
  /** Seconds of slack kept for the walk home. */
  margin: number
  /** Skips the alpine meadow (and its early wolf) for the best ordinary one. */
  safe: boolean
  rand: () => number
  /** Spot last tapped, and when it was decided. */
  held: Vec | null
  decidedAt: number
  /** Thumb lifted for a whistle tap until this time. */
  liftedUntil: number
  phase: 'out' | 'graze' | 'home' | 'inside'
  insideSince: number
  /** v6 human / linger: wolf-reactive, goes home on the home call with the Home button. */
  human: boolean
  /** Seconds after the home call before it presses Home (0 for human). */
  linger: number
  /** Day clock when each wolf was first seen on its current run (it is chased from a second later). */
  seen: Map<number, number>
}

/** How late the lingering player presses Home after the home call. */
export const LINGER = 20
/** A person's delay between a wolf showing up and the tap on it. */
export const HUMAN_REACTION = 1

export function createThumbBot(seed: number, style: BotStyle = 'careful', margin?: number): ThumbBot {
  const human = style === 'human' || style === 'linger'
  return { careful: style !== 'naive' && !human, safe: style === 'safe', margin: margin ?? (style === 'greedy' ? -2 : style === 'naive' ? 5 : 12), rand: seeded(seed ^ 0x5eed), held: null, decidedAt: -1, liftedUntil: 0, phase: 'out', insideSince: 0, human, linger: style === 'linger' ? (margin ?? LINGER) : 0, seen: new Map() }
}

const REACTION = 0.5
/** A new goal this far from the current destination is worth another tap. */
const RETAP = 3

export function thumbInput(bot: ThumbBot, state: DayState): DayInput {
  if (bot.human) return humanInput(bot, state)
  const t = state.time
  const idle: DayInput = { target: null, dir: null, whistle: false, sendDog: null }
  if (t < bot.liftedUntil) return idle
  if (t - bot.decidedAt < REACTION && state.started) return idle
  bot.decidedAt = t
  const { shepherd, flock, valley } = state
  const gate = { x: (valley.gate.x0 + valley.gate.x1) / 2, y: valley.gate.y }
  const patch = valley.patches.filter((p) => !(bot.safe && p.prize)).reduce((a, b) => (b.quality > a.quality ? b : a))
  const lag = Math.hypot(flock.x - shepherd.x, flock.y - shepherd.y)
  const remaining = state.length - state.time
  const homeDistance = Math.hypot(flock.x - gate.x, flock.y - gate.y)
  // Leave when the walk home (flock pace about 4 m/s, with slack) fills what is left of daylight (the moonlit grace is not planned on).
  if ((bot.phase === 'out' || bot.phase === 'graze') && remaining < homeDistance / 4.2 + bot.margin) bot.phase = 'home'

  if (bot.careful && state.whistle.cooldown === 0 && flock.out > 0 && flock.spread > 9 && bot.phase !== 'inside') {
    bot.liftedUntil = t + 0.3
    bot.held = null
    return { target: null, dir: null, whistle: true, sendDog: null }
  }

  let goal: Vec = shepherd
  if (bot.careful) {
    // A sheep being driven off: go and get it. Otherwise walk at a wolf closing on the flock.
    const herder = state.wolves.find((w) => w.state === 'herding' && Math.hypot(w.x - shepherd.x, w.y - shepherd.y) < 30)
    if (herder) return chase(state, herder.id)
    const wolf = state.wolves.find((w) => w.state === 'stalking' && Math.hypot(w.x - flock.x, w.y - flock.y) < 18 && Math.hypot(w.x - shepherd.x, w.y - shepherd.y) < 30)
    if (wolf) return chase(state, wolf.id)
  }
  switch (bot.phase) {
    case 'out':
      if (Math.hypot(patch.x - shepherd.x, patch.y - shepherd.y) < patch.r * 0.5) bot.phase = 'graze'
      goal = bot.careful && lag > 13 ? shepherd : patch
      break
    case 'graze':
      // Stand in the meadow, drifting towards the flock if it spreads.
      goal = lag > 8 ? flock : shepherd
      break
    case 'home': {
      if (shepherd.y > PEN.y0 + 2) {
        bot.phase = 'inside'
        bot.insideSince = t
      }
      const nearGate = Math.hypot(gate.x - shepherd.x, gate.y - shepherd.y) < 8
      goal = bot.careful && lag > 15 && !nearGate ? shepherd : nearGate ? { x: gate.x, y: PEN.y1 - 3 } : { x: gate.x, y: gate.y - 3 }
      break
    }
    case 'inside': {
      goal = { x: gate.x, y: PEN.y1 - 3 }
      const outside = state.sheep.filter((s) => s.state === 'out')
      // Careful: if a few are still out after a while, go and fetch them.
      if (bot.careful && outside.length > 0 && t - bot.insideSince > 8 && remaining > 8) {
        const far = outside.reduce((a, b) => (Math.hypot(b.x - gate.x, b.y - gate.y) > Math.hypot(a.x - gate.x, a.y - gate.y) ? b : a))
        if (Math.hypot(far.x - gate.x, far.y - gate.y) > 12) {
          bot.phase = 'home'
          goal = far
        }
      }
      break
    }
  }
  return tap(bot, state, goal)
}

function chase(state: DayState, wolf: number): DayInput {
  if (state.shepherd.chase === wolf) return { target: null, dir: null, whistle: false, sendDog: null }
  return { target: null, dir: null, whistle: false, sendDog: null, chase: wolf }
}

/** Taps the goal if it differs from where the shepherd is already going; `goal === shepherd` means stop. */
function tap(bot: ThumbBot, state: DayState, goal: Vec): DayInput {
  const { shepherd } = state
  const none: DayInput = { target: null, dir: null, whistle: false, sendDog: null }
  if (goal === shepherd) {
    if (!shepherd.dest && shepherd.chase < 0 && state.started) return none
    bot.held = { x: shepherd.x, y: shepherd.y }
    return { ...none, goto: bot.held }
  }
  const current = shepherd.dest
  if (current && shepherd.chase < 0 && Math.hypot(goal.x - current.x, goal.y - current.y) < RETAP) return none
  if (!current && Math.hypot(goal.x - shepherd.x, goal.y - shepherd.y) < RETAP) return none
  bot.held = { x: goal.x + (bot.rand() - 0.5) * 1.5, y: goal.y + (bot.rand() - 0.5) * 1.5 }
  return { ...none, goto: bot.held }
}

/**
 * The human-like player (v6). Wolves first: every wolf on its way in, hunting or driving a sheep off is chased
 * from HUMAN_REACTION s after it showed. Home: the Home button, pressed when the home call shows (or LINGER s later).
 * Otherwise it walks the flock out to the best meadow and stands there, like the careful bot without the whistle.
 */
function humanInput(bot: ThumbBot, state: DayState): DayInput {
  const t = state.time
  const none: DayInput = { target: null, dir: null, whistle: false, sendDog: null }
  for (const w of state.wolves) {
    const id = w.id
    if (!pursuable(w)) bot.seen.delete(id)
    else if (!bot.seen.has(id)) bot.seen.set(id, t)
  }
  if (t - bot.decidedAt < HUMAN_REACTION && state.started) return none
  const { shepherd, flock, valley } = state
  // The nearest wolf seen long enough ago to have been noticed.
  let wolf = -1
  let wolfDist = Infinity
  for (const w of state.wolves) {
    const since = bot.seen.get(w.id)
    if (since === undefined || t - since < HUMAN_REACTION) continue
    const d = Math.hypot(w.x - shepherd.x, w.y - shepherd.y)
    if (d < wolfDist) {
      wolfDist = d
      wolf = w.id
    }
  }
  if (wolf >= 0) {
    if (shepherd.chase === wolf) return none
    bot.decidedAt = t
    return { ...none, chase: wolf }
  }
  if (state.homing) return none
  if (state.home.called && (bot.linger === 0 || t >= state.home.departAt - HOME_CALL_LEAD + bot.linger)) {
    bot.decidedAt = t
    bot.phase = 'home'
    return { ...none, home: true }
  }
  if (bot.phase === 'home') return none
  if (t - bot.decidedAt < REACTION && state.started) return none
  bot.decidedAt = t
  const patch = valley.patches.reduce((a, b) => (b.quality > a.quality ? b : a))
  const lag = Math.hypot(flock.x - shepherd.x, flock.y - shepherd.y)
  let goal: Vec = shepherd
  // Walking back to the flock after a wolf: let him.
  if (shepherd.dest && lag > 13) return none
  // Pulled off the meadow by a wolf: walk the flock back to it.
  if (bot.phase === 'graze' && Math.hypot(patch.x - shepherd.x, patch.y - shepherd.y) > patch.r + 4) bot.phase = 'out'
  if (bot.phase === 'out') {
    if (Math.hypot(patch.x - shepherd.x, patch.y - shepherd.y) < patch.r * 0.5) bot.phase = 'graze'
    goal = lag > 13 ? shepherd : patch
  } else goal = lag > 8 ? flock : shepherd
  return tap(bot, state, goal)
}
