import { createUseT } from "@miragon/pulse-ui"
import { causesDe } from "./causes-de.js"
import { causesEn, type CausesWordKey } from "./causes-en.js"
import { translatorOf } from "./message.js"

/** The words of the open root incidents by process and cause, by locale tag. */
export const causesTranslate = translatorOf<CausesWordKey>({ en: causesEn, de: causesDe })

/** The words of the open root incidents by process and cause, as a hook returns them. */
export type CausesWords = (key: CausesWordKey, params?: Readonly<Record<string, unknown>>) => string

/**
 * A hook over pulse-ui's locale: the open root incidents by process and cause word themselves in
 * English or German.
 */
export const useCausesWords: () => CausesWords = createUseT(causesTranslate)
