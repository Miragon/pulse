import type { ReactNode } from "react"
import { EmptyState, Icon, type StateHeadingLevel, useLocale } from "@miragon/pulse-ui"
import { OpenInCockpitLink, WidgetShell } from "@miragon/pulse-widget-shell/widgets"
import { Server } from "lucide-react"
import { useT } from "../../messages/use-t.js"
import type { ListedBoard } from "../../view-models.board.js"
import type { BoardsOnlyEngine } from "./boards-only.js"
import { BoardRow, type ServerBoards } from "./landing.js"

interface GateProps {
  engineId: string
  /** The server's boards as the engine list names them, for their titles; null before it answers. */
  boards: ServerBoards | null
  onOpenBoard: (board: string, title: string) => void
  /** The state's title: the route's h1, or the heading under a bar that holds it. */
  titleAs?: StateHeadingLevel
}

/**
 * A route whose mark does not read the open engine's dialect (`boardsOnly`, from `boardsOnlyAt`:
 * a Camunda 8 cluster's jobs, or its incident's view, which it opens at its instance instead) is
 * the view's ONE state there: the route
 * does not mount, since its reads would be refused. The state reads nothing either: it says
 * the view reads Camunda 7 engines only and names the head's sections that read this engine (the
 * overview and the incidents of a cluster, `served`), then the boards that show it, each a way in,
 * and leads to the engine's own web app where its profile names one. The way back is the head's
 * tabs and the stack's crumbs, which stay (`EngineBars`), so the state offers none of its own. Its
 * title is the route's heading (h1), as a route's view bar's is, or the heading under a bar that
 * holds the h1 (`titleAs`, a page with chrome of its own); its mark is an engine's, as on the
 * landing. A route that reads the engine renders (`children`).
 */
export function BoardsOnlyEngineGate({
  boardsOnly,
  children,
  ...props
}: GateProps & { boardsOnly: BoardsOnlyEngine | null; children: ReactNode }) {
  return boardsOnly ? <BoardsOnlyEngineState engine={boardsOnly} {...props} /> : children
}

/** A board by its id as the engine list names it, else by its id alone. */
function listedBoard(id: string, boards: ServerBoards | null): ListedBoard {
  return boards?.boards.find((board) => board.id === id) ?? { id, title: id, engines: [] }
}

function BoardsOnlyEngineState({
  engine,
  engineId,
  boards,
  onOpenBoard,
  titleAs = "h1",
}: GateProps & { engine: BoardsOnlyEngine }) {
  const t = useT()
  const locale = useLocale()
  const listed = engine.boards.map((id) => listedBoard(id, boards))
  // The head's sections that read the engine, by the head's words, as one list in the locale.
  const sections = new Intl.ListFormat(locale, { type: "disjunction" }).format(
    engine.served.map((section) => t(`cockpit.section.${section}`)),
  )
  return (
    <WidgetShell>
      <div
        data-slot="boards-only-engine"
        className="gap-section mx-auto flex w-full max-w-3xl flex-col"
      >
        <EmptyState
          icon={<Icon icon={Server} />}
          titleAs={titleAs}
          title={t("cockpit.boardsOnly.title", { engine: engineId, product: engine.product })}
          description={t(
            listed.length > 0 ? "cockpit.boardsOnly.onBoards" : "cockpit.boardsOnly.noBoard",
            { sections },
          )}
        />
        {listed.length > 0 && (
          <ul
            aria-label={t("cockpit.boardsOnly.boards", { engine: engineId })}
            className="border-border bg-card divide-border divide-y overflow-hidden rounded-md border"
          >
            {listed.map((board) => (
              <li key={board.id}>
                <BoardRow board={board} onOpen={() => onOpenBoard(board.id, board.title)} />
              </li>
            ))}
          </ul>
        )}
        <WebAppLink engine={engine} />
      </div>
    </WidgetShell>
  )
}

/** The engine's own web app, where its profile names one. */
function WebAppLink({ engine }: { engine: BoardsOnlyEngine }) {
  const t = useT()
  const { webApp, webAppUrl } = engine
  if (webAppUrl === undefined) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
      <p className="text-dense text-muted-foreground">
        {t("cockpit.boardsOnly.webApp", { webApp })}
      </p>
      <OpenInCockpitLink url={webAppUrl} vendor={webApp} />
    </div>
  )
}
