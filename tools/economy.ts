// Economy sim: a bot plays chapter 1 in order (a lost level is replayed, up to 3 tries), banks every day with the
// real progress rules and buys at the salaš after every level (cheapest building tier first, cosmetics when
// nothing else is left). Prints coins, purchases, rank and flock per level, so prices can be tuned.
// Usage: node tools/economy.ts [careful|human|naive] [campaigns]
import { pathToFileURL } from 'node:url'
import type { LevelSpec } from '../src/game/logic/level.ts'
import type { LevelBotStyle } from '../src/game/logic/levelbot.ts'
import { buyBuilding, buyCosmetic, completeLevel, newProgress, offers, type Progress2 } from '../src/game/logic/progress.ts'
import { rankOf, type Buildings } from '../src/game/logic/salas.ts'
import { playLevel } from './levelsim.ts'

export interface CampaignLog {
  buildingsAt: Buildings[]
  rows: { level: number; tries: number; stars: number; coins: number; earned: number; bought: string[]; rank: number; flock: number; xp: number }[]
  final: Progress2
}

/** Buys what it can, cheapest building first; a cosmetic only when no building tier is waiting for coins. */
export function shop(p: Progress2, levels: readonly LevelSpec[]): { progress: Progress2; bought: string[] } {
  const bought: string[] = []
  for (;;) {
    const all = offers(p, levels)
    const saving = all.some((o) => o.kind === 'building' && o.state === 'poor')
    const buy = all
      .filter((o) => o.state === 'buy' && (o.kind === 'building' || !saving))
      .sort((a, b) => (a.kind === b.kind ? a.price - b.price : a.kind === 'building' ? -1 : 1))[0]
    if (!buy) break
    const next = buy.kind === 'building' ? buyBuilding(p, levels, buy.id) : buyCosmetic(p, levels, buy.id)
    if (!next) break
    bought.push(buy.kind === 'building' ? `${buy.id}${buy.tier}` : buy.id)
    p = next
  }
  return { progress: p, bought }
}

export async function campaign(levels: LevelSpec[], style: LevelBotStyle, seed: number): Promise<CampaignLog> {
  let p = newProgress()
  const buildingsAt: Buildings[] = []
  const rows: CampaignLog['rows'] = []
  for (const level of levels) {
    buildingsAt.push({ ...p.buildings })
    let tries = 0
    let earned = 0
    let stars = 0
    const own = Math.min(p.flock, level.sheep)
    do {
      tries++
      const played = playLevel(level, style, seed * 1000 + level.id * 10 + tries, p.buildings, own)
      const done = completeLevel(p, levels, level, played)
      p = done.progress
      earned += done.payout.coins
      stars = Math.max(stars, played.stars)
    } while (stars === 0 && tries < 3)
    const { progress, bought } = shop(p, levels)
    p = progress
    rows.push({ level: level.id, tries, stars, coins: p.coins, earned, bought, rank: rankOf(p.xp), flock: p.flock, xp: p.xp })
    if (stars === 0) break
  }
  return { buildingsAt, rows, final: p }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { levels } = (await import('../src/content/levels.json', { with: { type: 'json' } })).default as unknown as { levels: LevelSpec[] }
  const style = (process.argv[2] ?? 'careful') as LevelBotStyle
  const n = Number(process.argv[3] ?? 1)
  for (let c = 1; c <= n; c++) {
    const log = await campaign(levels, style, c)
    console.log(`\ncampaign ${c} (${style})`)
    console.log('level tries stars earned  purse rank flock  bought')
    for (const r of log.rows) console.log(`${String(r.level).padStart(5)} ${String(r.tries).padStart(5)} ${String(r.stars).padStart(5)} ${String(r.earned).padStart(6)} ${String(r.coins).padStart(6)} ${String(r.rank).padStart(4)} ${String(r.flock).padStart(5)}  ${r.bought.join(' ')}`)
    const left = offers(log.final, levels).filter((o) => o.state !== 'owned')
    console.log(`end: ${log.final.coins} coins, rank ${rankOf(log.final.xp)} (${log.final.xp} XP), flock ${log.final.flock}, still to buy: ${left.map((o) => (o.kind === 'building' ? `${o.id}${o.tier} ${o.price} (${o.state})` : `${o.id} ${o.price}`)).join(', ') || 'nothing'}`)
  }
}
