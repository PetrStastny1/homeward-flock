// Worker for tools/levels.ts: plays a batch of runs of one level and posts the results back.
import { parentPort, workerData } from 'node:worker_threads'
import type { LevelSpec } from '../src/game/logic/level.ts'
import type { LevelBotStyle } from '../src/game/logic/levelbot.ts'
import type { Buildings } from '../src/game/logic/salas.ts'
import { playLevel } from './levelsim.ts'

interface Job {
  level: LevelSpec
  style: LevelBotStyle
  runs: number[]
  buildings: Buildings
  own?: number
}

parentPort!.on('message', (job: Job | null) => {
  if (!job) {
    process.exit(0)
  }
  const out = job.runs.map((r) => playLevel(job.level, job.style, r, job.buildings, job.own))
  parentPort!.postMessage(out)
})
void workerData
