import type { ComponentProps, ComponentType } from "react"
import { describe, expect, it } from "vitest"
import { AlarmLabel } from "./AlarmLabel.js"
import { CountBadge, type CountBadgeAlarmProps, type CountBadgeProps } from "./CountBadge.js"
import { CountFigure, type CountFigureProps } from "./CountFigure.js"
import type { PageAlarm } from "./page-alarm.js"

/**
 * The types of a page's own alarm (owner decision K3 of #768), which `tsc --noEmit` holds over
 * `src/` (`pnpm typecheck`): each case is a function the test never calls, so it renders nothing
 * and compiles or fails as a page's code would. An alarm and a situation at once fail to compile;
 * a page written for 0.35, which forwards `CountBadgeProps` or `CountFigureProps` or holds the
 * component in a slot of their type, still compiles; an alarm a page passes only when it alarms,
 * or reads as `null` from JSON, compiles as the components draw it, as none. The one form of 0.35
 * that breaks: props derived with `Omit<ComponentProps<typeof CountBadge>, …>`, since the badge's
 * parameter is a union now; such props take `CountBadgeProps` or `CountBadgeAlarmProps` instead
 * (the commit's BREAKING CHANGE footer).
 */

const LATE: PageAlarm = { tone: "warning", label: "Past the delivery date" }
declare const late: number
declare const fromJson: { alarm: PageAlarm | null }

describe("the types of a page's alarm", () => {
  it("refuse a situation and an alarm at once, another tone and a filled alarm badge", () => {
    const shapes = [
      () => (
        // @ts-expect-error: a situation or an alarm, never both
        <CountFigure situation="openIncident" label="x" alarm={LATE}>
          1
        </CountFigure>
      ),
      () => (
        // @ts-expect-error: the alarm says why it alarms itself, beside no label of a situation
        <CountFigure alarm={LATE} label="x">
          1
        </CountFigure>
      ),
      () => (
        // @ts-expect-error: an alarm that may be one beside a situation is both at once
        <CountFigure situation="openIncident" label="x" alarm={fromJson.alarm}>
          1
        </CountFigure>
      ),
      // @ts-expect-error: a situation or an alarm, never both
      () => <CountBadge label="1" situation="openIncident" alarm={LATE} />,
      // @ts-expect-error: a filled badge stays the diagram's situations'
      () => <CountBadge label="1" alarm={LATE} diagram />,
      // @ts-expect-error: never green
      () => <AlarmLabel alarm={{ tone: "success", label: "On time" }} />,
      // @ts-expect-error: an alarm has its words
      () => <AlarmLabel alarm={{ tone: "danger" }} />,
      // @ts-expect-error: a state label of an alarm needs the alarm
      () => <AlarmLabel alarm={fromJson.alarm} />,
    ]
    expect(shapes).toHaveLength(8)
  })

  it("take an alarm a page passes only when it alarms, or reads as null", () => {
    const shapes = [
      () => <CountFigure alarm={late > 0 ? LATE : undefined}>{late}</CountFigure>,
      () => <CountBadge count={late} label="Shipments" alarm={late > 0 ? LATE : undefined} />,
      () => <CountFigure alarm={fromJson.alarm}>{late}</CountFigure>,
      () => <CountBadge count={late} label="Shipments" alarm={fromJson.alarm} />,
      () => (
        <CountFigure situation="openIncident" label="Has open incidents" alarm={null}>
          3
        </CountFigure>
      ),
      () => <CountBadge label="3 incidents" situation="openIncident" diagram alarm={null} />,
    ]
    expect(shapes).toHaveLength(6)
  })

  it("keep a page written for 0.35 compiling: props forwarded whole, a component in a slot", () => {
    interface ShipmentBadgeProps extends CountBadgeProps {
      emphasis?: boolean
    }
    const ShipmentBadge = ({ emphasis, ...badge }: ShipmentBadgeProps) => (
      <CountBadge {...badge} className={emphasis ? "font-bold" : undefined} />
    )
    const Badge: ComponentType<CountBadgeProps> = CountBadge
    const Figure: ComponentType<CountFigureProps> = CountFigure
    const forwardFigure = (figure: CountFigureProps) => <CountFigure {...figure} />
    const forwardBadge = (badge: CountBadgeProps) => CountBadge(badge)
    // A badge of the page's alarm forwards whole too, under its own props.
    const AlarmBadge: ComponentType<CountBadgeAlarmProps> = CountBadge
    expect([ShipmentBadge, Badge, Figure, forwardFigure, forwardBadge, AlarmBadge]).toHaveLength(6)
  })

  it("break props derived by Omit from the badge's union, and take its props types instead", () => {
    type DerivedProps = Omit<ComponentProps<typeof CountBadge>, "onClick">
    // @ts-expect-error: Omit over the union keeps situation and alarm in one type, fitting neither
    const derived = (badge: DerivedProps) => <CountBadge {...badge} />
    const quiet = (badge: Omit<CountBadgeProps, "onClick">) => <CountBadge {...badge} />
    const quietAlarm = (badge: Omit<CountBadgeAlarmProps, "onClick">) => <CountBadge {...badge} />
    expect([derived, quiet, quietAlarm]).toHaveLength(3)
  })
})
