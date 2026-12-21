/** Tuning in one place. Units: metres, seconds, metres per second. */

/** Logic runs on a fixed step so a seed and an input stream replay exactly. */
export const STEP = 1 / 60

/**
 * The valley (v3: about 2.2× the area of v2). The day's play happens in the core, the v2 valley, which sits
 * at CORE inside it, so the walk from the meadows to the pen is unchanged. Round it are new zones: a stream
 * with two bridges and a high pasture beyond it at the top, rocky outcrops and side meadows left and right.
 */
export const VALLEY_WIDTH = 200
export const VALLEY_LENGTH = 260
/** Where the v2 valley's (0, 0) sits in the v3 valley. */
export const CORE = { x: 40, y: 60 } as const
/** Shifts a point given in the v2 valley's coordinates into the v3 valley. */
const core = (p: { x: number; y: number; r: number; quality: number }) => ({ ...p, x: p.x + CORE.x, y: p.y + CORE.y })
/** The stream across the top of the valley: its centre line wanders round this depth; half its width. */
export const STREAM_Y = 34
export const STREAM_HALF = 1.8
/** Bridges over the stream, x of their middle, and their walkable width. */
export const BRIDGES = [62, 142] as const
export const BRIDGE_WIDTH = 5
/** Grass is a grid of tiles, not blades: cheap to graze, cheap to draw. */
export const TILE = 2
/** Forest margin along the sides and the top: sheep are kept out of it, wolves come from it. */
export const FOREST_MARGIN = 7
/**
 * Open woodland round the core: groves of trees (walkable between them) where the wolves wait and come out,
 * on the lines where the v2 valley's forest edge was, so the wolves' timing is as tuned in v2.
 */
export const WOODS = { x0: CORE.x + FOREST_MARGIN - 1, x1: CORE.x + 120 - FOREST_MARGIN + 1, y0: CORE.y + FOREST_MARGIN - 1 } as const

/** One day on the pasture, real seconds. The sun arc is this clock. */
export const DAY_SECONDS = 100
/** From here the light turns gold and the lantern at the pen lights up. */
export const GOLDEN_AT = 0.45
/** From here the light turns to dusk (the sun arc's last band). */
export const DUSK_AT = 0.6

/**
 * v6 wolf pacing (Petr chased wolves off and then could not get home). Wolves come in the middle of the day:
 * wolf i shows at WOLF_FROM + i × WOLF_SPACING of the day. None starts after the home call (a few seconds before
 * the latest safe departure), so the walk home is the player's own to plan.
 */
export const WOLF_FROM = 0.2
export const WOLF_SPACING = 0.14
/** A wolf given the crook keeps away this long before it tries again. */
export const WOLF_BONK_REST = 30

/**
 * v6 home. The flock's pace with the Home button (path metres per second, measured with `npm run sim`), slack
 * for gathering and the gate, how often the walk is re-planned, and how long before the safe departure the
 * home call sounds and shows.
 */
export const HOME_PACE = 5.2
export const HOME_SLACK = 4
export const HOME_REPLAN = 0.5
export const HOME_CALL_LEAD = 6
/** The shepherd's walk with the Home button, and how much faster and tighter the flock follows him then. */
export const HOME_WALK = 5.4
export const HOME_HERD_BOOST = 1.25

export const SHEPHERD_SPEED = 6
export const SHEPHERD_ACCEL = 18
/** Within this of a wolf the shepherd gives it the crook (it runs for the forest). */
export const SHEPHERD_SCARE = 3.4
/** Speed factor when the shepherd sprints at a wolf the player tapped (v4: was 1.25). */
export const SHEPHERD_SPRINT = 1.6
/**
 * v5 pursuit (a tap on a wolf): the shepherd runs at where the wolf will be, not where it was. He leads it by at
 * most this many seconds, re-plans a path round obstacles this often when the straight line is blocked, and
 * gives up after this long (then walks back to the flock).
 */
export const PURSUIT_MAX_LEAD = 2
export const PURSUIT_REPLAN = 0.25
export const PURSUIT_TIMEOUT = 8
/** Closer than this he stops leading and runs straight at the wolf. */
export const PURSUIT_CLOSE = 4
/** Assist (a setting, on by default): a wolf grabbing a sheep this close to the shepherd makes him go after it. */
export const ASSIST_RANGE = 10

export const SHEEP_RADIUS = 0.7
export const SHEEP_WALK = 4.6
export const SHEEP_FLEE = 7
export const SHEEP_ACCEL = 5
/** Sheep keep at least this far from the shepherd and come to him when farther. */
/**
 * Herding (Dec 2026, Petr: "postavit to na nahánění"): on a herding level the sheep do not follow the shepherd,
 * they move away from him. Within HERD_PRESSURE metres he pushes them (harder the closer he is), the dog within
 * DOG_FEAR; calm, they graze and drift back together. Driven sheep walk at HERD_DRIVE, under his pace.
 */
export const HERD_PRESSURE = 10
export const HERD_DRIVE = 4.4
/** How strongly a calm sheep drifts back to the sheep round it (a driven group stays one group). */
export const HERD_COHESION = 0.35
export const SHEEP_PERSONAL = 3.2
export const SHEEP_FOLLOW_FROM = 4.5
/** Petr: the flock walks a little behind him, not round his legs: the point they follow trails him by this much. */
export const SHEEP_TRAIL = 5
/** Sheep this close in front of him step aside out of his way while he walks. */
export const SHEEP_YIELD = 5
/** Beyond this from the shepherd a sheep stops grazing and hurries after him: nobody gets stuck. */
export const SHEEP_LEASH = 15
export const STRAGGLER_LEASH = 24
/** Grass value (quality times amount) a sheep stops to graze on. */
export const GRAZE_MIN = 0.1
/** Wool per second on the best grass; a sheep fills (wool 1) in about 22 s of grazing there. */
export const WOOL_RATE = 0.045
/** Grass eaten per second by one sheep from its tile. */
export const EAT_RATE = 0.09
/** Grass grows back this much per second (a fully eaten tile is lush again after about 100 s; half-eaten in 50 s). */
export const GRASS_REGROW = 0.01
export const DOG_FEAR = 6.5
export const WOLF_FEAR = 10

/** v4: faster, so the dog gets to a wolf before it reaches the flock. */
export const DOG_SPEED = 11
export const DOG_HEEL_SPEED = 7
/** A sheep this much farther from the flock centre than the flock's own spread is a stray. */
export const STRAY_EXTRA = 7
/** The dog drives off a stalking wolf from this close. */
export const DOG_SCARE = 6.5
/** A tap sends the dog to the point for this long, at a sprint. */
export const DOG_COMMAND_SECONDS = 3.5

export const WHISTLE_SECONDS = 3
export const WHISTLE_COOLDOWN = 9

/**
 * v4: the heads-up before a wolf leaves the forest edge (howl, minimap blip, edge arrow with a countdown ring).
 * Petr saw wolves at the edge but could not get there in time with 3.5 s.
 */
export const WOLF_WARNING = 7
/** A wolf trots in at this pace while it is still far from its prey (v4: slower approach)… */
export const WOLF_APPROACH_SPEED = 5
/** …and runs at this pace inside this distance. */
export const WOLF_SPEED = 7.5
export const WOLF_CLOSE = 14
/** Within this of its prey the wolf lunges. */
export const WOLF_LUNGE = 6
export const WOLF_LUNGE_SPEED = 10
export const WOLF_FLEE_SPEED = 9
/** A wolf this close to a sheep makes it bolt into the forest. */
export const WOLF_CATCH = 2.2
export const WOLF_REST = 10
/** A caught sheep is herded off at this pace, slower than the shepherd, so it can still be saved. */
export const HERD_SPEED = 6
/** How long a herded sheep can still be saved before it is gone into the wood for the night. */
export const HERD_SECONDS = 5
/** The shepherd's lantern frees a herded sheep from this close (to the sheep or the wolf). */
export const RESCUE_REACH = 6
/** At nightfall, sheep this close to the gate find their own way in (the bell ewe's bell, the lantern). */
export const NIGHT_HOME_RADIUS = 30
/**
 * v6: in the dark after sunset, every this many seconds the sheep out farthest from the gate (at least
 * NIGHT_STRAY_FROM from it) loses the flock and slips off into the wood till morning. A flock that set off on
 * the home call is in by sunset; one that lingered loses a few, not all.
 */
export const NIGHT_STRAY_EVERY = 2.5
export const NIGHT_STRAY_FROM = 15
/** Seconds of moonlight after sunset to finish the walk home (v6: 20, was 15). */
export const NIGHT_GRACE = 20
/** Wool a sheep can carry; grass richer than 1 (the alpine meadow) lets it grow an extra-thick fleece. */
export const WOOL_CAP = 1
export const WOOL_CAP_PRIZE = 1.6
/** Seconds between wolves of one evening. */
export const WOLF_STAGGER = 1.5
/** From this day fraction a flock on the alpine meadow draws its own wolf (it keeps coming back while they graze). */
export const PRIZE_WOLF_AT = 0.3

/** The pen (salaš ohrada) at the bottom of the valley; the gate is in its far fence. */
export const PEN = { x0: 47 + CORE.x, x1: 73 + CORE.x, y0: 178 + CORE.y, y1: 194 + CORE.y }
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

/**
 * v1 pasture kinds. grass: wool; alpine: the richest grass, an extra-thick fleece (WOOL_CAP_PRIZE); clover: wool
 * and milk (cheese at the dairy); herbs: ordinary grass with herb bunches the shepherd picks.
 */
export type PatchKind = 'grass' | 'alpine' | 'clover' | 'herbs'

export interface PatchRecipe {
  x: number
  y: number
  r: number
  quality: number
  /** Default: grass (alpine for the day's prize). */
  kind?: PatchKind
  /** Grass left on it at dawn (grazed yesterday, 0 … 1); default 1. */
  grazed?: number
}

export interface DayRecipe {
  sheep: number
  /** The day's alpine meadow: the richest grass, far out by the forest, and a wolf comes out early near it. */
  prize: PatchRecipe | null
  wolves: number
  rocks: number
  /** Grass everywhere outside the patches. */
  baseQuality: number
  patches: readonly PatchRecipe[]
  /** Wool target for the third star. */
  woolTarget: number
  /** v1: the day's length in real seconds (prototype days: DAY_SECONDS). */
  length?: number
  /** v1: when each wolf shows, as day fractions (prototype days: WOLF_FROM + i × WOLF_SPACING). */
  wolfTimes?: readonly number[]
  /** v1: whether the alpine meadow draws its own wolf (prototype days: yes). */
  prizeWolf?: boolean
}

/** Day 2 and 3 move the good grass farther from the pen and bring more wolves; new lambs join overnight. */
export const DAYS: readonly DayRecipe[] = [
  {
    sheep: 20,
    wolves: 1,
    rocks: 9,
    baseQuality: 0.16,
    woolTarget: 11,
    prize: core({ x: 100, y: 62, r: 9, quality: 1.8 }),
    patches: [
      core({ x: 62, y: 132, r: 13, quality: 0.55 }),
      core({ x: 36, y: 92, r: 12, quality: 1 }),
      core({ x: 88, y: 104, r: 10, quality: 0.75 }),
    ],
  },
  {
    sheep: 26,
    wolves: 2,
    rocks: 12,
    baseQuality: 0.14,
    woolTarget: 15,
    prize: core({ x: 20, y: 46, r: 9, quality: 1.8 }),
    patches: [
      core({ x: 70, y: 138, r: 11, quality: 0.42 }),
      core({ x: 82, y: 66, r: 13, quality: 1 }),
      core({ x: 30, y: 98, r: 10, quality: 0.7 }),
    ],
  },
  {
    sheep: 32,
    wolves: 3,
    rocks: 15,
    baseQuality: 0.12,
    woolTarget: 19,
    prize: core({ x: 102, y: 50, r: 9, quality: 1.8 }),
    patches: [
      core({ x: 44, y: 128, r: 10, quality: 0.42 }),
      core({ x: 56, y: 40, r: 15, quality: 1 }),
      core({ x: 96, y: 80, r: 11, quality: 0.8 }),
    ],
  },
]

export function recipeForDay(day: number): DayRecipe {
  return DAYS[Math.min(DAYS.length, Math.max(1, day)) - 1]
}

// ---------------------------------------------------------------- v1: levels, events, salaš

/**
 * v1 day length (Petr: "je to hrozně málo času, aby se ovce napásly"): 3.5 real minutes, so there is time to
 * graze one meadow out, move on, and still reach the far pastures and come back.
 */
export const LEVEL_SECONDS = 210
/**
 * v1 grazing. A fleece fills in about 50 s on quality-1 grass (prototype: 22 s), a tile is eaten out quickly and
 * grows back only a little within the day, so a flock that stays on one meadow gets less and less from it.
 */
export const LEVEL_WOOL_RATE = 0.012
export const LEVEL_EAT_RATE = 0.15
export const LEVEL_GRASS_REGROW = 0.0015
/** Milk a ewe gives per second on clover of quality 1 (a full udder is 1). */
export const MILK_RATE = 0.04
/**
 * v1 travel pace: when the shepherd walks somewhere farther than TRAVEL_FROM metres along his path, the flock
 * closes up behind him and walks TRAVEL_BOOST faster, no grazing detours (the drove road).
 */
export const TRAVEL_FROM = 26
export const TRAVEL_BOOST = 1.3
/** Lost lamb: the shepherd finds it from this close; it then trots after him at up to this pace. */
export const LAMB_FIND = 4
export const LAMB_SPEED = 7.4
/** Herb bunches are picked by the shepherd from this close. */
export const HERB_PICK = 2.6
/** Coins the neighbour charges per sheep-second in his cabbage. */
export const CABBAGE_COST = 1.5
/** Fog fades in and out over this many seconds. */
export const FOG_FADE = 5
/** In fog, stragglers follow only from this far (they drift off; the whistle and the dog bring them back). */
export const FOG_STRAGGLER_LEASH = 34
/** The ram for the fair: home with at least this fleece (only the alpine meadow grows more than 1). */
export const RAM_FLEECE = 1.2
/** The ram grows its show fleece faster than a ewe (and goes for the best grass). */
export const RAM_WOOL_BOOST = 3
/** A third bridge over the stream straight above the pen, built at the salaš (the "most" building). */
export const SHORTCUT_BRIDGE = 101
