type KeysOf<T> = {
  [K in keyof T]: unknown
}

export abstract class Aggregate<T extends object, P extends KeysOf<T>> {
  protected readonly props: T
  private dirtyKeys: (keyof T)[] = []

  constructor(props: T, isNew: boolean) {
    this.props = new Proxy(props, {
      get: (target, prop) => target[prop as keyof T],
      set: (target, prop, value) => {
        if (target[prop as keyof T] === value) {
          return true
        }
        target[prop as keyof T] = value
        this.dirtyKeys.push(prop as keyof T)
        return true
      },
    })

    if (isNew) {
      this.dirtyKeys = Object.keys(props) as (keyof T)[]
    }
  }

  changes(): Partial<P> {
    const plain = this.toPlain()
    return this.dirtyKeys.reduce<Partial<P>>((acc, key) => {
      const plainKey = key as unknown as keyof P
      acc[plainKey] = plain[plainKey]
      return acc
    }, {})
  }

  abstract toPlain(): P
}
