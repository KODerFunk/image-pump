/**
 * @jest-environment jsdom
 */
import flushPromises from 'flush-promises'

import Deferred from '../tests/helpers/Deferred'

import timerPromise from './timerPromise'

import type { IImagePumpOptions } from './types'
import { EImagePumpSourceStatus } from './consts'
import ImagePump from './ImagePump'
import createImagePromise from './createImagePromise'

interface ITestImage {
  id: number
  name: string
  extension: string
}

jest.mock('./timerPromise')
jest.mock('./createImagePromise')
const createImagePromiseMock = jest.mocked(createImagePromise)
const timerPromiseMock = jest.mocked(timerPromise)

const maxActivePumps = 3
const widths = [100, 200, 300, 400, 500, 600, 700, 800] as const
const imagePumpOptions: IImagePumpOptions<ITestImage, typeof widths[number], Omit<ITestImage, 'extension'>> = {
  maxActivePumps,
  widths,
  createImageId: (image) => `${image.id}/${image.name}`,
  createImageSrc: ({ id, name, extension }, width) => `${id}/${name}/${width}.${extension}`,
}

describe('ImagePump', () => {
  let imagePump: ImagePump<ITestImage, typeof widths[number]>
  const deferredBySource = new Map<string, Deferred<boolean>>()

  createImagePromiseMock.mockImplementation((source: string): Promise<boolean> => {
    const deferred = new Deferred<boolean>()
    deferredBySource.set(source, deferred)
    return deferred.promise
  })

  // timerPromise (a real setTimeout) is mocked so the activePumps decrement
  // always happens as a micro-task, regardless of the wall-clock load duration.
  // Otherwise flushPromises() cannot await the macro-task and activePumps flaps.
  timerPromiseMock.mockResolvedValue(undefined)

  beforeEach(() => {
    imagePump = new ImagePump(imagePumpOptions)
    createImagePromiseMock.mockClear()
    deferredBySource.clear()
  })

  it('works with increase width subscribing', async () => {
    // Before subscribing the pump is empty
    expect(imagePump.activePumps).toBe(0)
    expect(imagePump.state).toStrictEqual(new Map())
    expect(imagePump.subscriptions).toStrictEqual([])

    const image1a: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const image1aa: ITestImage = { id: 1, name: 'aa', extension: 'png' }

    const callbackMock100 = jest.fn((_loadedSource: string): void => {})
    const callbackMock200 = jest.fn((_loadedSource: string): void => {})
    const callbackMock400 = jest.fn((_loadedSource: string): void => {})
    const callbackMock500 = jest.fn((_loadedSource: string): void => {})

    // Subscribe
    expect(imagePump.getAnyLoaded(image1a, 400)).toBe(undefined)
    const _unsubscribe1a100 = imagePump.subscribe(image1a, 100, callbackMock100)
    const _unsubscribe1aa100 = imagePump.subscribe(image1aa, 100, callbackMock100)
    expect(imagePump.getAnyLoaded(image1a, 400)).toBe('1/a/100.jpg')
    const unsubscribe1a400 = imagePump.subscribe(image1a, 400, callbackMock400)
    const _unsubscribe1a200 = imagePump.subscribe(image1a, 200, callbackMock200)
    const _unsubscribe1a500 = imagePump.subscribe(image1a, 500, callbackMock500)
    const unsubscribe1a600 = imagePump.subscribe(image1a, 600, () => {})
    const unsubscribe1a100_2 = imagePump.subscribe(image1a, 100, callbackMock100)
    const _unsubscribe1a100_3 = imagePump.subscribe(image1a, 100, callbackMock100)
    expect(imagePump.getAnyLoaded(image1a, 100)).toBe('1/a/100.jpg')
    expect(imagePump.getAnyLoaded(image1a, 200)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 300)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 400)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 500)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 700)).toBe('1/a/400.jpg')

    unsubscribe1a100_2()
    unsubscribe1a400()
    unsubscribe1a600()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps)
    expect(callbackMock100).toHaveBeenCalledTimes(0)
    expect(callbackMock200).toHaveBeenCalledTimes(0)
    expect(callbackMock400).toHaveBeenCalledTimes(0)
    expect(callbackMock500).toHaveBeenCalledTimes(0)
    expect(imagePump.activePumps).toBe(maxActivePumps)
    expect(imagePump.state).toStrictEqual(new Map([
      ['1/a', {
        100: {
          src: '1/a/100.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 2,
        },
        200: {
          src: '1/a/200.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
        400: {
          src: '1/a/400.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 0,
        },
        500: {
          src: '1/a/500.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
      }],
      ['1/aa', {
        100: {
          src: '1/aa/100.png',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 1,
        },
      }],
    ]))
    const subscriptions = [
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 100,
        widthKey: '100',
        callback: callbackMock100,
      },
      {
        imageId: '1/aa',
        image: { id: 1, name: 'aa', extension: 'png' },
        width: 100,
        widthKey: '100',
        callback: callbackMock100,
      },
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 200,
        widthKey: '200',
        callback: callbackMock200,
      },
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 500,
        widthKey: '500',
        callback: callbackMock500,
      },
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 100,
        widthKey: '100',
        callback: callbackMock100,
      },
    ]
    expect(imagePump.subscriptions).toStrictEqual(subscriptions)

    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    deferredBySource.get('1/aa/100.png')!.resolve(false)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps + 1)
    expect(callbackMock100).toHaveBeenCalledTimes(2)
    expect(callbackMock100).toHaveBeenNthCalledWith(1, '1/a/100.jpg')
    expect(callbackMock100).toHaveBeenNthCalledWith(2, '1/a/100.jpg')
    expect(callbackMock200).toHaveBeenCalledTimes(1)
    expect(callbackMock200).toHaveBeenNthCalledWith(1, '1/a/100.jpg')
    expect(callbackMock400).toHaveBeenCalledTimes(0)
    expect(callbackMock500).toHaveBeenCalledTimes(1)
    expect(callbackMock500).toHaveBeenNthCalledWith(1, '1/a/100.jpg')
    expect(imagePump.activePumps).toBe(2)
    expect(imagePump.state).toStrictEqual(new Map([
      ['1/a', {
        100: {
          src: '1/a/100.jpg',
          status: EImagePumpSourceStatus.loaded,
          subscriptions: 2,
        },
        200: {
          src: '1/a/200.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
        400: {
          src: '1/a/400.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 0,
        },
        500: {
          src: '1/a/500.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 1,
        },
      }],
      ['1/aa', {
        100: {
          src: '1/aa/100.png',
          status: EImagePumpSourceStatus.failed,
          subscriptions: 1,
        },
      }],
    ]))
    expect(imagePump.subscriptions).toStrictEqual(subscriptions)

    callbackMock100.mockReset()
    callbackMock200.mockReset()
    callbackMock400.mockReset()
    callbackMock500.mockReset()

    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps + 1)
    expect(callbackMock100).toHaveBeenCalledTimes(0)
    expect(callbackMock200).toHaveBeenCalledTimes(1)
    expect(callbackMock200).toHaveBeenNthCalledWith(1, '1/a/400.jpg')
    expect(callbackMock400).toHaveBeenCalledTimes(0)
    expect(callbackMock500).toHaveBeenCalledTimes(1)
    expect(callbackMock500).toHaveBeenNthCalledWith(1, '1/a/400.jpg')
    expect(imagePump.activePumps).toBe(1)
    expect(imagePump.state).toStrictEqual(new Map([
      ['1/a', {
        100: {
          src: '1/a/100.jpg',
          status: EImagePumpSourceStatus.loaded,
          subscriptions: 2,
        },
        200: {
          src: '1/a/200.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
        400: {
          src: '1/a/400.jpg',
          status: EImagePumpSourceStatus.loaded,
          subscriptions: 0,
        },
        500: {
          src: '1/a/500.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 1,
        },
      }],
      ['1/aa', {
        100: {
          src: '1/aa/100.png',
          status: EImagePumpSourceStatus.failed,
          subscriptions: 1,
        },
      }],
    ]))
    expect(imagePump.subscriptions).toStrictEqual(subscriptions)

    callbackMock100.mockReset()
    callbackMock200.mockReset()
    callbackMock400.mockReset()
    callbackMock500.mockReset()

    deferredBySource.get('1/a/500.jpg')!.resolve(true)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps + 1)
    expect(callbackMock100).toHaveBeenCalledTimes(0)
    expect(callbackMock200).toHaveBeenCalledTimes(0)
    expect(callbackMock400).toHaveBeenCalledTimes(0)
    expect(callbackMock500).toHaveBeenCalledTimes(1)
    expect(callbackMock500).toHaveBeenNthCalledWith(1, '1/a/500.jpg')
    expect(imagePump.activePumps).toBe(0)
  })


  it('works with decrease width subscribing', async () => {
    // Before subscribing the pump is empty
    expect(imagePump.activePumps).toBe(0)
    expect(imagePump.state).toStrictEqual(new Map())
    expect(imagePump.subscriptions).toStrictEqual([])

    const image1a: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const image1aa: ITestImage = { id: 1, name: 'aa', extension: 'png' }

    const callbackMock100 = jest.fn((_loadedSource: string): void => {})
    const callbackMock200 = jest.fn((_loadedSource: string): void => {})
    const callbackMock400 = jest.fn((_loadedSource: string): void => {})
    const callbackMock500 = jest.fn((_loadedSource: string): void => {})

    // Subscribe
    expect(imagePump.getAnyLoaded(image1a, 200)).toBe(undefined)
    const _unsubscribe1a400 = imagePump.subscribe(image1a, 400, callbackMock400)
    expect(imagePump.getAnyLoaded(image1a, 200)).toBe('1/a/400.jpg')
    const _unsubscribe1a500 = imagePump.subscribe(image1a, 500, callbackMock500)
    const _unsubscribe1aa100 = imagePump.subscribe(image1aa, 100, callbackMock100)
    expect(imagePump.getAnyLoaded(image1a, 200)).toBe('1/a/400.jpg')
    const unsubscribe1a200 = imagePump.subscribe(image1a, 200, callbackMock200)
    expect(imagePump.getAnyLoaded(image1a, 200)).toBe('1/a/400.jpg')
    const _unsubscribe1a100 = imagePump.subscribe(image1a, 100, callbackMock100)
    const unsubscribe1a500_2 = imagePump.subscribe(image1a, 500, callbackMock500)
    const _unsubscribe1a500_3 = imagePump.subscribe(image1a, 500, callbackMock500)
    expect(imagePump.getAnyLoaded(image1a, 100)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 200)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 300)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 400)).toBe('1/a/400.jpg')
    expect(imagePump.getAnyLoaded(image1a, 500)).toBe('1/a/500.jpg')
    expect(imagePump.getAnyLoaded(image1a, 700)).toBe('1/a/500.jpg')

    unsubscribe1a500_2()
    unsubscribe1a200()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps)
    expect(callbackMock100).toHaveBeenCalledTimes(0)
    expect(callbackMock200).toHaveBeenCalledTimes(0)
    expect(callbackMock400).toHaveBeenCalledTimes(0)
    expect(callbackMock500).toHaveBeenCalledTimes(0)
    expect(imagePump.activePumps).toBe(maxActivePumps)
    expect(imagePump.state).toStrictEqual(new Map([
      ['1/a', {
        400: {
          src: '1/a/400.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 1,
        },
        500: {
          src: '1/a/500.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 2,
        },
        100: {
          src: '1/a/100.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
      }],
      ['1/aa', {
        100: {
          src: '1/aa/100.png',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 1,
        },
      }],
    ]))
    const subscriptions = [
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 400,
        widthKey: '400',
        callback: callbackMock400,
      },
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 500,
        widthKey: '500',
        callback: callbackMock500,
      },
      {
        imageId: '1/aa',
        image: { id: 1, name: 'aa', extension: 'png' },
        width: 100,
        widthKey: '100',
        callback: callbackMock100,
      },
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 100,
        widthKey: '100',
        callback: callbackMock100,
      },
      {
        imageId: '1/a',
        image: { id: 1, name: 'a', extension: 'jpg' },
        width: 500,
        widthKey: '500',
        callback: callbackMock500,
      },
    ]
    expect(imagePump.subscriptions).toStrictEqual(subscriptions)

    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    deferredBySource.get('1/aa/100.png')!.resolve(false)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps)
    expect(callbackMock400).toHaveBeenCalledTimes(1)
    expect(callbackMock400).toHaveBeenNthCalledWith(1, '1/a/400.jpg')
    expect(callbackMock500).toHaveBeenCalledTimes(2)
    expect(callbackMock500).toHaveBeenNthCalledWith(1, '1/a/400.jpg')
    expect(callbackMock500).toHaveBeenNthCalledWith(2, '1/a/400.jpg')
    expect(callbackMock200).toHaveBeenCalledTimes(0)
    expect(callbackMock100).toHaveBeenCalledTimes(1)
    expect(callbackMock100).toHaveBeenNthCalledWith(1, '1/a/400.jpg')
    expect(imagePump.activePumps).toBe(1)
    expect(imagePump.state).toStrictEqual(new Map([
      ['1/a', {
        400: {
          src: '1/a/400.jpg',
          status: EImagePumpSourceStatus.loaded,
          subscriptions: 1,
        },
        500: {
          src: '1/a/500.jpg',
          status: EImagePumpSourceStatus.loading,
          subscriptions: 2,
        },
        100: {
          src: '1/a/100.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
      }],
      ['1/aa', {
        100: {
          src: '1/aa/100.png',
          status: EImagePumpSourceStatus.failed,
          subscriptions: 1,
        },
      }],
    ]))
    expect(imagePump.subscriptions).toStrictEqual(subscriptions)

    callbackMock400.mockReset()
    callbackMock500.mockReset()
    callbackMock200.mockReset()
    callbackMock100.mockReset()

    deferredBySource.get('1/a/500.jpg')!.resolve(true)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps)
    expect(callbackMock400).toHaveBeenCalledTimes(0)
    expect(callbackMock500).toHaveBeenCalledTimes(2)
    expect(callbackMock500).toHaveBeenNthCalledWith(1, '1/a/500.jpg')
    expect(callbackMock500).toHaveBeenNthCalledWith(2, '1/a/500.jpg')
    expect(callbackMock200).toHaveBeenCalledTimes(0)
    expect(callbackMock100).toHaveBeenCalledTimes(0)
    expect(imagePump.activePumps).toBe(0)
    expect(imagePump.state).toStrictEqual(new Map([
      ['1/a', {
        400: {
          src: '1/a/400.jpg',
          status: EImagePumpSourceStatus.loaded,
          subscriptions: 1,
        },
        500: {
          src: '1/a/500.jpg',
          status: EImagePumpSourceStatus.loaded,
          subscriptions: 2,
        },
        100: {
          src: '1/a/100.jpg',
          status: EImagePumpSourceStatus.pending,
          subscriptions: 1,
        },
      }],
      ['1/aa', {
        100: {
          src: '1/aa/100.png',
          status: EImagePumpSourceStatus.failed,
          subscriptions: 1,
        },
      }],
    ]))
    expect(imagePump.subscriptions).toStrictEqual(subscriptions)

    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(maxActivePumps)
    expect(imagePump.activePumps).toBe(0)
  })


  it('does not downgrade subscribers when a smaller width loads after a bigger one', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }

    const callbackMock100 = jest.fn((_loadedSource: string): void => {})
    const callbackMock400 = jest.fn((_loadedSource: string): void => {})

    // Two width subscriptions — both start in parallel (maxActivePumps = 3)
    const _unsubscribe100 = imagePump.subscribe(image, 100, callbackMock100)
    const _unsubscribe400 = imagePump.subscribe(image, 400, callbackMock400)

    expect(imagePump.activePumps).toBe(2)

    // Resolve the BIGGER one first
    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()

    // Both receive 400 (an up-fallback — correct)
    expect(callbackMock100).toHaveBeenCalledTimes(1)
    expect(callbackMock100).toHaveBeenCalledWith('1/a/400.jpg')
    expect(callbackMock400).toHaveBeenCalledTimes(1)
    expect(callbackMock400).toHaveBeenCalledWith('1/a/400.jpg')

    callbackMock100.mockReset()
    callbackMock400.mockReset()

    // Resolving the SMALLER one second — this is where the bug used to trigger
    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    // EXPECTATION: nobody must be notified (both already hold the 400 source)
    expect(callbackMock100).toHaveBeenCalledTimes(0)
    expect(callbackMock400).toHaveBeenCalledTimes(0)
  })

  it('a pumped extension is reused even when another one was requested', async () => {
    const imageJpg: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const imagePng: ITestImage = { id: 1, name: 'a', extension: 'png' } // same imageId '1/a'

    const callbackJpg = jest.fn((_loadedSource: string): void => {})
    const callbackPng = jest.fn((_loadedSource: string): void => {})

    // The first subscription (jpg) creates state with src '1/a/400.jpg' and starts loading
    const _unsubscribeJpg = imagePump.subscribe(imageJpg, 400, callbackJpg)
    // The second subscription (png) shares the same imageId/widthKey: only subscriptions++ happens
    const _unsubscribePng = imagePump.subscribe(imagePng, 400, callbackPng)

    // No duplicate request — only the first (jpg) source is loaded
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
    expect(createImagePromiseMock).toHaveBeenCalledWith('1/a/400.jpg')

    // getAnyLoaded for the png variant returns the already known jpg src too
    expect(imagePump.getAnyLoaded(imagePng, 400)).toBe('1/a/400.jpg')

    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()

    // Both subscriptions receive the src of the FIRST (jpg) extension
    expect(callbackJpg).toHaveBeenCalledTimes(1)
    expect(callbackJpg).toHaveBeenCalledWith('1/a/400.jpg')
    expect(callbackPng).toHaveBeenCalledTimes(1)
    expect(callbackPng).toHaveBeenCalledWith('1/a/400.jpg')
  })

  it('does not drive subscriptions negative on double unsubscribe', () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback = jest.fn((_loadedSource: string): void => {})

    const unsubscribe = imagePump.subscribe(image, 100, callback)
    expect(imagePump.state.get('1/a')!['100']!.subscriptions).toBe(1)

    unsubscribe()
    expect(imagePump.state.get('1/a')!['100']!.subscriptions).toBe(0)

    // A repeated unsubscribe must not drive the counter negative
    unsubscribe()
    expect(imagePump.state.get('1/a')!['100']!.subscriptions).toBe(0)
  })

  it('does not restart a failed width on re-subscribe', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe = imagePump.subscribe(image, 100, callback)
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)

    deferredBySource.get('1/a/100.jpg')!.resolve(false)
    await flushPromises()

    expect(imagePump.state.get('1/a')!['100']!.status).toBe(EImagePumpSourceStatus.failed)

    // Re-subscribing to the same failed width does not start a new load
    const _unsubscribe2 = imagePump.subscribe(image, 100, callback)
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
  })

  it('getAnyLoaded with onlyLoaded=true ignores loading fallbacks', () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback = jest.fn((_loadedSource: string): void => {})

    // Subscribe to 400 → loading
    const _unsubscribe = imagePump.subscribe(image, 400, callback)

    // Ask for 300 (not in state) — the regular fallback returns the loading 400
    expect(imagePump.getAnyLoaded(image, 300)).toBe('1/a/400.jpg')
    // onlyLoaded=true — loading fallbacks are not returned
    expect(imagePump.getAnyLoaded(image, 300, true)).toBe(undefined)
  })

  it('getAnyLoaded without width returns the closest loaded/loading width', () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }

    // No state — undefined
    expect(imagePump.getAnyLoaded(image, undefined)).toBe(undefined)

    const callback = jest.fn((_loadedSource: string): void => {})
    const _unsubscribe = imagePump.subscribe(image, 100, callback)

    // 100 — loading
    expect(imagePump.getAnyLoaded(image, undefined)).toBe('1/a/100.jpg')
  })

  it('does not notify a subscriber when a larger width loads if their exact width is already loaded', async () => {
    const image1: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback100a = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe100a = imagePump.subscribe(image1, 100, callback100a)

    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    expect(callback100a).toHaveBeenCalledTimes(1)
    expect(callback100a).toHaveBeenCalledWith('1/a/100.jpg')
    callback100a.mockReset()

    // Subscribe to and load 400 — the 100 subscriber (exact width already loaded) gets no upgrade
    const _unsubscribe400a = imagePump.subscribe(image1, 400, jest.fn())
    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()

    expect(callback100a).toHaveBeenCalledTimes(0)
  })

  it('does not upgrade when a width above the subscription is already loaded', async () => {
    // Subscribe to 100, 200 gets loaded (delivered to the subscriber as an up-fallback),
    // then 400 arrives — the 100 subscriber stays on 200, no upgrade happens
    const image2: ITestImage = { id: 2, name: 'b', extension: 'jpg' }
    const callback100b = jest.fn((_loadedSource: string): void => {})
    const callback200b = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe100b = imagePump.subscribe(image2, 100, callback100b)
    const _unsubscribe200b = imagePump.subscribe(image2, 200, callback200b)

    // Resolve 200 first — the 100 subscriber receives exactly 200 as an up-fallback
    deferredBySource.get('2/b/200.jpg')!.resolve(true)
    await flushPromises()

    expect(callback100b).toHaveBeenCalledTimes(1)
    expect(callback100b).toHaveBeenCalledWith('2/b/200.jpg')
    expect(callback200b).toHaveBeenCalledTimes(1)
    expect(callback200b).toHaveBeenCalledWith('2/b/200.jpg')
    callback100b.mockReset()
    callback200b.mockReset()

    // Resolving 100 — a downgrade against the loaded 200, nobody is disturbed
    deferredBySource.get('2/b/100.jpg')!.resolve(true)
    await flushPromises()

    expect(callback100b).toHaveBeenCalledTimes(0)
    expect(callback200b).toHaveBeenCalledTimes(0)

    // Subscribe to and load 400 — the 100 subscriber (already on 200) is not upgraded to 400
    const _unsubscribe400b = imagePump.subscribe(image2, 400, jest.fn())
    deferredBySource.get('2/b/400.jpg')!.resolve(true)
    await flushPromises()

    expect(callback100b).toHaveBeenCalledTimes(0)
    expect(callback200b).toHaveBeenCalledTimes(0)
  })

  it('processes the load queue at maxActivePumps = 1', async () => {
    const singlePump = new ImagePump<ITestImage, typeof widths[number]>({
      ...imagePumpOptions,
      maxActivePumps: 1,
    })
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback100 = jest.fn((_loadedSource: string): void => {})
    const callback400 = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe100 = singlePump.subscribe(image, 100, callback100)
    const _unsubscribe400 = singlePump.subscribe(image, 400, callback400)

    // At maxActivePumps = 1 only the first load is active
    expect(singlePump.activePumps).toBe(1)
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
    expect(createImagePromiseMock).toHaveBeenNthCalledWith(1, '1/a/100.jpg')

    // Resolve the first one — the second starts automatically from the queue
    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(2)
    expect(createImagePromiseMock).toHaveBeenNthCalledWith(2, '1/a/400.jpg')
    expect(singlePump.activePumps).toBe(1)

    // Resolve the second one — the queue is empty
    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()

    expect(singlePump.activePumps).toBe(0)
  })

  it('publishSuccess survives when all subscribers unsubscribe before the load completes', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback = jest.fn((_loadedSource: string): void => {})

    const unsubscribe = imagePump.subscribe(image, 100, callback)
    expect(imagePump.activePumps).toBe(1)

    unsubscribe()

    // The load completes after the unsubscribe — must not throw
    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    expect(callback).toHaveBeenCalledTimes(0)
    expect(imagePump.activePumps).toBe(0)
  })

  it('does not start a duplicate smaller-width load while a bigger one is loading', () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback100 = jest.fn((_loadedSource: string): void => {})
    const callback400 = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe400 = imagePump.subscribe(image, 400, callback400)
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
    expect(createImagePromiseMock).toHaveBeenCalledWith('1/a/400.jpg')

    // Subscribing to the smaller width 100 while 400 is loading — no duplicate load
    const _unsubscribe100 = imagePump.subscribe(image, 100, callback100)
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
  })

  it('throws in dev mode on invalid options', () => {
    expect(() => new ImagePump({ ...imagePumpOptions, maxActivePumps: 0 }))
      .toThrow('maxActivePumps must be a positive integer')
    expect(() => new ImagePump({ ...imagePumpOptions, maxActivePumps: 1.5 }))
      .toThrow('maxActivePumps must be a positive integer')
    expect(() => new ImagePump({ ...imagePumpOptions, widths: [] }))
      .toThrow('widths must not be empty')
    expect(() => new ImagePump({ ...imagePumpOptions, widths: [200, 100] }))
      .toThrow('widths must be in ascending order')
  })

  it('throws in dev mode on a width outside the ladder', () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const invalidWidth = 555 as typeof widths[number]
    expect(() => imagePump.subscribe(image, invalidWidth, jest.fn()))
      .toThrow('not in the widths ladder')
    expect(() => imagePump.getAnyLoaded(image, invalidWidth))
      .toThrow('not in the widths ladder')
  })

  it('isolates a throwing subscriber callback', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const throwing = jest.fn((): void => { throw new Error('consumer error') })
    const healthy = jest.fn((_loadedSource: string): void => {})

    const _unsubscribeThrowing = imagePump.subscribe(image, 100, throwing)
    const _unsubscribeHealthy = imagePump.subscribe(image, 200, healthy)

    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    // Both were notified despite the exception in the first callback
    expect(throwing).toHaveBeenCalledTimes(1)
    expect(healthy).toHaveBeenCalledTimes(1)
    expect(healthy).toHaveBeenCalledWith('1/a/100.jpg')

    // The pump stays alive: the 200 load proceeds and publishes the upgrade
    deferredBySource.get('1/a/200.jpg')!.resolve(true)
    await flushPromises()

    expect(healthy).toHaveBeenCalledTimes(2)
    expect(healthy).toHaveBeenLastCalledWith('1/a/200.jpg')
    expect(imagePump.activePumps).toBe(0)
  })

  it('treats a rejected loader as a failed load without jamming the pump', async () => {
    const image1: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const image2: ITestImage = { id: 2, name: 'b', extension: 'jpg' }
    const onFailure = jest.fn((_failure: { source: string; width: number }): void => {})
    const callback2 = jest.fn((_loadedSource: string): void => {})

    createImagePromiseMock.mockImplementationOnce(() => Promise.reject(new Error('loader crash')))
    const _unsubscribe1 = imagePump.subscribe(image1, 100, jest.fn(), { onFailure })
    const _unsubscribe2 = imagePump.subscribe(image2, 100, callback2)

    await flushPromises()

    expect(onFailure).toHaveBeenCalledTimes(1)
    expect(onFailure).toHaveBeenCalledWith({ source: '1/a/100.jpg', width: 100 })
    expect(imagePump.state.get('1/a')!['100']!.status).toBe(EImagePumpSourceStatus.failed)

    // The freed slot still serves the second image
    deferredBySource.get('2/b/100.jpg')!.resolve(true)
    await flushPromises()

    expect(callback2).toHaveBeenCalledTimes(1)
    expect(imagePump.activePumps).toBe(0)
  })

  it('dropState makes queued subscriptions of the image harmless', async () => {
    const singlePump = new ImagePump<ITestImage, typeof widths[number]>({
      ...imagePumpOptions,
      maxActivePumps: 1,
    })
    const image1: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const image2: ITestImage = { id: 2, name: 'b', extension: 'jpg' }
    const callback2 = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe1 = singlePump.subscribe(image1, 100, jest.fn()) // takes the only slot
    const _unsubscribe2 = singlePump.subscribe(image2, 100, callback2) // queued
    singlePump.dropState(image2) // dropped while still queued

    // Freeing the slot scans the queue — the stale subscription must not crash
    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
    expect(callback2).toHaveBeenCalledTimes(0)
    expect(singlePump.activePumps).toBe(0)
  })

  it('dropState silences an in-flight load and removes live subscriptions', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback = jest.fn((_loadedSource: string): void => {})
    const onFailure = jest.fn((_failure: { source: string; width: number }): void => {})

    const unsubscribe = imagePump.subscribe(image, 100, callback, { onFailure })
    imagePump.dropState(image)

    expect(imagePump.state.get('1/a')).toBe(undefined)
    expect(imagePump.subscriptions).toStrictEqual([])

    // The load completes after the drop — silently
    deferredBySource.get('1/a/100.jpg')!.resolve(true)
    await flushPromises()

    expect(callback).toHaveBeenCalledTimes(0)
    expect(onFailure).toHaveBeenCalledTimes(0)
    expect(imagePump.activePumps).toBe(0)

    // A stale unsubscribe is a harmless no-op
    expect(() => unsubscribe()).not.toThrow()
  })

  it('garbage-collects dead pending slots but keeps loaded ones as a cache', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }

    const unsubscribe400 = imagePump.subscribe(image, 400, jest.fn())
    // 100 stays pending — suppressed by the loading 400 above it
    const unsubscribe100 = imagePump.subscribe(image, 100, jest.fn())
    unsubscribe100()

    expect(imagePump.state.get('1/a')).toStrictEqual({
      400: { src: '1/a/400.jpg', status: EImagePumpSourceStatus.loading, subscriptions: 1 },
    })

    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()
    unsubscribe400()

    // The loaded slot stays even with zero subscriptions — it is the cache
    expect(imagePump.state.get('1/a')).toStrictEqual({
      400: { src: '1/a/400.jpg', status: EImagePumpSourceStatus.loaded, subscriptions: 0 },
    })
  })

  it('keeps a failed slot after the last unsubscribe (failed stays terminal)', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }

    const unsubscribe = imagePump.subscribe(image, 100, jest.fn())
    deferredBySource.get('1/a/100.jpg')!.resolve(false)
    await flushPromises()
    unsubscribe()

    expect(imagePump.state.get('1/a')).toStrictEqual({
      100: { src: '1/a/100.jpg', status: EImagePumpSourceStatus.failed, subscriptions: 0 },
    })
  })

  it('drops the image state when its only slot is a dead pending one', () => {
    const singlePump = new ImagePump<ITestImage, typeof widths[number]>({
      ...imagePumpOptions,
      maxActivePumps: 1,
    })
    const image1: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const image2: ITestImage = { id: 2, name: 'b', extension: 'jpg' }

    const _unsubscribe1 = singlePump.subscribe(image1, 100, jest.fn()) // takes the only slot
    const unsubscribe2 = singlePump.subscribe(image2, 100, jest.fn()) // pending, queued
    unsubscribe2()

    expect(singlePump.state.has('2/b')).toBe(false)
  })

  it('delivers the best known source synchronously with immediate: true', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback1 = jest.fn((_loadedSource: string): void => {})
    const callback2 = jest.fn((_loadedSource: string): void => {})

    // Nothing is known yet — immediate stays silent
    const _unsubscribe1 = imagePump.subscribe(image, 400, callback1, { immediate: true })
    expect(callback1).toHaveBeenCalledTimes(0)

    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()
    expect(callback1).toHaveBeenCalledTimes(1)

    // A later subscriber learns the loaded source right away
    const _unsubscribe2 = imagePump.subscribe(image, 200, callback2, { immediate: true })
    expect(callback2).toHaveBeenCalledTimes(1)
    expect(callback2).toHaveBeenCalledWith('1/a/400.jpg')
    // No duplicate load for 200: the loaded 400 above it suppresses it
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
  })

  it('isolates a throwing immediate callback', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const seeding = jest.fn((_loadedSource: string): void => {})

    // Seed a loaded 400 so a later immediate subscriber has something to get
    const _unsubscribeSeeding = imagePump.subscribe(image, 400, seeding)
    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()
    expect(seeding).toHaveBeenCalledWith('1/a/400.jpg')

    const throwing = jest.fn((): void => { throw new Error('consumer error') })
    // The synchronous immediate delivery must not throw out of subscribe
    expect(() => imagePump.subscribe(image, 200, throwing, { immediate: true })).not.toThrow()
    expect(throwing).toHaveBeenCalledTimes(1)
    expect(throwing).toHaveBeenCalledWith('1/a/400.jpg')
    // The subscription itself is registered despite the exception
    expect(imagePump.state.get('1/a')!['200']!.subscriptions).toBe(1)
  })

  it('notifies onFailure when a candidate width fails', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const onFailure100 = jest.fn((_failure: { source: string; width: number }): void => {})
    const onFailure400 = jest.fn((_failure: { source: string; width: number }): void => {})

    const _unsubscribe100 = imagePump.subscribe(image, 100, jest.fn(), { onFailure: onFailure100 })
    const _unsubscribe400 = imagePump.subscribe(image, 400, jest.fn(), { onFailure: onFailure400 })

    deferredBySource.get('1/a/100.jpg')!.resolve(false)
    await flushPromises()

    // 100 failed: it was a potential fallback for both subscribers
    expect(onFailure100).toHaveBeenCalledTimes(1)
    expect(onFailure100).toHaveBeenCalledWith({ source: '1/a/100.jpg', width: 100 })
    expect(onFailure400).toHaveBeenCalledTimes(1)
    expect(onFailure400).toHaveBeenCalledWith({ source: '1/a/100.jpg', width: 100 })

    deferredBySource.get('1/a/400.jpg')!.resolve(false)
    await flushPromises()

    expect(onFailure100).toHaveBeenCalledTimes(2)
    expect(onFailure100).toHaveBeenLastCalledWith({ source: '1/a/400.jpg', width: 400 })
    expect(onFailure400).toHaveBeenCalledTimes(2)
    expect(onFailure400).toHaveBeenLastCalledWith({ source: '1/a/400.jpg', width: 400 })
  })

  it('does not notify onFailure when a loaded width above already serves the subscriber', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const onFailure = jest.fn((_failure: { source: string; width: number }): void => {})
    const callback100 = jest.fn((_loadedSource: string): void => {})

    const _unsubscribe100 = imagePump.subscribe(image, 100, callback100, { onFailure })
    const _unsubscribe200 = imagePump.subscribe(image, 200, jest.fn())

    deferredBySource.get('1/a/200.jpg')!.resolve(true)
    await flushPromises()
    expect(callback100).toHaveBeenCalledWith('1/a/200.jpg')

    deferredBySource.get('1/a/100.jpg')!.resolve(false)
    await flushPromises()

    // 200 is loaded above the failed 100 — the failure changes nothing for anyone
    expect(onFailure).toHaveBeenCalledTimes(0)
  })

  it('prefetch warms the cache without keeping subscriptions', async () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    imagePump.prefetch(image, 400)

    expect(imagePump.subscriptions).toStrictEqual([])
    expect(createImagePromiseMock).toHaveBeenCalledTimes(1)
    expect(createImagePromiseMock).toHaveBeenCalledWith('1/a/400.jpg')

    deferredBySource.get('1/a/400.jpg')!.resolve(true)
    await flushPromises()

    expect(imagePump.state.get('1/a')).toStrictEqual({
      400: { src: '1/a/400.jpg', status: EImagePumpSourceStatus.loaded, subscriptions: 0 },
    })
  })

  it('prefetch of a superseded width leaves no dead slot', () => {
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const _unsubscribe400 = imagePump.subscribe(image, 400, jest.fn()) // 400 is loading
    imagePump.prefetch(image, 100) // suppressed by the loading 400 above

    expect(imagePump.state.get('1/a')).toStrictEqual({
      400: { src: '1/a/400.jpg', status: EImagePumpSourceStatus.loading, subscriptions: 1 },
    })
  })

  it('treats a stalled load as failed after loadTimeoutMs', async () => {
    const timeoutPump = new ImagePump<ITestImage, typeof widths[number]>({
      ...imagePumpOptions,
      loadTimeoutMs: 5,
    })
    const image: ITestImage = { id: 1, name: 'a', extension: 'jpg' }
    const callback = jest.fn((_loadedSource: string): void => {})
    const onFailure = jest.fn((_failure: { source: string; width: number }): void => {})

    timeoutPump.subscribe(image, 100, callback, { onFailure })
    // The loader deferred never resolves; the (mocked instant) timeout breaks the stall
    await flushPromises()

    expect(callback).toHaveBeenCalledTimes(0)
    expect(onFailure).toHaveBeenCalledTimes(1)
    expect(onFailure).toHaveBeenCalledWith({ source: '1/a/100.jpg', width: 100 })
    expect(timeoutPump.state.get('1/a')!['100']!.status).toBe(EImagePumpSourceStatus.failed)
    expect(timeoutPump.activePumps).toBe(0)
  })
})
