# Charts

Six charts in the Pulse look come with `@miragon/pulse-ui`, React and SVG with no chart library:

| Chart          | What it shows                                                                 |
| -------------- | ----------------------------------------------------------------------------- |
| `BarChart`     | Bars over days or categories, grouped or stacked, on an axis that holds zero  |
| `LineChart`    | Series over time, with a crosshair                                            |
| `Sparkline`    | A KPI tile's trend                                                            |
| `MeterRows`    | Labelled rows with a bar and the figure right aligned, for funnels and shares |
| `HeatGrid`     | Rows by columns of cells, each in one of five bands                           |
| `HeatCalendar` | A year in weeks on the heat grid's cells, a cell per day                      |

Each stays inside its container's width, so it fits a 360 px view; a `Sparkline` is 112 px wide
unless its `className` says `w-full`. The axis, the tooltip, the table and a screen reader's words
write the same figure through the kit's formatters in the page's locale; you format the point labels
(`formatDate`, `formatTime`). The labels are laid out for Geist and for the system font a Claude
artifact sets them in. The props of each chart are in pulse-ui's README, "Charts".

## Data from any MCP server

A tool's answer reaches a `BarChart` or a `LineChart` through
`chartPointsOf(rows, { key, label, description, values })`: one point per row in the rows' order,
each value through `chartValueOf`. A `Sparkline` point and a `MeterRows` row hold one value each,
`{ key, label, value: chartValueOf(row.orders) }`. Never map a value with `Number`:
`Number(null)` is 0, and a 0 on a chart reads as fact.

```tsx
import {
  BarChart,
  chartPointsOf,
  chartSkeletonHeight,
  formatDate,
  Panel,
  SectionState,
  Skeleton,
} from "@miragon/pulse-ui"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { z } from "zod"

// The answer as the page reads it: each day's start as an instant, and a count the server may
// not know stays `unknown` here.
const OrdersPerDay = z.object({
  days: z.array(z.object({ start: z.string(), orders: z.unknown(), returns: z.unknown() })),
})

const series = [
  { key: "orders", label: "Orders" },
  { key: "returns", label: "Returns" },
]

export function Orders() {
  const section = useSectionRead(["orders", 14], (reader) =>
    reader.call(
      "crm_orders_per_day",
      { days: 14, timeZone: reader.timeZone },
      { connector: "Acme CRM", schema: OrdersPerDay },
    ),
  )
  return (
    <Panel title="Orders" hint="Last 14 days">
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={
          <Skeleton className="w-full" style={{ height: chartSkeletonHeight({ series }) }} />
        }
      >
        {(answer) => (
          <BarChart
            label="Orders and returns per day"
            categoryLabel="Day"
            series={series}
            points={chartPointsOf(answer.days, {
              key: (day) => day.start,
              label: (day) => formatDate(day.start),
              values: (day) => ({ orders: day.orders, returns: day.returns }),
            })}
          />
        )}
      </SectionState>
    </Panel>
  )
}
```

`formatDate` writes an instant's day in the page's time zone, the one `reader.timeZone` names, so
the example asks the server to count its days in that zone and answer each day's start as an
instant. A date alone, `"2026-11-30"`, is midnight UTC to `formatDate` and shows as November 29
west of UTC. Where a server answers dates alone, label each `formatDate(day.date + "T12:00")`:
noon where the page runs, the same day in every zone less than 12 hours away.

The rows are never summed, averaged or sorted on the way: the chart shows what the server says.
Never add up or rate numbers of different servers, which count different things. While the first
read runs, `chartSkeletonHeight({ series, height })` holds the room the chart takes once drawn.

## Exact, a lower bound or unknown

A chart's value is a `Count`. `chartValueOf` passes a finite number as it is and a lower bound
`{ atLeast }` of one, and reads anything else as unknown, `null`: a missing field, `null`, the
text `"12"`, `NaN`.

| Value               | On the plot                     | In the tooltip | Said and in the table                       |
| ------------------- | ------------------------------- | -------------- | ------------------------------------------- |
| `1234`              | Its bar or point                | `1,234`        | "1,234"                                     |
| `{ atLeast: 2000 }` | Drawn to its bound, an arrow up | `≥ 2,000`      | "at least 2,000"                            |
| `null`              | Nothing, never a 0              | `—`            | "count unknown", "no value" for other units |

A lower bound comes only from a server that says its count stopped at a cap; a page never makes
one up. Its arrow points up from its bar (from under the end of a bar below zero too narrow or
short to hold it), its stack's whole, its line's point or the middle of a heat cell with room for
it: this or more. A bar narrower than 11 px, the arrow with its ground and half a pixel, draws
none, as a month of days on a phone, so no arrow overhangs its bar into a neighbour; its tooltip
and table still say "at least". It fills in the foreground on a ground of the surface, cut out in
the surface where it lies on a filled bar or a strong band's cell with a pixel of it all around,
never a series' colour, red or green, and needs no legend entry, since the tooltip writes the same
`≥`. `MeterRows` draws none: its figure says `≥`.

## Units

`unit` on a `BarChart`, `LineChart` or `Sparkline` says what the values are:

| `unit`                                                                      | Values                                     |
| --------------------------------------------------------------------------- | ------------------------------------------ |
| `"count"`, the default                                                      | Counts, `1,234` or `≥ 2,000`               |
| `"duration"`                                                                | Milliseconds, written `3m 7s`              |
| `"percent"`                                                                 | Percent units: 3.7 is 3.7 %                |
| `{ number: { style, currency, unit, unitDisplay, maximumFractionDigits } }` | A number of your own (`ChartNumberFormat`) |

A number of your own is `"decimal"` by default, `"currency"` with an ISO 4217 code (`€1,250.50`,
German `1.250,50 €`), or `"unit"` with a unit `Intl` knows (`"kilobyte"`). Intl's `percent`
style, which reads 0.037 as 3.7 %, throws, and so does any other unit. `MeterRows` takes counts,
durations or a number of your own, never `"percent"`: its shares are percentages already.

A value below zero draws below a zero line in its series' own colour, and the axis holds zero
among its ticks. `MeterRows` shows parts of a whole, so a row below zero shows its figure and no
bar.

## Targets and limits

`references` on a `BarChart` or a `LineChart` marks targets or limits, each `{ value, label }` in
the chart's unit: `references={[{ value: 500, label: "Target" }]}`. Each is a neutral dashed line
across the plot (one on the zero line names that solid line), never a ramp step or a status colour,
named on the plot (`Target: 500`) and in a row of the table, never in the legend. The axis spans
every reference. The words stand by their own line, never across another or the zero line, and leave
at least two dashes of it showing; a narrow plot cuts the label short, the value always whole. Where
not every reference's words find a place (a crowd on a narrow plot, lines closer than the words are
tall), the chart leaves out as few as it can, the lower first, line and words, and the table still
names each, whatever order you list them in.

A reference is a finite number: a chart throws on a lower bound or an unknown value, which fails
its section alone, so leave an unknown target out. `Sparkline` and `MeterRows` take none.

## Stacked bars

A `BarChart` with `stack` set to `{ label: "Ended" }` stacks its series on the ramp: you declare
them disjoint parts of one whole and name it, completed and cancelled instances that make up the
ended ones. Each point draws one bar as tall as its whole, the second series on the first with
2 px of the surface between them; a whole too short to show both apart draws in its larger part's
colour. An incident series is never a part, since an instance with an incident is also running: it
draws as a bar of its own beside the stack, and so does an alarm series. The tooltip and the table
name each part and the whole,
which is exact only while every part is: "at least" while a part is a lower bound, unknown while a
part is unknown, and then the stack draws nothing. A stack takes counts of zero or more: another
unit or a part below zero throws, which fails its section alone. The gap needs room: under 6 px a
point neighbouring bars touch, and under forced colours a neighbour's edge can grey the gap; below a
pixel a bar, a year of days on a phone, the bars cover each other and the gap, so chart fewer points
there or use a `HeatGrid` or a `HeatCalendar`. Under forced colours a stack 2 px wide or narrower
loses its second part's hollow, so only the gap and the order tell its parts apart.

## Small multiples

A `ChartGroup` lays out bar and line charts as small multiples: `label` names it, `columns` sets
two or three side by side from 600 or 900 px of its width, and `height` is every plot's. Its charts
of one unit share one value axis over every value they draw, a lower bound at its bound, an unknown
value not at all, so equal values stand equally tall, every plot keeping the room any of them keeps
under it for a lower bound's arrows; numbers of your own share one where their formats write alike.
Their points lie on one axis joined by key, so a day stands at one place in each chart: a day one
chart lacks draws as unknown there. A chart whose points join no order with the earlier charts'
(another order, no day in common, days of its own where another has its own between the same two)
draws them as it would alone, and the group lines up only the charts that join: no read fails a
chart there. A key twice throws. Every plot starts after the widest axis labels and, with `columns`
2 or 3, below the tallest legend. Counts and a duration take two charts, each with its own axis,
never a second axis on one chart; more than two series split the same way. Each chart keeps its
legend, tooltip, table, references, stack and section; one still on its first read, or failed before
it read, moves no axis. Nothing is added up across charts. A group of one chart draws as the chart
alone, across the row, also when a read reorders its points; another `height` or a key twice throws
there too. Name each chart with a `SectionHeading`, which stays while its section reads:

```tsx
<ChartGroup label="Orders per day by region" columns={2}>
  {regions.map((region) => (
    <div key={region.id}>
      <SectionHeading as="h3" title={region.name} />
      {/* The region's read, SectionState and BarChart, as Orders above */}
      <RegionOrders region={region} />
    </div>
  ))}
</ChartGroup>
```

`domain` on a `BarChart` or a `LineChart` takes its axis to `{ max, min }` at least, in its unit:
`{ max: 100 }` for shares in percent. `min` is 0 or less, so a bar always grows from the zero line,
and a value past the domain widens the axis.

## Heat grids

A `HeatGrid` takes `columns`, each a `HeatGridColumn` `{ key, label, description }`, and `rows`,
`ChartPoint`s with one value per column key, which `chartPointsOf` builds. Each cell takes one of at
most five bands from zero to the highest value, the highest on the strongest step of the ramp,
`--chart-1` to `--chart-5`. A legend names each band's bounds: whole counts to the last count
before the next (`0–4`, `5–9`, `10–12`), other units to where the next starts (`20%–< 40%`), a
percentage in the digits its step needs (`0.05%`), in the tooltip and the table too. A duration
takes the band its figure names, since the kit writes it whole (1,700 ms reads `1s`), between
bounds it writes as they are (`0–< 1s`, `1s–2s`). The exact value stands in the table and in the
tooltip of the cell you hover or reach with the arrow keys, Home and End on the grid, one tab stop
(with Ctrl or Cmd, its first and last cell). An unknown value is hatched, never the lightest band;
a lower bound takes its bound's band, and the top band then names no end (`≥ 10`). Cells too
narrow for an edge, a year of days on a phone, draw edge to edge in a frame per row. While the
first read runs, `heatGridSkeletonHeight({ rows })` holds the grid's room.

`kind: "incident"` on a grid of counts takes the red bands, `--chart-danger-1` to
`--chart-danger-5`, mixed from `--danger` toward `--card`, so your brand's `--danger` carries over:
a tinted surface for open incidents and, with `kind: "alarm"`, for counts of your page's alarm,
named by the grid's `label`, both by owner decision. Under forced colours a mark filling each cell
from its foot says its band.

## Calendars

A `HeatCalendar` draws a year in weeks on the heat grid's cells: a column per week, a row per
weekday from the week's first day in the page's locale (Sunday in English, Monday in German), up
to 53 weeks, the months over them. Its `days` are `HeatCalendarDay`s, `{ date, value }`, each date
a day as the server counted it, `"2026-03-14"`; `from` and `to` set the range, by default the
first and the last day given. The kit never puts an instant into a day: ask the server for each
day's date, counted in `reader.timeZone`. Where it answers each day's start as an instant, take its
date in that zone, never `start.slice(0, 10)`, its date in UTC:

```ts
const dateIn = (start: string, timeZone: string) => {
  const digits = { year: "numeric", month: "2-digit", day: "2-digit" } as const
  const day = new Intl.DateTimeFormat("en", { timeZone, ...digits })
  const part = Object.fromEntries(day.formatToParts(new Date(start)).map((p) => [p.type, p.value]))
  return `${part.year}-${part.month}-${part.day}` // "2026-03-14"
}
```

Each day takes its band, legend, hatch and open top band as on a heat grid, red for
`kind: "incident"` or `"alarm"`; a day outside the range draws no cell. A screen reader reads a row
per day, its
date in full and its value, as the tooltip shows them; a row per week would leave each date to be
pieced together. The arrow keys move a day up and down and a week across, Home and End to the
row's ends, with Ctrl or Cmd to the year's. Where a week would get less than 12 px, a year on a
phone, the weeks scroll sideways in their own region, the weekdays beside it, the latest week
first. A range past 366 days throws; any 366 days from a week's last day take 54 weeks.
`heatGridSkeletonHeight({ rows: 7 })` holds its room.

## Colours

- **The ramp.** A chart's first series takes `--chart-1`, its second `--chart-2`: one blue, both
  3:1 on every surface a chart sits on, told apart by lightness (the second line dashed too), in
  light, dark and high contrast and under protan, deutan and tritan vision.
- **Two series at most.** A third series on the ramp throws: split the chart into a `ChartGroup`,
  or show the shares as `MeterRows`.
- **Red for incidents and your alarm.** `kind: "incident"` paints a series red, outside the
  ramp's two: open incidents. `kind: "alarm"` paints your page's own alarm red, named by its
  label, late shipments say, on a bar or line chart or a `MeterRows` row. A chart draws one
  alarm, never beside incidents, and throws otherwise. An alarm on a chart is always red: an amber
  series would hold no 3:1 on a light card. Nothing on a chart is green.
- **The lighter steps.** `--chart-3` to `--chart-5` fall below 3:1 on a card: a fill that carries
  no figure alone, never a series.
- **Forced colours.** The first series draws in the system's text colour, the second hollow
  (dashed as a line), incidents and the alarm in its highlight colour, a lower bound's arrow in
  its grey text colour, or cut out of a filled mark in its canvas.

## The table behind a chart

A screen reader reads a `BarChart`, a `LineChart` and a `Sparkline` as a visually hidden table, a
row per point and a column per series, each value in words. `label` names the plot and captions
its table, and `categoryLabel` heads the table's first column ("Day"). On a bar or line chart,
hovering a point, or the arrow keys, Home and End on the focused plot (one tab stop), shows its
figures in a tooltip, and a legend names two series or more. A `Sparkline` shows a point's figure
on hover; inside a button or a link, a KPI tile that opens more, it leaves its table out, since
its points would join the control's name. `MeterRows` shows its figures as text and needs neither
table nor tooltip.

## Gates for your page

The kit's checks run in your page's tests:

- `rampSeriesFindings(series)` lists a series the colours do not allow: a third on the ramp, an
  alarm beside another red series, or another kind that data carried in. Expect none for every
  series list your page builds from data.
- `chartValueOf` reads an answer as the chart does: hold your read on a recorded answer to an
  unknown day that stays `null`, never 0.
- `contrastFindings` with `ROLE_CONTRAST_PAIRS` of `@miragon/pulse-ui/testing` measures a brand
  that sets `--chart-1` or `--chart-2`: both series and the incidents' red at 3:1 on the card, the
  ground, a meter's track and the tooltip, in light and dark.
- `scanColors` over your sources finds a raw colour or a palette class: a chart colours through
  the roles alone.
