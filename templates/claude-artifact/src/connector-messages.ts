import { createUseT } from "@miragon/pulse-ui"

/**
 * The `connector` page's words: your page's own, about your server's data, so they follow the
 * voice rules and none of Pulse's product words (`PRODUCT_GLOSSARY` holds the engine variants'
 * words in src/messages.ts alone). English holds every key; German is optional, a key it lacks
 * shows in English (`translateConnector`). The words of the kit's parts (a section's states, a
 * failure, the chart's table) are the kit's own, in both languages. The brand test holds both
 * catalogs to the voice rules.
 */

/** A text with `{name}` placeholders, or a function of the values (plurals, conditions). */
export type ConnectorMessage = string | ((params: Readonly<Record<string, unknown>>) => string)

export const CONNECTOR_EN = {
  "page.refresh": "Refresh",
  "page.connector": "Connector",
  "kpi.title": "Key figures",
  "kpi.now": "Now",
  "kpi.open": "Open tickets",
  "kpi.waiting": "Waiting on the customer",
  "perDay.title": "Opened and solved per day",
  "perDay.scope": "Last 14 days",
  "perDay.opened": "Opened",
  "perDay.solved": "Solved",
  "perDay.chart": "Tickets opened and solved per day, last 14 days",
  "perDay.day": "Day",
  "perDay.empty": "No ticket was opened or solved in the last 14 days.",
} satisfies Readonly<Record<string, ConnectorMessage>>

export type ConnectorMessageKey = keyof typeof CONNECTOR_EN

/** German, where the page has it: a key it lacks shows in English. */
export const CONNECTOR_DE: Readonly<Partial<Record<ConnectorMessageKey, ConnectorMessage>>> = {
  "page.refresh": "Aktualisieren",
  "page.connector": "Connector",
  "kpi.title": "Kennzahlen",
  "kpi.now": "Jetzt",
  "kpi.open": "Offene Tickets",
  "kpi.waiting": "Warten auf Rückmeldung",
  "perDay.title": "Eröffnet und gelöst pro Tag",
  "perDay.scope": "Letzte 14 Tage",
  "perDay.opened": "Eröffnet",
  "perDay.solved": "Gelöst",
  "perDay.chart": "Eröffnete und gelöste Tickets pro Tag, letzte 14 Tage",
  "perDay.day": "Tag",
  "perDay.empty": "In den letzten 14 Tagen wurde kein Ticket eröffnet oder gelöst.",
}

/** A catalog of words, by key; German's may lack some. */
type Catalog = Readonly<Partial<Record<string, ConnectorMessage>>>

/**
 * The translator of `en` and `de`: German for a German locale tag (`de`, `de-AT`) where it has the
 * key, English for the rest, the key itself where neither has it.
 */
export function translatorOf(en: Catalog, de: Catalog) {
  return (locale: string, key: string, params: Record<string, unknown> = {}): string => {
    const german = locale.toLowerCase().startsWith("de")
    const message = (german ? de[key] : undefined) ?? en[key]
    if (message === undefined) return key
    if (typeof message === "function") return message(params)
    return message.replace(/\{(\w+)\}/g, (whole, name: string) =>
      name in params ? String(params[name]) : whole,
    )
  }
}

/** The page's words in a viewer's language, English where German lacks one. */
export const translateConnector = translatorOf(CONNECTOR_EN, CONNECTOR_DE)

/** The page's words in the language of the nearest `LocaleProvider`. */
export const useConnectorT: () => (
  key: ConnectorMessageKey,
  params?: Record<string, unknown>,
) => string = createUseT(translateConnector)
