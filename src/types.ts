import type { EImagePumpSourceStatus } from './consts.js'

export interface IImagePumpOptions<I extends ID, W extends number, ID> {
  maxActivePumps: number
  widths: readonly W[]
  /**
  Deterministic cache key (same image → same key); called on every lookup, must not throw.
  */
  createImageId: (image: ID) => string
  /**
  Source URL for `(image, width)`, computed once per slot; must not throw.
  */
  createImageSrc: (image: I, width: W) => string
  /**
   * Stall kill-switch: how long a single load may take before it is treated
   * as failed. Without it a stalled request would hold its pump slot forever.
   * `0` (the default) disables the timeout.
   */
  loadTimeoutMs?: number
}

export interface IImagePumpLoadFailure<W extends number> {
  /**
  The source that failed to load.
  */
  source: string
  /**
  The ladder width that failed.
  */
  width: W
}

export interface IImagePumpSubscribeOptions<W extends number> {
  /**
   * Deliver the best already-known source (if any) synchronously at subscribe
   * time. Without it a subscription only hears about loads that finish later,
   * so late subscribers must read `getAnyLoaded` themselves.
   */
  immediate?: boolean
  /**
   * Notified when a candidate width for the image fails to load while this
   * subscription could have received it — the same no-downgrade rules as for
   * success delivery (e.g. LQIP fallbacks).
   */
  onFailure?: (failure: IImagePumpLoadFailure<W>) => void
}

export interface IImagePumpImageSubscription<I, W extends number> {
  imageId: string
  image: I
  width: W
  widthKey: `${W}`
  callback: (source: string) => void
  onFailure?: (failure: IImagePumpLoadFailure<W>) => void
}

export interface IImagePumpSourceState {
  src: string
  status: EImagePumpSourceStatus
  subscriptions: number
}

export type IImagePumpImageState<W extends number> = Partial<Record<`${W}`, IImagePumpSourceState>>
