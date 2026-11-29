import { describe, expect, test } from "vitest"
import { EngineReloads } from "../../src/host-kit/index.js"
import { ManualScheduler } from "../core/support/manual-scheduler.js"

interface Read {
  readonly saw: string
  readonly answer: (failure?: Error) => void
}

class Engines {
  file = "one"
  shown: string | undefined
  readonly reads: Read[] = []
  readonly applied: string[] = []
  readonly failures: unknown[] = []
  readonly scheduler = new ManualScheduler()
  readonly reloads = new EngineReloads<string>(
    {
      read: () =>
        new Promise((resolve, reject) => {
          const saw = this.file
          this.reads.push({
            saw,
            answer: (failure) => {
              if (failure === undefined) {
                resolve(saw)
              } else {
                reject(failure)
              }
            },
          })
        }),
      apply: (loaded) => {
        this.shown = loaded
        this.applied.push(loaded)
      },
      failed: (error) => {
        this.failures.push(error)
      },
    },
    this.scheduler,
  )

  async answer(index: number, failure?: Error): Promise<void> {
    this.reads[index]?.answer(failure)
    await this.scheduler.settle()
  }
}

describe("the reloads of an editor's engines", () => {
  test("run one at a time, and a load a newer request overtook never applies", async () => {
    const engines = new Engines()
    const first = engines.reloads.now()
    engines.file = "two"
    const second = engines.reloads.now()
    const third = engines.reloads.now()

    expect(engines.reads.map((read) => read.saw)).toEqual(["one"])
    await engines.answer(0)
    expect(engines.reads.map((read) => read.saw)).toEqual(["one", "two"])
    await engines.answer(1)
    await Promise.all([first, second, third])

    expect(engines.applied).toEqual(["two"])
  })

  test("coalesce the triggers of a burst into one load once they rest", async () => {
    const engines = new Engines()
    engines.reloads.soon()
    await engines.scheduler.advance(200)
    engines.reloads.soon()
    engines.reloads.soon()
    await engines.scheduler.advance(299)
    expect(engines.reads).toEqual([])

    await engines.scheduler.advance(1)
    await engines.answer(0)

    expect(engines.applied).toEqual(["one"])
    expect(engines.scheduler.pending).toEqual([])
  })

  test("load at once on request, which covers a trigger still resting", async () => {
    const engines = new Engines()
    engines.reloads.soon()
    const now = engines.reloads.now()
    await engines.answer(0)
    await now
    await engines.scheduler.advance(1000)

    expect(engines.reads).toHaveLength(1)
  })

  test("reject the requests a failed load answered and load again for a newer one", async () => {
    const engines = new Engines()
    const failing = engines.reloads.now()
    await engines.answer(0, new Error("no folder"))
    await expect(failing).rejects.toThrow("no folder")

    const overtaken = engines.reloads.now()
    const newer = engines.reloads.now()
    await engines.answer(1, new Error("gone"))
    await engines.answer(2)
    await Promise.all([overtaken, newer])

    expect(engines.applied).toEqual(["one"])
  })

  test("tell a trigger's failure to the host, and start nothing once disposed", async () => {
    const engines = new Engines()
    engines.reloads.soon()
    await engines.scheduler.advance(300)
    await engines.answer(0, new Error("denied"))
    engines.reloads.soon()
    engines.reloads.dispose()
    await engines.scheduler.advance(1000)

    expect(engines.failures).toEqual([new Error("denied")])
    expect(engines.reads).toHaveLength(1)
  })
})
