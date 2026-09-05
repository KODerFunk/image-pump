// A promise with externally exposed resolve/reject plus a status flag for
// synchronous assertions. Promise.withResolvers would replace the manual
// executor, but the minimum supported Node 20 runtime does not ship it yet.
export default class Deferred<T> implements PromiseLike<T> {
  status: 'pending' | 'fulfilled' | 'rejected' = 'pending'

  resolve!: (value: T | PromiseLike<T>) => void

  reject!: (reason: unknown) => void

  // eslint-disable-next-line unicorn/no-thenable
  then!: Promise<T>['then']

  readonly promise: Promise<T>

  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      // The status flag is set before resolving: `.then` continuations run in
      // later microtasks, so they always observe the final status.
      this.resolve = (result) => {
        this.status = 'fulfilled'
        resolve(result)
      }
      this.reject = (reason) => {
        this.status = 'rejected'
        reject(reason)
      }
    })
    // eslint-disable-next-line unicorn/no-thenable
    this.then = this.promise.then.bind(this.promise)
  }
}
