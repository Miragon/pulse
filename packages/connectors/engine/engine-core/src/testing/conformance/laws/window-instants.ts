import { IsoTimestamp } from "../../../model/ids.js"
import { Ensure } from "../ensure.js"

const MARGIN_MS = 60_000

const MILLISECOND = 1

export interface WindowBounds {
  readonly after?: IsoTimestamp
  readonly before?: IsoTimestamp
}

export interface WorldInstants {
  readonly each: readonly IsoTimestamp[]
  readonly first: IsoTimestamp
  readonly last: IsoTimestamp
}

export class WindowInstants {
  static of(
    values: readonly (IsoTimestamp | undefined)[],
    law: string,
    what: string,
  ): WorldInstants {
    const instants = values.map((value) => Ensure.defined(value, law, `${what} without its time`))
    const millis = [...new Set(instants.map((instant) => Date.parse(instant)))]
    const each = millis.sort((left, right) => left - right).map((at) => WindowInstants.at(at))
    return {
      each,
      first: Ensure.defined(each[0], law, `the world holds no ${what}`),
      last: Ensure.defined(each.at(-1), law, `the world holds no ${what}`),
    }
  }

  static boundsAt(instant: IsoTimestamp): readonly WindowBounds[] {
    const next = WindowInstants.at(Date.parse(instant) + MILLISECOND)
    return [{ after: instant, before: next }, { after: instant }, { before: instant }]
  }

  static holds(
    at: IsoTimestamp | undefined,
    after: IsoTimestamp | undefined,
    before: IsoTimestamp | undefined,
  ): boolean {
    const instant = at === undefined ? Number.NaN : Date.parse(at)
    return (
      (after === undefined || instant >= Date.parse(after)) &&
      (before === undefined || instant < Date.parse(before))
    )
  }

  static earlier(instant: IsoTimestamp): IsoTimestamp {
    return WindowInstants.at(Date.parse(instant) - MARGIN_MS)
  }

  static later(instant: IsoTimestamp): IsoTimestamp {
    return WindowInstants.at(Date.parse(instant) + MARGIN_MS)
  }

  private static at(millis: number): IsoTimestamp {
    return IsoTimestamp(new Date(millis).toISOString())
  }
}
