// Herding chapter check: plays every herding level with the herding bot (src/game/logic/herdbot.ts) on several
// seeds and prints the win rate, sheep penned, sheep lost and the time used, against the level's length and par.
// Usage: node tools/herd-levels.ts [runs]   (LEVELS=1,3 for some levels only; NOLIMIT=1 plays without the clock)
import data from '../src/content/levels.json' with { type: 'json' }
import { createDay, step, type DayEvent } from '../src/game/logic/day.ts'
import { herdLevels } from '../src/game/logic/herdCampaign.ts'
import { herdInput } from '../src/game/logic/herdbot.ts'
import type { LevelSpec } from '../src/game/logic/level.ts'
import { NO_BUILDINGS, perksFor } from '../src/game/logic/salas.ts'

const RUNS = Number(process.argv[2] ?? 8)
const REACT = Number(process.env.REACT ?? 0)
const only = process.env.LEVELS ? process.env.LEVELS.split(',').map(Number) : null
const levels = herdLevels((data as unknown as { levels: LevelSpec[] }).levels)

const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]
for (const base of levels) {
  if (only && !only.includes(base.id)) continue
  const wins: number[] = []
  const times: number[] = []
  const penned: number[] = []
  const lost: number[] = []
  const stars: number[] = []
  for (let r = 0; r < RUNS; r++) {
    const level: LevelSpec = { ...base, seed: base.seed + r * 7919, length: process.env.NOLIMIT ? 600 : base.length }
    const state = createDay({ day: level.id, seed: level.seed, level, perks: perksFor(NO_BUILDINGS) })
    const events: DayEvent[] = []
    let guard = 0
    while (!state.result && guard++ < 60 * 700) step(state, herdInput(state, REACT), events)
    const res = state.result!
    wins.push(res.goalMet ? 1 : 0)
    times.push(state.time)
    penned.push(res.home)
    lost.push(res.chased)
    stars.push(res.stars)
  }
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
  console.log(
    `L${base.id} sheep ${base.sheep} need ${base.goal.target} wolves ${base.wolves} | win ${Math.round(mean(wins) * 100)}%  penned ${mean(penned).toFixed(1)}  lost ${mean(lost).toFixed(1)}  stars ${mean(stars).toFixed(1)} | time p50 ${pct(times, 0.5).toFixed(0)} p80 ${pct(times, 0.8).toFixed(0)} max ${Math.max(...times).toFixed(0)} (length ${base.length}, par ${base.herd!.par})`,
  )
}
