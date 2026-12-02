import type { ToolRecording } from "./recording-format.js"

/**
 * A recording made before the tool lists: the artifact template's `fixtures/first-line.json` on
 * origin/main at bf848485, its content as it was, for the tests that hold the lists additive
 * (src/ui/recording.before-tool-lists.test.ts, src/testing/recording-findings.test.ts).
 */
const FIRST_LINE = {
  variant: "connector",
  asOf: "2026-12-01T20:45:36.519Z",
  timeZone: "Europe/Berlin",
  page: "first-line",
  keepText: false,
  calls: [
    {
      tool: "desk_tickets_per_day",
      arguments: {
        queue: "first-line",
        days: 14,
      },
      result: {
        structuredContent: {
          queueName: "First-line support",
          readAt: "2026-11-30T16:00:00.000Z",
          open: 37,
          waitingOnCustomer: null,
          days: [
            {
              date: "2026-11-17",
              opened: 42,
              solved: 39,
            },
            {
              date: "2026-11-18",
              opened: 38,
              solved: 41,
            },
            {
              date: "2026-11-19",
              opened: 45,
              solved: 40,
            },
            {
              date: "2026-11-20",
              opened: 36,
              solved: 38,
            },
            {
              date: "2026-11-21",
              opened: 9,
              solved: 6,
            },
            {
              date: "2026-11-22",
              opened: 4,
              solved: 0,
            },
            {
              date: "2026-11-23",
              opened: 51,
              solved: 44,
            },
            {
              date: "2026-11-24",
              opened: 47,
              solved: 49,
            },
            {
              date: "2026-11-25",
              opened: null,
              solved: null,
            },
            {
              date: "2026-11-26",
              opened: 40,
              solved: 43,
            },
            {
              date: "2026-11-27",
              opened: 33,
              solved: 37,
            },
            {
              date: "2026-11-28",
              opened: 7,
              solved: 5,
            },
            {
              date: "2026-11-29",
              opened: 3,
              solved: 2,
            },
            {
              date: "2026-11-30",
              opened: 49,
              solved: 41,
            },
          ],
        },
      },
    },
  ],
}

export const RECORDING_BEFORE_TOOL_LISTS: ToolRecording = FIRST_LINE
