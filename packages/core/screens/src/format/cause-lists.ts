import type {
  CauseGroupData,
  CauseListData,
  CauseNewestData,
  CauseProcessData,
  CauseReadData,
  CauseTotalsData,
  CauseUnreadCode,
} from "./cause-list-data.js"
import { CauseOrder } from "./cause-order.js"
import { CauseScope } from "./cause-scope.js"
import { CauseShares, type CauseBounds, type CauseListPage } from "./cause-shares.js"

export interface CauseEngineData {
  readonly engine: string
  readonly asOf: string | null
  readonly read: CauseReadData | null
  readonly unread?: readonly CauseUnreadCode[]
}

export interface CauseListsProcessData extends CauseProcessData {
  readonly engines: readonly string[]
  readonly moreCausesAtLeast?: true
}

export interface CauseListsNewestData extends CauseNewestData {
  readonly engine: string
}

export interface CauseListsGroupData extends Omit<CauseGroupData, "newest"> {
  readonly engines: readonly string[]
  readonly newest: CauseListsNewestData
}

export interface CauseListsTotalsData extends CauseTotalsData {
  readonly engines: number
}

export interface CauseListsData {
  readonly asOf: string | null
  readonly engines: readonly CauseEngineData[]
  readonly complete: boolean
  readonly olderBefore: string | null
  readonly totals: CauseListsTotalsData
  readonly processes: readonly CauseListsProcessData[]
  readonly groups: readonly CauseListsGroupData[]
  readonly types: readonly string[]
}

interface Part<Data> {
  readonly engine: string
  readonly data: Data
  readonly listed: number
}

type Joined<Data> = [Part<Data>, ...Part<Data>[]]

type JoinedProcess = Omit<CauseListsProcessData, "moreCauses"> & {
  readonly parts: Joined<CauseProcessData>
}

interface Placed {
  readonly process: CauseListsProcessData
  readonly groups: readonly CauseListsGroupData[]
}

export class CauseLists {
  static readonly MESSAGE_LENGTH = 300

  static mayBeCut({ message }: Pick<CauseGroupData, "message">): boolean {
    return message.length >= CauseLists.MESSAGE_LENGTH
  }

  static merged(lists: readonly CauseListData[], unread: readonly string[] = []): CauseListsData {
    const unknown = lists.filter((list) => CauseLists.listsNoProcess(list))
    const pages = lists
      .filter((list) => !CauseLists.listsNoProcess(list))
      .map((list) => CauseLists.firstPage(list))
    const shares = pages.map((page) => CauseShares.of(page))
    const anyProcess = shares.map((share) => share.ofAnyProcess())
    const joined = CauseLists.joined(
      pages.flatMap((page) => page.processes.map((data) => CauseLists.part(page, data))),
      (part) => CauseShares.processId(part.data),
    ).map((parts) => CauseLists.processOf(parts, anyProcess))
    joined.sort((left, right) => CauseOrder.processes(left, right))
    const groups = CauseLists.joined(
      pages.flatMap((page) =>
        page.groups.map((data) => ({ engine: page.engine, data, listed: 0 })),
      ),
      (part) => JSON.stringify([CauseShares.processId(part.data), part.data.key]),
    ).map((parts) => CauseLists.groupOf(parts, shares))
    const placed = CauseLists.placed(joined, groups, pages)
    return {
      asOf: CauseLists.earliest(pages.map((page) => page.asOf)),
      engines: [
        ...pages.map((page) => CauseLists.engineOf(page)),
        ...unknown.map(({ engine, unread: codes }) => ({
          engine,
          asOf: null,
          read: null,
          unread: codes,
        })),
        ...unread.map((engine) => ({ engine, asOf: null, read: null })),
      ],
      complete: pages.every((page) => page.read.complete),
      olderBefore: CauseLists.latest(pages.flatMap((page) => CauseLists.olderOf(page.read))),
      totals: { engines: pages.length, processes: joined.length, ...CauseLists.totalsOf(pages) },
      processes: placed.map(({ process }) => process),
      groups: placed.flatMap((place) => place.groups),
      types: [...new Set(pages.flatMap((page) => page.types))].sort((left, right) =>
        CauseOrder.text(left, right),
      ),
    }
  }

  private static firstPage(list: CauseListData): CauseListPage {
    if (!CauseLists.isFirst(list)) {
      throw new RangeError(`The causes of ${list.engine} are a later page, not a list to merge.`)
    }
    return list
  }

  private static listsNoProcess({ unread }: CauseListData): boolean {
    return unread?.includes("noProcessListed") === true
  }

  private static isFirst(list: CauseListData): list is CauseListPage {
    return list.totals !== null
  }

  private static part(page: CauseListPage, data: CauseProcessData): Part<CauseProcessData> {
    const id = CauseShares.processId(data)
    const listed = page.groups.filter((group) => CauseShares.processId(group) === id).length
    return { engine: page.engine, data, listed }
  }

  private static joined<Data>(
    parts: readonly Part<Data>[],
    idOf: (part: Part<Data>) => string,
  ): Joined<Data>[] {
    const joined = new Map<string, Joined<Data>>()
    for (const part of parts) {
      const known = joined.get(idOf(part))
      if (known === undefined) {
        joined.set(idOf(part), [part])
      } else {
        known.push(part)
      }
    }
    return [...joined.values()]
  }

  private static processOf(
    parts: Joined<CauseProcessData>,
    anyProcess: readonly CauseBounds[],
  ): JoinedProcess {
    const [{ data }] = parts
    const all = parts.map((part) => part.data)
    const name = all.find((part) => part.name !== undefined)?.name
    return {
      bpmnProcessId: data.bpmnProcessId,
      ...(data.tenantId === undefined ? {} : { tenantId: data.tenantId }),
      ...(name === undefined ? {} : { name }),
      ...CauseLists.wholeSum(
        all.map((part) => part.running),
        "running",
      ),
      ...CauseLists.wholeSum(
        all.map((part) => part.withIncident),
        "withIncident",
      ),
      incidents: CauseLists.sum(all.map((part) => part.incidents)),
      ...CauseLists.when(
        all.some((part) => part.incidentsAtLeast === true) ||
          anyProcess.some((bounds) => bounds.countAtLeast),
        "incidentsAtLeast",
      ),
      ...CauseLists.when(
        all.every((part) => part.unlisted === true),
        "unlisted",
      ),
      read: CauseLists.sum(all.map((part) => part.read)),
      lastHour: CauseLists.sum(all.map((part) => part.lastHour)),
      ...CauseLists.when(
        all.some((part) => part.lastHourAtLeast === true) ||
          anyProcess.some((bounds) => bounds.lastHourAtLeast),
        "lastHourAtLeast",
      ),
      engines: parts.map((part) => part.engine),
      parts,
    }
  }

  private static groupOf(
    parts: Joined<CauseGroupData>,
    shares: readonly CauseShares[],
  ): CauseListsGroupData {
    const newest = parts.reduce((kept, part) =>
      Date.parse(part.data.newest.createdAt) > Date.parse(kept.data.newest.createdAt) ? part : kept,
    )
    const all = parts.map((part) => part.data)
    const { bpmnProcessId, tenantId, elementId, type, signature, key, message, rootCause } =
      newest.data
    const unseen = shares.map((share) => share.ofCause(CauseShares.processId(newest.data), key))
    return {
      bpmnProcessId,
      ...(tenantId === undefined ? {} : { tenantId }),
      elementId,
      type,
      signature,
      key,
      message,
      ...(rootCause === undefined ? {} : { rootCause }),
      count: CauseLists.sum(all.map((part) => part.count)),
      ...CauseLists.when(
        all.some((part) => part.countAtLeast === true) ||
          unseen.some((bounds) => bounds.countAtLeast),
        "countAtLeast",
      ),
      lastHour: CauseLists.sum(all.map((part) => part.lastHour)),
      ...CauseLists.when(
        all.some((part) => part.lastHourAtLeast === true) ||
          unseen.some((bounds) => bounds.lastHourAtLeast),
        "lastHourAtLeast",
      ),
      newest: { ...newest.data.newest, engine: newest.engine },
      engines: parts.map((part) => part.engine),
    }
  }

  private static placed(
    joined: readonly JoinedProcess[],
    groups: readonly CauseListsGroupData[],
    pages: readonly CauseListPage[],
  ): Placed[] {
    const shown = CauseOrder.shownBy(pages.every((page) => CauseScope.namesProcess(page.filter)))
    return joined.map((process) => {
      const own = groups
        .filter((group) => CauseShares.processId(group) === CauseShares.processId(process))
        .sort((left, right) => CauseOrder.causes(CauseLists.rankOf(left), CauseLists.rankOf(right)))
      return CauseLists.placedOf(process, own, shown(own.length))
    })
  }

  private static placedOf(
    joined: JoinedProcess,
    own: readonly CauseListsGroupData[],
    shown: number,
  ): Placed {
    const { parts, ...process } = joined
    const known = Math.max(own.length, ...parts.map((part) => part.listed + part.data.moreCauses))
    const exact = parts.length === 1 || parts.every((part) => part.data.moreCauses === 0)
    const listed = own.slice(0, shown)
    return {
      process: {
        ...process,
        moreCauses: known - listed.length,
        ...CauseLists.when(!exact, "moreCausesAtLeast"),
      },
      groups: listed,
    }
  }

  private static engineOf({ engine, asOf, read, unread }: CauseListPage): CauseEngineData {
    return { engine, asOf, read, ...(unread === undefined ? {} : { unread }) }
  }

  private static totalsOf(pages: readonly CauseListPage[]): Omit<CauseTotalsData, "processes"> {
    const totals = pages.map((page) => page.totals)
    return {
      incidents: CauseLists.sum(totals.map((total) => total.incidents)),
      ...CauseLists.when(
        totals.some((total) => total.incidentsAtLeast === true),
        "incidentsAtLeast",
      ),
      lastHour: CauseLists.sum(totals.map((total) => total.lastHour)),
      ...CauseLists.when(
        totals.some((total) => total.lastHourAtLeast === true),
        "lastHourAtLeast",
      ),
    }
  }

  private static olderOf({ olderBefore }: CauseReadData): string[] {
    return olderBefore === null ? [] : [olderBefore]
  }

  private static rankOf(group: CauseListsGroupData) {
    const { lastHour, count, key, newest } = group
    return { lastHour, count, key, newestAt: newest.createdAt }
  }

  private static earliest(times: readonly string[]): string | null {
    return [...times].sort((left, right) => Date.parse(left) - Date.parse(right))[0] ?? null
  }

  private static latest(times: readonly string[]): string | null {
    return [...times].sort((left, right) => Date.parse(right) - Date.parse(left))[0] ?? null
  }

  private static wholeSum<Key extends string>(
    counts: readonly (number | undefined)[],
    key: Key,
  ): Partial<Readonly<Record<Key, number>>> {
    const known = counts.filter((count) => count !== undefined)
    return known.length < counts.length
      ? {}
      : ({ [key]: CauseLists.sum(known) } as Record<Key, number>)
  }

  private static when<Key extends string>(
    holds: boolean,
    key: Key,
  ): Partial<Readonly<Record<Key, true>>> {
    return holds ? ({ [key]: true } as Record<Key, true>) : {}
  }

  private static sum(counts: readonly number[]): number {
    return counts.reduce((total, count) => total + count, 0)
  }
}
