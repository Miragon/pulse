/// <reference types="vite/client" />
import { mountView } from "@miragon/pulse-widget-shell/widgets"
import { KIT_VIEW_TOOL } from "../engines.js"
import { TicketsView } from "./tickets-view.js"
import "./kit-view.css"

// One view, one document: no prelude names it, so the entry names its tool itself.
mountView({ name: KIT_VIEW_TOOL, view: TicketsView })
