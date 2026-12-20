// npm run levels: builds chapter 1 from the recipe (src/game/logic/campaign.ts), plays every level with the bots,
// sets the goal targets and the star thresholds from their results, checks the rules and writes
// src/content/levels.json (never edit that file by hand).
//
// Passes:
//  1. careful bot, no bought upgrades (only the gifts), RUNS runs: the goal target (wool, cheese, fog) is a
//     share of the 20th percentile, so a careful player without upgrades meets it in ≥ 80 % of runs;
//  2. economy: a careful player plays the chapter in order (replaying a lost level), buying the cheapest tier it
//     can after every level: the buildings it has at each level are the "expected upgrades";
//  3. careful bot with the expected upgrades: the third-star wool (60th percentile of the 2-star runs), the
//     3-star share; naive bot: its goal share.
// Usage: node tools/levels.ts [runs]   (LEVELS=3,5 to check some levels only, without writing; with MERGE=1 the
// checked levels replace theirs in the current src/content/levels.json, the others are kept as they are)
import { readFileSync, writeFileSync } from 'node:fs'
import { chapterDrafts, levelFromDraft } from '../src/game/logic/campaign.ts'
import type { DayResult } from '../src/game/logic/day.ts'
import { goalMet } from '../src/game/logic/goals.ts'
import type { LevelSpec } from '../src/game/logic/level.ts'
import { NO_BUILDINGS, type Buildings } from '../src/game/logic/salas.ts'
import { campaign } from './economy.ts'
import { Pool } from './pool.ts'

const RUNS = Number(process.argv[2] ?? 10)
const only = process.env.LEVELS ? process.env.LEVELS.split(',').map(Number) : null
const merge = !!only && process.env.MERGE === '1'
const FILE = new URL('../src/content/levels.json', import.meta.url)
/** Teaching levels ask for less than a careful player gets: a newcomer meets it too. */
const TARGET_SHARE = (n: number) => (n === 1 ? 0.4 : n <= 3 ? 0.55 : n <= 10 ? 0.75 : 0.85)

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]
}
const share = (xs: boolean[]) => xs.filter(Boolean).length / Math.max(1, xs.length)
const runs = (from: number) => Array.from({ length: RUNS }, (_, i) => from + i)

/** Gifts a player has when reaching level n (the first dairy comes with level 9's win). */
function gifts(n: number): Buildings {
  return { ...NO_BUILDINGS, dairy: n >= 10 ? 1 : 0 }
}

async function main(): Promise<void> {
  const pool = new Pool()
  const drafts = chapterDrafts()
  const current: LevelSpec[] = merge ? (JSON.parse(readFileSync(FILE, 'utf8')) as { levels: LevelSpec[] }).levels : []
  const levels: LevelSpec[] = drafts.map((d, i) => (merge && !only!.includes(i + 1) ? current[i] : levelFromDraft(i + 1, d)))
  const ids = only ?? levels.map((l) => l.id)
  const started = Date.now()

  // Pass 1: targets from the careful bot without upgrades.
  await Promise.all(
    ids.map(async (id) => {
      const level = levels[id - 1]
      const played = await pool.runAll({ level, style: 'careful', runs: runs(0), buildings: gifts(id) })
      const k = TARGET_SHARE(id)
      switch (level.goal.type) {
        case 'wool':
          level.goal = { type: 'wool', target: Math.max(2, Math.floor(pct(played.map((p) => p.wool), 0.2) * k)) }
          break
        case 'cheese':
          level.goal = { type: 'cheese', target: Math.max(1, Math.floor(pct(played.map((p) => p.cheese), 0.2) * k)) }
          break
        case 'fog':
          level.goal = { type: 'fog', target: Math.min(level.sheep - 1, Math.floor(pct(played.map((p) => p.home), 0.2) * (k + (1 - k) * 0.6))) }
          break
        default:
          break
      }
      const met = played.map((p) => goalMet(level, p))
      console.log(`L${id} ${level.goal.type} ${level.goal.target} (${level.event}): careful bare ${(share(met) * 100).toFixed(0)}%  wool p20 ${pct(played.map((p) => p.wool), 0.2).toFixed(1)}  cheese p20 ${pct(played.map((p) => p.cheese), 0.2)}  home p20 ${pct(played.map((p) => p.home), 0.2)}/${level.sheep}  lambs ${pct(played.map((p) => p.lambsHome), 0.2)}  herbs ${pct(played.map((p) => p.herbs), 0.2)}  ram ${pct(played.map((p) => p.ramWool), 0.2).toFixed(2)}  [${((Date.now() - started) / 1000).toFixed(0)} s]`)
    }),
  )

  // Pass 2: the expected salaš at each level, from a careful player's chapter.
  const expected = only && !merge ? levels.map((l) => gifts(l.id)) : (await campaign(levels, 'careful', 1)).buildingsAt

  // Pass 3: stars with the expected upgrades, and the naive player.
  const checks = await Promise.all(
    ids.map(async (id) => {
      const level = levels[id - 1]
      const [up, naive, bare] = await Promise.all([
        pool.runAll({ level, style: 'careful', runs: runs(100), buildings: expected[id - 1] }),
        pool.runAll({ level, style: 'naive', runs: runs(200).slice(0, Math.max(4, Math.ceil(RUNS / 2))), buildings: gifts(id) }),
        pool.runAll({ level, style: 'careful', runs: runs(300), buildings: gifts(id) }),
      ])
      const two = up.filter((p) => goalMet(level, p) && p.allHome && p.beforeDark)
      level.bonusWool = Math.round(pct((two.length ? two : up).map((p) => p.wool), 0.6) * 10) / 10
      const stars = (p: DayResult) => (goalMet(level, p) ? 1 + (p.allHome && p.beforeDark ? 1 : 0) + (p.allHome && p.beforeDark && p.wool >= level.bonusWool ? 1 : 0) : 0)
      level.check = {
        bare: share(bare.map((p) => goalMet(level, p))),
        upgraded: share(up.map((p) => goalMet(level, p))),
        three: share(up.map((p) => stars(p) === 3)),
        naive: share(naive.map((p) => goalMet(level, p))),
        runs: RUNS,
      }
      level.woolTarget = level.bonusWool
      return level.check
    }),
  )
  pool.close()

  let problems = 0
  console.log('\nlevel  goal         event    sheep wolves | bare  upgr  3★    naive | bonus wool')
  for (const id of ids) {
    const l = levels[id - 1]
    const c = l.check!
    const flags: string[] = []
    if (c.bare < 0.8) flags.push('bare<80%')
    if (c.upgraded < 0.9) flags.push('upgraded<90%')
    const prev = levels[id - 2]
    if (prev && prev.goal.type === l.goal.type && prev.event === l.event) flags.push('same goal+event as previous')
    problems += flags.length
    console.log(`${String(id).padStart(5)}  ${`${l.goal.type} ${l.goal.target}`.padEnd(12)} ${l.event.padEnd(8)} ${String(l.sheep).padStart(5)} ${String(l.wolfTimes.length).padStart(6)} | ${pc(c.bare)} ${pc(c.upgraded)} ${pc(c.three)} ${pc(c.naive)} | ${l.bonusWool} ${flags.join(', ')}`)
  }
  void checks
  if (only && !merge) {
    console.log('\n(LEVELS set: nothing written)')
    return
  }
  writeFileSync(FILE, `${JSON.stringify({ generated: 'npm run levels — do not edit by hand', chapter: 1, runs: RUNS, levels }, null, 1)}\n`)
  console.log(`\nwrote src/content/levels.json (${levels.length} levels, ${problems} flags) in ${((Date.now() - started) / 1000).toFixed(0)} s`)
}

const pc = (v: number) => `${(v * 100).toFixed(0).padStart(3)}% `

await main()
