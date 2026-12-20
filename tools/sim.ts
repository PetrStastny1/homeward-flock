// Plays days with the simple one-thumb bot on the pure logic and prints the kill-criteria numbers.
// Usage: node tools/sim.ts [runs] [careful|naive|greedy|safe|human|linger] [margin seconds; linger: seconds late]   (ASSIST=0: auto-defend off)
import { thumbInput, createThumbBot, type BotStyle } from '../src/game/logic/bot.ts'
import { UPGRADES } from '../src/game/logic/config.ts'
import { advance, createDay, type DayResult } from '../src/game/logic/day.ts'
import { NEW_PROGRESS, buyUpgrade, completeDay, type Progress } from '../src/game/logic/economy.ts'

const runs = Number(process.argv[2] ?? 30)
const style = (process.argv[3] ?? 'careful') as BotStyle

function playDay(progress: Progress, seed: number): DayResult {
  const state = createDay({ day: progress.day, seed, upgrades: progress.upgrades, assist: process.env.ASSIST !== '0' })
  const bot = createThumbBot(seed, style, process.argv[4] === undefined ? undefined : Number(process.argv[4]))
  // v6: how much day time each wolf encounter costs (from the shepherd setting off after a wolf until he is
  // back with the flock), and when the flock set off home against the safe departure.
  let chaseFrom = -1
  let homeAt = -1
  while (!state.result) {
    const events = advance(state, 1 / 30, (s) => thumbInput(bot, s))
    const sh = state.shepherd
    if (chaseFrom < 0 && sh.chase >= 0) chaseFrom = state.time
    if (chaseFrom >= 0 && sh.chase < 0 && (state.flock.out === 0 || Math.hypot(sh.x - state.flock.x, sh.y - state.flock.y) <= state.flock.spread + 6)) {
      encounters.push(state.time - chaseFrom)
      chaseFrom = -1
    }
    if (homeAt < 0 && (state.homing || events.some((e) => e.type === 'homing'))) {
      homeAt = state.time
      departSlack.push(state.home.departAt - state.time)
    }
  }
  return state.result
}

const DAYS = Number(process.env.DAYS ?? 3)
const encounters: number[] = []
const departSlack: number[] = []
const perDay: { home: number; total: number; wool: number; coins: number; chased: number; ran: number; slipped: number; time: number }[][] = Array.from({ length: DAYS }, () => [])
const bought: Record<string, number[]> = {}
for (let r = 0; r < runs; r++) {
  let progress = NEW_PROGRESS
  for (let d = 0; d < DAYS; d++) {
    const seed = 1000 + r * 7 + d
    const result = playDay(progress, seed)
    const done = completeDay(progress, result)
    perDay[d].push({ home: result.home, total: result.total, wool: result.wool, coins: done.earned, chased: result.chased, ran: result.ranAway, slipped: result.slippedIn, time: 0 })
    progress = done.progress
    // Buy the cheapest affordable upgrades, like a player would after a good day.
    for (const u of UPGRADES) {
      const next = buyUpgrade(progress, u.id)
      if (next) (bought[u.id] ??= []).push(d + 1)
      progress = next ?? progress
    }
  }
}
for (let d = 0; d < DAYS; d++) {
  const rows = perDay[d]
  const share = rows.map((r) => r.home / r.total).sort((a, b) => a - b)
  const mean = (f: (r: (typeof rows)[0]) => number) => (rows.reduce((a, r) => a + f(r), 0) / rows.length).toFixed(1)
  const passing = share.filter((s) => s >= 0.8).length
  console.log(`day ${d + 1}: home ${(share.reduce((a, b) => a + b, 0) / share.length * 100).toFixed(0)}% mean, ${(share[Math.floor(share.length / 2)] * 100).toFixed(0)}% median, min ${(share[0] * 100).toFixed(0)}%, ≥80% in ${passing}/${rows.length}; chased ${mean((r) => r.chased)}, left out ${mean((r) => r.ran)}, slipped in at night ${mean((r) => r.slipped)}, wool ${mean((r) => r.wool)}, coins ${mean((r) => r.coins)}`)
}
for (const u of UPGRADES) {
  const days = bought[u.id] ?? []
  console.log(`${u.id} (${u.price}): bought in ${days.length}/${runs} runs, mean after day ${days.length ? (days.reduce((a, b) => a + b, 0) / days.length).toFixed(1) : '-'}`)
}
if (encounters.length) {
  encounters.sort((a, b) => a - b)
  console.log(`wolf encounters: ${encounters.length}, cost mean ${(encounters.reduce((a, b) => a + b, 0) / encounters.length).toFixed(1)} s, p90 ${encounters[Math.floor(encounters.length * 0.9)].toFixed(1)} s, max ${encounters[encounters.length - 1].toFixed(1)} s`)
}
if (departSlack.length) console.log(`Home pressed: mean ${(departSlack.reduce((a, b) => a + b, 0) / departSlack.length).toFixed(1)} s before the safe departure (${departSlack.length} days)`)
