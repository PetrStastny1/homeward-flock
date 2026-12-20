import type { Vec } from './vec.ts'

/**
 * The move intent from a stick: a floating touch joystick (screen pixels from where the thumb landed) or a
 * gamepad's left stick (axes −1 … 1). Both become the same `DayInput.dir`: a direction whose length 0 … 1 scales
 * the shepherd's walking speed. Screen right is valley +x and screen up is valley −y (the camera looks up the
 * valley), so no rotation is needed.
 */

/** Pixels from the stick's centre to full tilt. */
export const STICK_RADIUS = 56
/** Share of the radius that does nothing (a resting thumb must not walk him). */
export const STICK_DEAD_ZONE = 0.16
/** Gamepad sticks drift more than a thumb. */
export const PAD_DEAD_ZONE = 0.22

/** Tilt (0 … 1 past the dead zone, rescaled so the walk starts from zero) along the stick's direction. */
export function tilt(x: number, y: number, deadZone: number): Vec | null {
  const length = Math.hypot(x, y)
  if (length <= deadZone) return null
  const amount = Math.min(1, (length - deadZone) / (1 - deadZone))
  return { x: (x / length) * amount, y: (y / length) * amount }
}

/** A touch stick: the thumb `dx, dy` pixels from where it landed. */
export function stickDir(dx: number, dy: number, radius = STICK_RADIUS): Vec | null {
  return tilt(dx / radius, dy / radius, STICK_DEAD_ZONE)
}

/** A gamepad's left stick (standard mapping: axis 0 right, axis 1 down). */
export function padDir(axisX: number, axisY: number): Vec | null {
  return tilt(axisX, axisY, PAD_DEAD_ZONE)
}

/** Where the knob is drawn: the thumb's offset, held inside the ring. */
export function knobOffset(dx: number, dy: number, radius = STICK_RADIUS): Vec {
  const length = Math.hypot(dx, dy)
  if (length <= radius) return { x: dx, y: dy }
  return { x: (dx / length) * radius, y: (dy / length) * radius }
}
