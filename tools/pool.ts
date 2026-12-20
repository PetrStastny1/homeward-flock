// A small worker pool: runs level batches on every core.
import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'
import type { LevelSpec } from '../src/game/logic/level.ts'
import type { LevelBotStyle } from '../src/game/logic/levelbot.ts'
import type { Buildings } from '../src/game/logic/salas.ts'
import type { Played } from './levelsim.ts'

export interface Batch {
  level: LevelSpec
  style: LevelBotStyle
  runs: number[]
  buildings: Buildings
  own?: number
}

export class Pool {
  private readonly workers: Worker[] = []
  private readonly idle: Worker[] = []
  private readonly queue: { batch: Batch; resolve: (r: Played[]) => void }[] = []

  constructor(size = availableParallelism()) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('./levelworker.ts', import.meta.url))
      this.workers.push(w)
      this.idle.push(w)
    }
  }

  run(batch: Batch): Promise<Played[]> {
    return new Promise((resolve) => {
      this.queue.push({ batch, resolve })
      this.pump()
    })
  }

  /** Splits the runs over the workers. */
  async runAll(batch: Batch): Promise<Played[]> {
    const parts = Math.min(this.workers.length, batch.runs.length)
    const chunks = Array.from({ length: parts }, (_, i) => batch.runs.filter((_, k) => k % parts === i))
    return (await Promise.all(chunks.map((runs) => this.run({ ...batch, runs })))).flat()
  }

  private pump(): void {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!
      const { batch, resolve } = this.queue.shift()!
      w.once('message', (out: Played[]) => {
        this.idle.push(w)
        resolve(out)
        this.pump()
      })
      w.postMessage(batch)
    }
  }

  close(): void {
    for (const w of this.workers) w.postMessage(null)
  }
}
