// istanbul ignore file
export default function createImagePromise(source: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    // eslint-disable-next-line unicorn/prefer-add-event-listener
    img.onload = () => {
      if ('decode' in img) {
        img.decode().then(() => {
          resolve(true)
        }, () => {
          resolve(false)
        })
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
