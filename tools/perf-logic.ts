// CPU cost of one logic step with a 40-sheep flock, all three wolves out. Usage: node tools/perf-logic.ts
import { createThumbBot, thumbInput } from '../src/game/logic/bot.ts'
import { STEP } from '../src/game/logic/config.ts'
import { createDay, step, type DayEvent } from '../src/game/logic/day.ts'

const state = createDay({ day: 3, seed: 7, sheep: 40 })
const bot = createThumbBot(7, 'careful', -20)
const events: DayEvent[] = []
let steps = 0
let ms = 0
const samples: number[] = []
while (!state.result) {
  const t0 = performance.now()
  step(state, thumbInput(bot, state), events)
  const dt = performance.now() - t0
  ms += dt
  steps++
  if (state.time > 20) samples.push(dt)
  events.length = 0
}
samples.sort((a, b) => a - b)
console.log(`40 sheep: ${steps} steps, mean ${(ms / steps).toFixed(3)} ms/step, p99 ${samples[Math.floor(samples.length * 0.99)].toFixed(3)} ms/step (${(1 / STEP).toFixed(0)} steps per second of play)`)
