import flushPromises from 'flush-promises'
import fc from 'fast-check'

import Deferred from '../tests/helpers/Deferred'

import timerPromise from './timerPromise'

import type { IImagePumpOptions } from './types'
import ImagePump from './ImagePump'
import createImagePromise from './createImagePromise'

jest.mock('./timerPromise')
jest.mock('./createImagePromise')

const createImagePromiseMock = jest.mocked(createImagePromise)
const timerPromiseMock = jest.mocked(timerPromise)

interface ITestImage {
  id: number
  name: string
  extension: string
}

// A small world on purpose: 2 images × 4 widths × 2 pump slots let random
// sequences hit queue contention, upgrades and dropState epochs quickly.
const maxActivePumps = 2
const widths = [100, 200, 300, 400] as const
type TestWidth = typeof widths[number]
const images: ITestImage[] = [
  { id: 1, name: 'a', extension: 'jpg' },
  { id: 2, name: 'b', extension: 'png' },
]

const imagePumpOptions: IImagePumpOptions<ITestImage, TestWidth, Omit<ITestImage, 'extension'>> = {
  maxActivePumps,
  widths,
  createImageId: (image) => `${image.id}/${image.name}`,
  createImageSrc: ({ id, name, extension }, width) => `${id}/${name}/${width}.${extension}`,
}

// The full (image, width) source space, precomputed for the oracle.
const widthBySource = new Map<string, TestWidth>()
const imageIndexBySource = new Map<string, number>()
const sourcesByImageIndex: string[][] = images.map(() => [])
for (const [imageIndex, { id, name, extension }] of images.entries()) {
  for (const width of widths) {
    const source = `${id}/${name}/${width}.${extension}`
    widthBySource.set(source, width)
    imageIndexBySource.set(source, imageIndex)
    sourcesByImageIndex[imageIndex]!.push(source)
  }
}

type IPropertyCommand =
  | { kind: 'subscribe'; imageIdx: number; widthIdx: number; immediate: boolean; onFailure: boolean }
  | { kind: 'unsubscribe'; index: number }
  | { kind: 'prefetch'; imageIdx: number; widthIdx: number }
  | { kind: 'dropState'; imageIdx: number }
  | { kind: 'settle'; index: number; ok: boolean }

const imageIndexArb = fc.integer({ min: 0, max: images.length - 1 })
const widthIndexArb = fc.integer({ min: 0, max: widths.length - 1 })
const commandsArb = fc.array(
  fc.oneof(
    fc.record({
      kind: fc.constant('subscribe' as const),
      imageIdx: imageIndexArb,
      widthIdx: widthIndexArb,
      immediate: fc.boolean(),
      onFailure: fc.boolean(),
    }),
    fc.record({ kind: fc.constant('unsubscribe' as const), index: fc.nat() }),
    fc.record({ kind: fc.constant('prefetch' as const), imageIdx: imageIndexArb, widthIdx: widthIndexArb }),
    fc.record({ kind: fc.constant('dropState' as const), imageIdx: imageIndexArb }),
    fc.record({ kind: fc.constant('settle' as const), index: fc.nat(), ok: fc.boolean() }),
  ),
  { maxLength: 30 },
)

describe('ImagePump property-based guarantees', () => {
  // Same determinism trick as ImagePump.spec.ts: the loader is a map of
  // deferreds and the backpressure timer resolves instantly, so every state
  // transition is one flushPromises() away.
  timerPromiseMock.mockResolvedValue(undefined)

  it('holds every guarantee under random command sequences', async () => {
    await fc.assert(
      fc.asyncProperty(commandsArb, async (commands: IPropertyCommand[]) => {
        const imagePump = new ImagePump(imagePumpOptions)
        const requested = new Map<string, number>()
        const failedInEpoch = new Set<string>()
        const violations: string[] = []
        // dropState starts a new epoch for an image: afterwards its sources may
        // be re-requested and its failed widths retried — both are legal.
        const epochByImage = [0, 0]
        const pendingLoads: { source: string; deferred: Deferred<boolean>; imageIdx: number; epoch: number }[] = []
        const deliveredByHandle = new Map<() => void, number[]>()
        const handles: (() => void)[] = []

        createImagePromiseMock.mockImplementation((source: string): Promise<boolean> => {
          requested.set(source, (requested.get(source) ?? 0) + 1)
          if (failedInEpoch.has(source)) violations.push(`re-requested a failed source: ${source}`)
          const deferred = new Deferred<boolean>()
          const imageIndex = imageIndexBySource.get(source) ?? -1
          pendingLoads.push({ source, deferred, imageIdx: imageIndex, epoch: epochByImage[imageIndex] ?? -1 })
          return deferred.promise
        })

        const assertInvariants = (): void => {
          // The concurrency budget is respected at every observed point.
          expect(imagePump.activePumps).toBeLessThanOrEqual(maxActivePumps)
          expect(imagePump.activePumps).toBeGreaterThanOrEqual(0)
          // One (imageId, width) — at most one request per epoch.
          expect([...requested].filter(([, count]) => count > 1).map(([source]) => source)).toStrictEqual([])
          // failed is terminal within an epoch.
          expect(violations).toStrictEqual([])
          // No-downgrade: delivered widths never decrease per subscriber.
          for (const delivered of deliveredByHandle.values()) {
            expect(delivered).toStrictEqual([...delivered].toSorted((a, b) => a - b))
          }
        }

        for (const command of commands) {
          switch (command.kind) {
            case 'subscribe': {
              const image = images[command.imageIdx % images.length]!
              const width = widths[command.widthIdx % widths.length]!
              const delivered: number[] = []
              const onFailure = command.onFailure ? jest.fn() : undefined
              const handle = imagePump.subscribe(
                image,
                width,
                (source) => {
                  // -1 marks a delivered source outside the ladder (a bug).
                  delivered.push(widthBySource.get(source) ?? -1)
                },
                {
                  ...(command.immediate && { immediate: true }),
                  ...(onFailure && { onFailure }),
                },
              )
              deliveredByHandle.set(handle, delivered)
              handles.push(handle)
              break
            }
            case 'unsubscribe': {
              if (handles.length === 0) break
              const [handle] = handles.splice(command.index % handles.length, 1)
              handle!()
              break
            }
            case 'prefetch': {
              const image = images[command.imageIdx % images.length]!
              imagePump.prefetch(image, widths[command.widthIdx % widths.length]!)
              break
            }
            case 'dropState': {
              const imageIndex = command.imageIdx % images.length
              const { id, name } = images[imageIndex]!
              imagePump.dropState({ id, name })
              epochByImage[imageIndex] = epochByImage[imageIndex]! + 1
              for (const source of sourcesByImageIndex[imageIndex]!) {
                requested.delete(source)
                failedInEpoch.delete(source)
              }
              break
            }
            case 'settle': {
              if (pendingLoads.length === 0) break
              const [load] = pendingLoads.splice(command.index % pendingLoads.length, 1)
              load!.deferred.resolve(command.ok)
              // A failure counts as terminal only while its epoch is current.
              if (!command.ok && load!.epoch === epochByImage[load!.imageIdx]!) {
                failedInEpoch.add(load!.source)
              }
              break
            }
          }
          await flushPromises()
          assertInvariants()
        }
      }),
      { numRuns: 200 },
    )
  }, 30_000)
})
