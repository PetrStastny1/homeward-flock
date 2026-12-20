import data from '../src/content/levels.json' with { type: 'json' }
import type { LevelSpec } from '../src/game/logic/level.ts'
import { playLevel } from './levelsim.ts'
import { NO_BUILDINGS } from '../src/game/logic/salas.ts'
const levels = (data as unknown as { levels: LevelSpec[] }).levels
const n = Number(process.argv[2]); const style = (process.argv[3] ?? 'careful') as 'careful'
for (let r = 0; r < Number(process.argv[4] ?? 4); r++) {
  const p = playLevel(levels[n - 1], style, 300 + r, { ...NO_BUILDINGS, dairy: n >= 10 ? 1 : 0 })
  console.log(r, 'home', p.home, '/', p.total, 'ran', p.ranAway, 'chased', p.chased, 'slipped', p.slippedIn, 'wool', p.wool.toFixed(1), 'cab', p.cabbageCost, 'ram', p.ramWool.toFixed(2), 'homeAt', p.homeAt.toFixed(0), 'end', p.time.toFixed(0), 'goal', p.goalMet, 'stars', p.stars)
}
