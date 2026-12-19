/** Tuning in one place. Units: metres, seconds, metres per second. */

/** Logic runs on a fixed step so a seed and an input stream replay exactly. */
export const STEP = 1 / 60

export const VALLEY_WIDTH = 120
export const VALLEY_LENGTH = 200
/** Grass is a grid of tiles, not blades: cheap to graze, cheap to draw. */
export const TILE = 2
/** Forest margin along the sides and the top: sheep are kept out of it, wolves come from it. */
export const FOREST_MARGIN = 7

/** One day on the pasture, real seconds. The sun arc is this clock. */
export const DAY_SECONDS = 100
/** From here the light turns gold and the lantern at the pen lights up. */
export const GOLDEN_AT = 0.45
/** From here wolves show at the forest edge. */
export const DUSK_AT = 0.6

export const SHEPHERD_SPEED = 6
export const SHEPHERD_ACCEL = 18
/** Within this of a wolf the shepherd gives it the crook (it runs for the forest). */
export const SHEPHERD_SCARE = 3.4

export const SHEEP_RADIUS = 0.7
export const SHEEP_WALK = 4.6
export const SHEEP_FLEE = 7
export const SHEEP_ACCEL = 5
/** Sheep keep at least this far from the shepherd and come to him when farther. */
export const SHEEP_PERSONAL = 2.6
export const SHEEP_FOLLOW_FROM = 4.5
/** Beyond this from the shepherd a sheep stops grazing and hurries after him: nobody gets stuck. */
export const SHEEP_LEASH = 15
export const STRAGGLER_LEASH = 24
/** Grass value (quality times amount) a sheep stops to graze on. */
export const GRAZE_MIN = 0.1
/** Wool per second on the best grass; a sheep fills (wool 1) in about 22 s of grazing there. */
export const WOOL_RATE = 0.045
/** Grass eaten per second by one sheep from its tile. */
export const EAT_RATE = 0.09
export const DOG_FEAR = 6.5
export const WOLF_FEAR = 10

export const DOG_SPEED = 10
export const DOG_HEEL_SPEED = 7
/** A sheep this much farther from the flock centre than the flock's own spread is a stray. */
export const STRAY_EXTRA = 7
/** The dog drives off a stalking wolf from this close. */
export const DOG_SCARE = 6.5
/** A tap sends the dog to the point for this long, at a sprint. */
export const DOG_COMMAND_SECONDS = 3.5

export const WHISTLE_SECONDS = 3
export const WHISTLE_COOLDOWN = 9

export const WOLF_WARNING = 3.5
export const WOLF_SPEED = 8.5
/** Within this of its prey the wolf lunges. */
export const WOLF_LUNGE = 6
export const WOLF_LUNGE_SPEED = 10
export const WOLF_FLEE_SPEED = 9
/** A wolf this close to a sheep makes it bolt into the forest. */
export const WOLF_CATCH = 2.2
export const WOLF_REST = 4
/** A caught sheep is herded off at this pace, slower than the shepherd, so it can still be saved. */
export const HERD_SPEED = 6
/** How long a herded sheep can still be saved before it is gone into the wood for the night. */
export const HERD_SECONDS = 5
/** The shepherd's lantern frees a herded sheep from this close (to the sheep or the wolf). */
export const RESCUE_REACH = 6
/** At nightfall, sheep this close to the gate find their own way in (the bell ewe's bell, the lantern). */
export const NIGHT_HOME_RADIUS = 30
/** Seconds of moonlight after sunset to finish the walk home. */
export const NIGHT_GRACE = 15
/** Wool a sheep can carry; grass richer than 1 (the alpine meadow) lets it grow an extra-thick fleece. */
export const WOOL_CAP = 1
export const WOOL_CAP_PRIZE = 1.6
/** Seconds between wolves of one evening. */
export const WOLF_STAGGER = 1.5
/** From this day fraction a flock on the alpine meadow draws its own wolf (it keeps coming back while they graze). */
export const PRIZE_WOLF_AT = 0.3

/** The pen (salaš ohrada) at the bottom of the valley; the gate is in its far fence. */
export const PEN = { x0: 47, x1: 73, y0: 178, y1: 194 }
export const GATE_WIDTH = 8
export const GATE_WIDTH_FENCED = 13
/** With the fence upgrade wolves keep out of the fenced home meadow around the gate. */
export const HOME_MEADOW_RADIUS = 30

/** Coins per full fleece. Tuned so one upgrade comes about every second day (prototype v2 price pass). */
export const WOOL_PRICE = 4
export const SHEARS_BONUS = 1.3

export type UpgradeId = 'fence' | 'dog2' | 'shears'
export const UPGRADES: readonly { id: UpgradeId; price: number }[] = [
  { id: 'shears', price: 150 },
  { id: 'fence', price: 260 },
  { id: 'dog2', price: 400 },
]

export interface PatchRecipe {
  x: number
  y: number
  r: number
  quality: number
}

export interface DayRecipe {
  sheep: number
  /** The day's alpine meadow: the richest grass, far out by the forest, and a wolf comes out early near it. */
  prize: PatchRecipe
  wolves: number
  rocks: number
  /** Grass everywhere outside the patches. */
  baseQuality: number
  patches: readonly PatchRecipe[]
  /** Wool target for the third star. */
  woolTarget: number
}

/** Day 2 and 3 move the good grass farther from the pen and bring more wolves; new lambs join overnight. */
export const DAYS: readonly DayRecipe[] = [
  {
    sheep: 20,
    wolves: 1,
    rocks: 9,
    baseQuality: 0.16,
    woolTarget: 11,
    prize: { x: 100, y: 62, r: 9, quality: 1.8 },
    patches: [
      { x: 62, y: 132, r: 13, quality: 0.55 },
      { x: 36, y: 92, r: 12, quality: 1 },
      { x: 88, y: 104, r: 10, quality: 0.75 },
    ],
  },
  {
    sheep: 26,
    wolves: 2,
    rocks: 12,
    baseQuality: 0.14,
    woolTarget: 15,
    prize: { x: 20, y: 46, r: 9, quality: 1.8 },
    patches: [
      { x: 70, y: 138, r: 11, quality: 0.42 },
      { x: 82, y: 66, r: 13, quality: 1 },
      { x: 30, y: 98, r: 10, quality: 0.7 },
    ],
  },
  {
    sheep: 32,
    wolves: 3,
    rocks: 15,
    baseQuality: 0.12,
    woolTarget: 19,
    prize: { x: 102, y: 50, r: 9, quality: 1.8 },
    patches: [
      { x: 44, y: 128, r: 10, quality: 0.42 },
      { x: 56, y: 40, r: 15, quality: 1 },
      { x: 96, y: 80, r: 11, quality: 0.8 },
    ],
  },
]

export function recipeForDay(day: number): DayRecipe {
  return DAYS[Math.min(DAYS.length, Math.max(1, day)) - 1]
}
