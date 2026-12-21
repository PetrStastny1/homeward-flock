// Salaš economy check: the idle bot plays from scratch and prints when it buys each ring, the coins, the sales
// and the sheep lost. Usage: node tools/idle-economy.ts [minutes] [seed]
import { advanceIdle, createIdle, type IdleEvent } from '../src/game/logic/idle.ts'
import { idleBotInput } from '../src/game/logic/idlebot.ts'

const minutes = Number(process.argv[2] ?? 25)
const seed = Number(process.argv[3] ?? 7)
const REACT = Number(process.env.REACT ?? 0)
const state = createIdle(seed)
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
for (let i = 0; i < minutes * 60 * 10; i++) {
  const events: IdleEvent[] = advanceIdle(state, 0.1, idleBotInput(state, REACT))
  for (const e of events) {
    if (e.type === 'bought') console.log(`${fmt(state.time)} bought ${e.offer} ${e.level}  coins ${Math.floor(state.coins)}  sheep ${state.day.sheep.filter((s) => s.state !== 'gone').length}`)
    if (e.type === 'sheepLost') console.log(`${fmt(state.time)} sheep lost`)
    if (e.type === 'waveCleared') console.log(`${fmt(state.time)} wave ${e.wave} driven off (+${e.reward})`)
    if (e.type === 'questDone') console.log(`${fmt(state.time)} quest ${e.quest.kind}${e.quest.offer ? ' ' + e.quest.offer : ''} done`)
    if (e.type === 'bridge') console.log(`${fmt(state.time)} BRIDGE (end of the prototype)`)
  }
  if (state.bridge) break
}
console.log(`end ${fmt(state.time)}: coins ${Math.floor(state.coins)}, sold ${JSON.stringify(state.sold)}, lost ${state.lost}`)
