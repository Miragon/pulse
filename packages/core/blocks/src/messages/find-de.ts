import { countOf, type Message } from "./message.js"
import type { FindWordKey } from "./find-en.js"

/** The German words of the search, one entry for every English key (brand-tone: du). */
export const findDe: Readonly<Record<FindWordKey, Message>> = {
  "find.label": "Gefundene Instanzen",
  "find.column.instance": "Instanz",
  "find.column.businessKey": "Geschäftsschlüssel",
  "find.column.process": "Prozess",
  "find.column.engine": "Engine",
  "find.column.state": "Zustand",
  "find.column.started": "Gestartet",
  "find.version": "{process} v{version}",
  "find.row": "Instanz {name} auf {engine}",
  "find.calledRow": "Aufgerufene Instanz {name} auf {engine}",
  "find.called": "aufgerufen",
  "find.calledTitle":
    "Eine andere Instanz hat sie aufgerufen und ihr diesen Geschäftsschlüssel mitgegeben",
  "find.instanceId": "Instanz-ID",
  "find.none": ({ text }) =>
    `Keine Instanz hat die ID oder den Geschäftsschlüssel „${String(text)}“. Pulse findet die ganze ID oder den genauen Geschäftsschlüssel, nie einen Teil davon.`,
  "find.noneSearched": ({ text }) =>
    `Keine Engine, die sich durchsuchen ließ, hat eine Instanz mit der ID oder dem Geschäftsschlüssel „${String(text)}“. Pulse findet die ganze ID oder den genauen Geschäftsschlüssel, nie einen Teil davon.`,
  "find.cut": ({ engine, most }) =>
    `${String(engine)} hat mehr Instanzen mit diesem Geschäftsschlüssel. Die Liste zeigt die neuesten ${String(most)}.`,
  "find.cutRuntime": ({ engine, most }) =>
    `${String(engine)} hat mehr Instanzen mit diesem Geschäftsschlüssel. Die Liste zeigt ${String(most)}. Laufende Instanzen stehen in der Reihenfolge der Engine.`,
  "find.history.title": "Laufende Instanzen fehlen in der Historie von {engine}",
  "find.history.detail": ({ counted, running }) =>
    `Die Historie der Engine kennt ${String(counted)} von ${countOf(running, "laufenden Instanz", "laufenden Instanzen")}. Die Suche findet nur die Instanzen aus der Historie.`,
  "find.history.running": ({ counted, running }) =>
    `Die Historie der Engine kennt ${String(counted)} von ${countOf(running, "laufenden Instanz", "laufenden Instanzen")}. Eine laufende Instanz findet die Suche trotzdem über ihre ID oder ihren Geschäftsschlüssel, eine beendete ohne die Historie nicht.`,
}
