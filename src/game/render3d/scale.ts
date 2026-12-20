/**
 * How much larger than life-size the figures are drawn, so each reads at a glance on a phone at the default
 * camera. Visual only: the logic's radii and reaches do not change. The app uses these for tap hit tests.
 * v4: larger again, because the camera pulled back (46 m in portrait, was 28) to show the way ahead.
 * painted: proportions measured against Petr's reference (the shepherd about 2.3 sheep lengths tall, the wolves
 * clearly bigger than a sheep); the camera sits 15 % farther back.
 */
/** Petr (Dec 2026): the sheep looked tiny beside the shepherd; one third larger. */
export const SHEEP_SCALE = 2
/** v1: taller again, so he stands head and shoulders above the flock (Petr: "pastýř mezi ovcemi skoro není vidět"). */
export const SHEPHERD_SCALE = 3.5
export const DOG_SCALE = 2.3
export const WOLF_SCALE = 2.9
