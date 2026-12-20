// Plays one level with a level bot on the pure logic (used by tools/levels.ts and tools/economy.ts).
import { advance, createDay, type DayResult } from '../src/game/logic/day.ts'
import type { LevelSpec } from '../src/game/logic/level.ts'
import { createLevelBot, levelBotInput, type LevelBotStyle } from '../src/game/logic/levelbot.ts'
import { NO_BUILDINGS, perksFor, type Buildings } from '../src/game/logic/salas.ts'

export interface Played extends DayResult {
  /** Day clock when Home was pressed (or -1). */
  homeAt: number
  time: number
}

export function playLevel(level: LevelSpec, style: LevelBotStyle, run: number, buildings: Buildings = NO_BUILDINGS, own?: number): Played {
  // Each run is a different morning: the bot's own randomness and a varied flock layout (the level's seed is
  // the meadow layout, fixed; the run seed shifts the sheep and the wolves' choices).
  const state = createDay({ day: level.id, seed: level.seed, level: { ...level, seed: level.seed + run * 9973 }, perks: perksFor(buildings), own })
  const bot = createLevelBot(level.seed + run * 131, style)
  let homeAt = -1
  while (!state.result) {
    advance(state, 1 / 20, (s) => levelBotInput(bot, s))
    if (homeAt < 0 && state.homing) homeAt = state.time
  }
  return { ...state.result, homeAt, time: state.time }
}
