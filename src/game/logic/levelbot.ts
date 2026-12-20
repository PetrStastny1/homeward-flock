import { RAM_FLEECE } from './config.ts'
import type { DayInput, DayState } from './day.ts'
import { lostLambs } from './events.ts'
import { goalProgress } from './goals.ts'
import { pursuable } from './pursuit.ts'
import { seeded } from './rng.ts'
import { grassAt, KIND, tileIndex, type Patch } from './valley.ts'
import type { Vec } from './vec.ts'

/**
 * v1 level bots, one thumb with taps, for `npm run levels` (goal targets, star thresholds, the level checks) and
 * the economy sims. They read the screen like a player: the goal, the meadows, the wolves, the lambs blinking on
 * the map, the home call. They go home with the Home button on the home call (the banner, muted).
 *
 * careful: plans for the goal (clover for cheese, the alpine meadow for the ram, herb bunches, lambs first),
 *   moves on when a meadow is grazed out, whistles a spread flock in, answers wolves near the flock.
 * human: the same plan, but runs after every wolf a second after it shows and never whistles (how Petr plays).
 * naive: walks the flock to the nearest good meadow and stays there all day (Petr's "one pasture and back").
 */
export type LevelBotStyle = 'careful' | 'human' | 'naive'

export interface LevelBot {
  style: LevelBotStyle
  rand: () => number
  decidedAt: number
  liftedUntil: number
  seen: Map<number, number>
  /** The meadow the flock is headed for or grazing. */
  meadow: Patch | null
  checkedAt: number
}

const REACTION = 0.5
const HUMAN_REACTION = 1
const RETAP = 3

export function createLevelBot(seed: number, style: LevelBotStyle = 'careful'): LevelBot {
  return { style, rand: seeded(seed ^ 0x1e7e1), decidedAt: -1, liftedUntil: 0, seen: new Map(), meadow: null, checkedAt: -99 }
}

const NONE: DayInput = { target: null, dir: null, whistle: false, sendDog: null }

/** Mean grass value left on a meadow, weighted for what the day wants. */
function meadowValue(state: DayState, p: Patch): number {
  const v = state.valley
  let sum = 0
  let n = 0
  for (let k = 0; k < 13; k++) {
    const a = k * 2.4
    const r = k === 0 ? 0 : p.r * (0.25 + 0.5 * ((k % 3) / 2))
    sum += grassAt(v, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)
    n++
  }
  let value = (sum / n) * Math.min(1.8, p.quality)
  const goal = state.level!.goal
  const progress = goalProgress(state)
  if (goal.type === 'cheese' && p.kind === 'clover' && progress.value < goal.target + 1) value *= 3
  if (goal.type === 'ram' && p.kind === 'alpine') {
    const ram = state.sheep.find((s) => s.kind === 'ram')
    if (ram && ram.wool < RAM_FLEECE + 0.1) value *= 4
  }
  if (goal.type === 'herbs' && p.kind === 'herbs' && !progress.done) value *= 4
  if (p.kind === 'clover' && state.perks.dairy > 0) value *= 1.3
  return value
}

/** Seconds of walking at the travel pace between two points (straight line, a little slack for paths). */
const walk = (a: Vec, b: Vec) => (Math.hypot(a.x - b.x, a.y - b.y) * 1.15) / 5.4

function chooseMeadow(state: DayState, bot: LevelBot): Patch | null {
  const { valley, flock } = state
  const from = state.flock.out > 0 ? flock : state.shepherd
  const gate = { x: (valley.gate.x0 + valley.gate.x1) / 2, y: valley.gate.y }
  const left = state.home.departAt - state.time
  if (bot.style === 'naive') {
    if (bot.meadow) return bot.meadow
    // The nearest meadow that looks good this morning, all day.
    return valley.patches.filter((p) => meadowValue(state, p) >= 0.4).reduce((a, b) => (Math.hypot(b.x - gate.x, b.y - gate.y) < Math.hypot(a.x - gate.x, a.y - gate.y) ? b : a))
  }
  let best: Patch | null = null
  let bestScore = -1
  for (const p of valley.patches) {
    const there = walk(from, p)
    const back = walk(p, gate)
    // Worth it only if there is time to graze there and still make the home call.
    const grazeTime = left - there - Math.max(0, back - walk(from, gate)) - 8
    if (grazeTime < 12 && p !== bot.meadow) continue
    const score = (meadowValue(state, p) * Math.min(1, grazeTime / 40)) / (1 + there / 45)
    if (score > bestScore) {
      bestScore = score
      best = p
    }
  }
  return best
}

export function levelBotInput(bot: LevelBot, state: DayState): DayInput {
  const t = state.time
  const { shepherd, flock } = state
  const careful = bot.style === 'careful'
  const human = bot.style === 'human'
  for (const w of state.wolves) {
    const id = w.id
    if (!pursuable(w)) bot.seen.delete(id)
    else if (!bot.seen.has(id)) bot.seen.set(id, t)
  }
  if (t < bot.liftedUntil) return NONE
  if (t - bot.decidedAt < REACTION && state.started) return NONE

  // Wolves first.
  if (human || careful) {
    let wolf = -1
    let wolfDist = Infinity
    for (const w of state.wolves) {
      const since = bot.seen.get(w.id)
      if (since === undefined || t - since < (human ? HUMAN_REACTION : 0.5)) continue
      const d = Math.hypot(w.x - shepherd.x, w.y - shepherd.y)
      // The careful player answers every wolf coming for the flock, and any wolf driving a sheep off.
      const near = w.state === 'herding' ? d < 60 : Math.hypot(w.x - flock.x, w.y - flock.y) < 40
      if ((human || near) && d < wolfDist) {
        wolfDist = d
        wolf = w.id
      }
    }
    if (wolf >= 0) {
      bot.decidedAt = t
      return shepherd.chase === wolf ? NONE : { ...NONE, chase: wolf }
    }
  }
  if (state.homing) return NONE
  if (state.home.called) {
    bot.decidedAt = t
    return { ...NONE, home: true }
  }
  bot.decidedAt = t

  // A spread flock (fog, cabbage, after a wolf): the whistle.
  const c = state.valley.cabbage
  const inCabbage = !!c && state.sheep.some((s) => s.state === 'out' && s.x > c.x0 && s.x < c.x1 && s.y > c.y0 && s.y < c.y1)
  if (careful && state.whistle.cooldown === 0 && flock.out > 0 && (flock.spread > 9 || inCabbage)) {
    bot.liftedUntil = t + 0.3
    return { ...NONE, whistle: true }
  }
  const lag = Math.hypot(flock.x - shepherd.x, flock.y - shepherd.y)
  // Walking back to the flock after a wolf: let him.
  if (shepherd.dest && lag > 14 && !state.travel) return NONE

  // Lost lambs: fetch them early in the day (the flock comes along), while there is time to spare.
  if (bot.style !== 'naive' && lostLambs(state) > 0 && state.home.departAt - t > 50) {
    let lamb: Vec | null = null
    let d = Infinity
    for (const l of state.lambs) {
      if (l.state !== 'lost') continue
      const dl = Math.hypot(l.x - shepherd.x, l.y - shepherd.y)
      if (dl < d) {
        d = dl
        lamb = l
      }
    }
    if (lamb) return tap(bot, state, lamb)
  }

  // The meadow: re-chosen every few seconds, and as soon as the current one is grazed out.
  if (!bot.meadow || t - bot.checkedAt > 4) {
    bot.checkedAt = t
    const next = chooseMeadow(state, bot)
    if (next && next !== bot.meadow) {
      const here = bot.meadow ? meadowValue(state, bot.meadow) : 0
      // Stay unless the new one is clearly better (no ping-pong between two meadows).
      if (!bot.meadow || meadowValue(state, next) > here * 1.5 + 0.02) bot.meadow = next
    }
  }
  const meadow = bot.meadow
  if (!meadow) return NONE
  const onMeadow = Math.hypot(meadow.x - shepherd.x, meadow.y - shepherd.y) < meadow.r * 0.6
  // Herbs: walk the bunches of the meadow the flock is on.
  if (bot.style !== 'naive' && (onMeadow || Math.hypot(meadow.x - shepherd.x, meadow.y - shepherd.y) < meadow.r + 6)) {
    let herb = -1
    let d = 14
    state.valley.herbs.forEach((h, i) => {
      if (state.herbsPicked[i]) return
      const dh = Math.hypot(h.x - shepherd.x, h.y - shepherd.y)
      if (dh < d) {
        d = dh
        herb = i
      }
    })
    if (herb >= 0) return tap(bot, state, state.valley.herbs[herb])
  }
  if (careful && lag > 14 && !state.travel) return tap(bot, state, shepherd)
  if (onMeadow) {
    // Stand in the meadow, drifting to where the grass is (the flock spreads round him).
    const i = tileIndex(state.valley, shepherd.x, shepherd.y)
    const lush = i >= 0 && state.valley.kind[i] !== KIND.cabbage ? grassAt(state.valley, shepherd.x, shepherd.y) : 0
    if (lush < 0.15 && careful) {
      const best = bestSpot(state, meadow)
      return tap(bot, state, best)
    }
    return tap(bot, state, lag > 8 ? flock : shepherd)
  }
  return tap(bot, state, meadow)
}

/** The lushest spot of a meadow (nine probes). */
function bestSpot(state: DayState, p: Patch): Vec {
  let best: Vec = p
  let value = -1
  for (let k = 0; k < 9; k++) {
    const a = k * 0.7
    const r = k === 0 ? 0 : p.r * 0.55
    const q = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }
    const v = grassAt(state.valley, q.x, q.y)
    if (v > value) {
      value = v
      best = q
    }
  }
  return best
}

function tap(bot: LevelBot, state: DayState, goal: Vec): DayInput {
  const { shepherd } = state
  if (goal === shepherd) {
    if (!shepherd.dest && shepherd.chase < 0 && state.started) return NONE
    return { ...NONE, goto: { x: shepherd.x, y: shepherd.y } }
  }
  const current = shepherd.dest
  if (current && shepherd.chase < 0 && Math.hypot(goal.x - current.x, goal.y - current.y) < RETAP) return NONE
  if (!current && Math.hypot(goal.x - shepherd.x, goal.y - shepherd.y) < RETAP) return NONE
  return { ...NONE, goto: { x: goal.x + (bot.rand() - 0.5) * 1.2, y: goal.y + (bot.rand() - 0.5) * 1.2 } }
}
