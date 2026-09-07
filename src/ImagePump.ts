import type {
  IImagePumpImageState,
  IImagePumpImageSubscription,
  IImagePumpOptions,
  IImagePumpSubscribeOptions,
} from './types.js'
import {
  EImagePumpSourceStatus,
  IMAGE_PUMP_AFTER_LOAD_DELAY,
} from './consts.js'
import createImagePromise from './createImagePromise.js'
import timerPromise from './timerPromise.js'

// Prefetch consumes nothing that gets delivered; an extracted noop keeps the
// arrow out of scoping lints and out of per-call allocations.
const noopSubscriptionCallback = (): void => {}

export default class ImagePump<I extends ID, W extends number, ID = I> {
  private readonly lastWidthIndex: number
  private readonly indexByWidth: Map<`${W}`, number>
  private readonly widthKeys: `${W}`[]

  createImageSrc: IImagePumpOptions<I, W, ID>['createImageSrc']

  #state = new Map<string, IImagePumpImageState<W>>()
  #subscriptions: IImagePumpImageSubscription<I, W>[] = []
  #activePumps = 0

  /**
   * Live `(imageId, width)` slot cache. Read-only view for consumers —
   * mutating a slot (`status`, `src`) breaks the pump's invariants.
   */
  get state(): ReadonlyMap<string, IImagePumpImageState<W>> {
    return this.#state
  }

  /**
   * Live subscription list, exposed for inspection only: `callback` /
   * `onFailure` are consumer internals — never call them.
   */
  get subscriptions(): readonly IImagePumpImageSubscription<I, W>[] {
    return this.#subscriptions
  }

  /**
  Number of loads currently holding a pump slot.
  */
  get activePumps(): number {
    return this.#activePumps
  }

  constructor(private readonly options: IImagePumpOptions<I, W, ID>) {
    this.lastWidthIndex = options.widths.length - 1
    this.widthKeys = options.widths.map(String) as `${W}`[]
    this.indexByWidth = new Map(this.widthKeys.map((widthKey, index) => [widthKey, index]))
    this.createImageSrc = options.createImageSrc
    // istanbul ignore next
    if (process.env.NODE_ENV !== 'production') {
      const { maxActivePumps, widths } = options
      if (!Number.isSafeInteger(maxActivePumps) || maxActivePumps < 1) {
        throw new Error(`ImagePump: maxActivePumps must be a positive integer, got ${maxActivePumps}`)
      }
      if (widths.length === 0) {
        throw new Error('ImagePump: widths must not be empty')
      }
      let previousWidth: W | undefined
      for (const [index, width] of widths.entries()) {
        if (index > 0 && previousWidth! >= width) {
          throw new Error(`ImagePump: widths must be in ascending order: ${JSON.stringify(widths)}`)
        }
        previousWidth = width
      }
    }
  }

  dropState(image: ID): void {
    const { createImageId } = this.options
    const imageId = createImageId(image)
    this.#state.delete(imageId)
    // Forgetting the image forgets its demand too: live subscriptions of the
    // dropped image must not load or publish anymore, and in-flight loads
    // notice the missing state and finish silently. Unsubscribe functions
    // handed out earlier become no-ops.
    for (let index = this.#subscriptions.length - 1; index >= 0; index--) {
      if (this.#subscriptions[index]!.imageId === imageId) {
        this.#subscriptions.splice(index, 1)
      }
    }
  }

  subscribe(
    image: I,
    width: W,
    callback: (loadedSource: string) => void,
    options: IImagePumpSubscribeOptions<W> = {},
  ): () => void {
    const widthKey = String(width) as `${W}`
    this.assertKnownWidth(width, widthKey)
    if (options.immediate) {
      // Deliver the best already-known source right away; later loads still
      // upgrade it through the regular callback.
      const bestSource = this.getAnyLoaded(image, width)
      if (bestSource !== undefined) {
        // Same isolation as in publishSuccess: the exception stays with the
        // consumer instead of breaking the subscribe call.
        try {
          callback(bestSource)
        } catch { /* swallowed on purpose */ }
      }
    }
    const { createImageId } = this.options
    const imageId = createImageId(image)
    const imageState = this.getImageState(imageId)
    if (widthKey in imageState) {
      imageState[widthKey]!.subscriptions++
    } else {
      imageState[widthKey] = {
        src: this.createImageSrc(image, width),
        status: EImagePumpSourceStatus.pending,
        subscriptions: 1,
      }
    }
    // onFailure is spread conditionally so the subscription shape stays
    // predictable for strict-equality assertions (no undefined keys).
    const subscription: IImagePumpImageSubscription<I, W> = {
      imageId,
      image,
      width,
      widthKey,
      callback,
      ...(options.onFailure && { onFailure: options.onFailure }),
    }
    this.#subscriptions.push(subscription)
    this.tryLoad(subscription)

    // unsubscribe
    return () => {
      const index = this.#subscriptions.indexOf(subscription)
      if (index !== -1) {
        this.#subscriptions.splice(index, 1)
        const sourceState = imageState[widthKey]!
        sourceState.subscriptions--
        // A pending slot without subscribers is unreachable garbage (only
        // subscriptions trigger loads): drop it so long-lived galleries do
        // not accumulate dead slots. Loaded slots stay as a cache; failed
        // slots stay to keep `failed` terminal for re-subscribes.
        if (
          sourceState.subscriptions === 0
          && sourceState.status === EImagePumpSourceStatus.pending
        ) {
          delete imageState[widthKey]
          if (Object.keys(imageState).length === 0) this.#state.delete(imageId)
        }
      }
    }
  }

  /**
   * Warm the cache for `(image, width)` without keeping a subscription
   * (hover-preloads, next carousel slides, …). The needed load (if any) is
   * started by the short-lived subscription below; unsubscribing does not
   * stop in-flight loads.
   */
  prefetch(image: I, width: W): void {
    this.subscribe(image, width, noopSubscriptionCallback)()
  }

  private tryLoad(subscription: IImagePumpImageSubscription<I, W>) {
    if (this.#activePumps < this.options.maxActivePumps && this.needsLoad(subscription)) {
      void this.load(subscription)
    }
  }

  private needsLoad({ imageId, widthKey }: IImagePumpImageSubscription<I, W>): boolean {
    const imageState = this.#state.get(imageId)
    // A stale subscription of a dropped image: there is nothing to load for it.
    if (!imageState) return false
    if (imageState[widthKey]?.status === EImagePumpSourceStatus.failed) {
      return false
    }
    let widthIndex = this.indexByWidth.get(widthKey)!
    while (widthIndex <= this.lastWidthIndex) {
      const tryWidthKey = this.widthKeys[widthIndex]!
      if (tryWidthKey in imageState) {
        const imageWidthState = imageState[tryWidthKey]!
        if (
          imageWidthState.status === EImagePumpSourceStatus.loaded
          || imageWidthState.status === EImagePumpSourceStatus.loading
        ) return false
      }
      widthIndex++
    }
    return true
  }

  private async load({ imageId, widthKey }: IImagePumpImageSubscription<I, W>) {
    this.#activePumps++
    try {
      const sourceState = this.#state.get(imageId)?.[widthKey]
      if (!sourceState) return // the state was dropped before the load began
      sourceState.status = EImagePumpSourceStatus.loading
      const startTime = Date.now()
      let isResult = false
      try {
        isResult = await this.createSourceLoadPromise(sourceState.src)
      } catch {
        // A rejected loader (e.g. a custom one) is a failed load, not a pump error.
        isResult = false
      }
      const duration = Date.now() - startTime
      // The slot may have been dropped (or dropped and re-created) while
      // loading: never touch a slot we no longer own.
      const imageState = this.#state.get(imageId)
      if (!imageState || imageState[widthKey] !== sourceState) return
      sourceState.status = isResult ? EImagePumpSourceStatus.loaded : EImagePumpSourceStatus.failed
      if (isResult) {
        this.publishSuccess(imageId, widthKey, sourceState.src, imageState)
      } else {
        this.publishFailure(imageId, widthKey, sourceState.src, imageState)
      }
      // Backpressure: when a load outlasts the pause itself, hold the slot for
      // a couple of frames so upgrade bursts cannot saturate the channel.
      if (duration > IMAGE_PUMP_AFTER_LOAD_DELAY) {
        await timerPromise(IMAGE_PUMP_AFTER_LOAD_DELAY)
      }
    } finally {
      // Release the slot no matter what happened above: a lost slot would
      // permanently shrink the pump's concurrency budget.
      this.#activePumps--
      const nextLoad = this.getNextLoad()
      if (nextLoad) void this.load(nextLoad)
    }
  }

  private async createSourceLoadPromise(source: string): Promise<boolean> {
    const loadPromise = createImagePromise(source)
    const { loadTimeoutMs } = this.options
    if (!loadTimeoutMs) return loadPromise
    // A stalled request would hold its pump slot forever: race it with a timeout.
    const timeoutLoad = async (): Promise<boolean> => {
      await timerPromise(loadTimeoutMs)
      return false
    }
    return Promise.race([loadPromise, timeoutLoad()])
  }

  private getNextLoad(): IImagePumpImageSubscription<I, W> | undefined {
    // TODO: prioritize (visible-first, recency, etc.)
    return this.#subscriptions.find((subscription) => this.needsLoad(subscription))
  }

  /**
   * Subscribers that would receive the width at `widthKey` if it finished
   * loading now: nobody may be served by a loaded width above it (the
   * current width would be a downgrade), and subscribers at or below the
   * closest loaded width below already hold an equal or better source.
   */
  private getRecipients(
    imageId: string,
    widthKey: `${W}`,
    imageState: IImagePumpImageState<W>,
  ): IImagePumpImageSubscription<I, W>[] {
    const widthIndex = this.indexByWidth.get(widthKey)!
    // If a width ABOVE widthIndex is already loaded, the current one is a
    // downgrade for every subscriber: each has already received that larger
    // width through a previous publishSuccess/getAnyLoaded.
    for (let checkIndex = widthIndex + 1; checkIndex <= this.lastWidthIndex; checkIndex++) {
      const tryWidthKey = this.widthKeys[checkIndex]!
      if (
        tryWidthKey in imageState
        && imageState[tryWidthKey]!.status === EImagePumpSourceStatus.loaded
      ) {
        return []
      }
    }

    // Find the closest loaded width BELOW widthIndex — subscribers at it and
    // below already hold an equal or smaller width, they are skipped.
    let lowWidthIndex = widthIndex - 1
    while (lowWidthIndex >= 0) {
      const tryWidthKey = this.widthKeys[lowWidthIndex]!
      if (tryWidthKey in imageState) {
        const imageWidthState = imageState[tryWidthKey]!
        if (imageWidthState.status === EImagePumpSourceStatus.loaded) break
      }
      lowWidthIndex--
    }

    return this.#subscriptions.filter((subscription) => (
      subscription.imageId === imageId
      && this.indexByWidth.get(subscription.widthKey)! > lowWidthIndex
    ))
  }

  private publishSuccess(
    imageId: string,
    widthKey: `${W}`,
    source: string,
    imageState: IImagePumpImageState<W>,
  ) {
    for (const { callback } of this.getRecipients(imageId, widthKey, imageState)) {
      // A throwing consumer callback is isolated: it must not break the
      // remaining notifications or the pump itself.
      try {
        callback(source)
      } catch { /* swallowed on purpose */ }
    }
  }

  private publishFailure(
    imageId: string,
    widthKey: `${W}`,
    source: string,
    imageState: IImagePumpImageState<W>,
  ) {
    const width = Number(widthKey) as W
    for (const { onFailure } of this.getRecipients(imageId, widthKey, imageState)) {
      if (!onFailure) continue
      try {
        onFailure({ source, width })
      } catch { /* swallowed on purpose */ }
    }
  }

  private getImageState(imageId: string): IImagePumpImageState<W> {
    let imageState = this.#state.get(imageId)
    if (imageState) return imageState
    imageState = {}
    this.#state.set(imageId, imageState)
    return imageState
  }

  getAnyLoaded(image: I, width: W | undefined, onlyLoaded = false): string | undefined {
    const { createImageId } = this.options
    if (width !== undefined) {
      this.assertKnownWidth(width, String(width) as `${W}`)
    }
    const imageId = createImageId(image)
    const imageState = this.#state.get(imageId)
    if (!imageState) return undefined
    if (width === undefined) {
      let widthIndex = this.lastWidthIndex
      // Look for the closest smaller loaded or loading width
      while (widthIndex >= 0) {
        const tryWidth = this.widthKeys[widthIndex]!
        if (tryWidth in imageState) {
          const imageWidthState = imageState[tryWidth]!
          if (
            imageWidthState.status === EImagePumpSourceStatus.loaded
            || imageWidthState.status === EImagePumpSourceStatus.loading
          ) return imageWidthState.src
        }
        widthIndex--
      }
      return undefined
    }
    const widthKey = String(width) as `${W}`
    // Try the exact width first
    if (widthKey in imageState) {
      const imageWidthState = imageState[widthKey]!
      if (
        imageWidthState.status === EImagePumpSourceStatus.loaded
        || imageWidthState.status === EImagePumpSourceStatus.loading
      ) return imageWidthState.src
    }
    const requestWidthIndex = this.indexByWidth.get(widthKey)!
    let result = this.getAnyUp(imageState, requestWidthIndex, EImagePumpSourceStatus.loaded)
    if (result) return result
    result = this.getAnyDown(imageState, requestWidthIndex, EImagePumpSourceStatus.loaded)
    if (result || onlyLoaded) return result
    result = this.getAnyUp(imageState, requestWidthIndex, EImagePumpSourceStatus.loading)
    if (result) return result
    result = this.getAnyDown(imageState, requestWidthIndex, EImagePumpSourceStatus.loading)
    return result
  }

  private getAnyUp(
    imageState: IImagePumpImageState<W>,
    requestWidthIndex: number,
    soughtStatus: EImagePumpSourceStatus,
  ): string | undefined {
    let widthIndex = requestWidthIndex
    // Look for the closest bigger width with the sought status
    while (widthIndex < this.lastWidthIndex) {
      widthIndex++
      const tryWidth = this.widthKeys[widthIndex]!
      if (tryWidth in imageState) {
        const imageWidthState = imageState[tryWidth]!
        if (imageWidthState.status === soughtStatus) return imageWidthState.src
      }
    }
    return undefined
  }

  private getAnyDown(
    imageState: IImagePumpImageState<W>,
    requestWidthIndex: number,
    soughtStatus: EImagePumpSourceStatus,
  ): string | undefined {
    let widthIndex = requestWidthIndex
    // Look for the closest smaller width with the sought status
    while (widthIndex > 0) {
      widthIndex--
      const tryWidth = this.widthKeys[widthIndex]!
      if (tryWidth in imageState) {
        const imageWidthState = imageState[tryWidth]!
        if (imageWidthState.status === soughtStatus) return imageWidthState.src
      }
    }
    return undefined
  }

  // istanbul ignore next
  private assertKnownWidth(width: W, widthKey: `${W}`): void {
    if (process.env.NODE_ENV !== 'production' && !this.indexByWidth.has(widthKey)) {
      throw new Error(
        `ImagePump: width ${width} is not in the widths ladder: ${JSON.stringify(this.options.widths)}`,
      )
    }
  }
}
