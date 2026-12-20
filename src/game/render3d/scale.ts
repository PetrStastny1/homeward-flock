/**
 * How much larger than life-size the figures are drawn, so each reads at a glance on a phone at the default
 * camera. Visual only: the logic's radii and reaches do not change. The app uses these for tap hit tests.
 * v4: larger again, because the camera pulled back (46 m in portrait, was 28) to show the way ahead.
 */
export const SHEEP_SCALE = 1.6
/** v1: taller again, so he stands head and shoulders above the flock (Petr: "pastýř mezi ovcemi skoro není vidět"). */
export const SHEPHERD_SCALE = 2.4
export const DOG_SCALE = 2
export const WOLF_SCALE = 2.4
