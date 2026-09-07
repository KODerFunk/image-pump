// istanbul ignore file
export default function createImagePromise(source: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    // eslint-disable-next-line unicorn/prefer-add-event-listener
    img.onload = async () => {
      if ('decode' in img) {
        try {
          await img.decode()
          resolve(true)
        } catch {
          resolve(false)
        }
      } else {
        resolve(true)
      }
    }
    // eslint-disable-next-line unicorn/prefer-add-event-listener
    img.onerror = () => { resolve(false) }
    img.decoding = 'async'
    img.fetchPriority = 'low'
    img.src = source
  })
}
