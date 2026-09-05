// Duration of a single frame at 60 FPS. See IMAGE_PUMP_AFTER_LOAD_DELAY.
export const FRAME_EXPECTED_DURATION = Math.ceil(1000 / 60)

// Backpressure pause: after any load that took longer than this delay,
// the pump keeps its slot busy for two frames before picking the next load.
// Without it, a burst of width upgrades can saturate the network channel
// and starve the loading of not-yet-visible images.
export const IMAGE_PUMP_AFTER_LOAD_DELAY = FRAME_EXPECTED_DURATION * 2

// A const object + string-literal union instead of a TS enum: no runtime
// enum object in the bundle and no enum-erasure pitfalls under isolatedModules.
export const EImagePumpSourceStatus = {
  pending: 'pending',
  loading: 'loading',
  loaded: 'loaded',
  failed: 'failed',
} as const

export type EImagePumpSourceStatus = typeof EImagePumpSourceStatus[keyof typeof EImagePumpSourceStatus]
