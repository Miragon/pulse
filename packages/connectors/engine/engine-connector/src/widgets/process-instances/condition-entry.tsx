import type { VariableConditionData } from "../../view-models.js"
import { Button, cn, Icon, Input, NativeSelect } from "@miragon/pulse-ui"
import { QueryFallback, useToolQuery } from "@miragon/pulse-widget-shell/widgets"
import { Check, X } from "lucide-react"
import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { flushSync } from "react-dom"
import { ENGINE_SCREEN_VARIABLE_NAMES_DATA } from "../../tool-names.js"
import { useT } from "../../messages/use-t.js"
import { isEnterToSend } from "../lib/enter-sends.js"

/**
 * The instance list's entry of a condition (#980): a key before the search, the business key by
 * default, whose list (a native `datalist`, the browser's own popup and keyboard) offers the
 * business key, then the ten variable names its version's newest instances hold most, and every
 * name that holds what was typed. A variable's name turns the search into an operator (`=`, `≠`,
 * matches: the ones every dialect takes, so the entry leads into no refusal) and a value, which
 * Enter or the check adds as a chip. The names are read once the list is first opened or typed
 * into, never before: Tab passes the key by.
 */

/**
 * The key the search stands for: the business key. Where the version's names hold a variable of
 * that name, the name is the variable's, and the empty key alone the business key.
 */
const BUSINESS_KEY = "businessKey"

/** How many names the list offers before anything is typed: those the instances hold most. */
const SHOWN = 10

/** The operators the entry offers, as the feed takes them. */
const OPERATORS = ["equals", "notEquals", "like"] as const

type Operator = (typeof OPERATORS)[number]

/** An operator as a chip and the entry show it; matching in the reader's language. */
const SYMBOLS: Readonly<Record<string, string>> = {
  equals: "=",
  notEquals: "≠",
  greaterThan: ">",
  lessThan: "<",
}

/** An operator in words: its symbol, matching in the reader's language. */
export function operatorWord(t: ReturnType<typeof useT>, operator: string): string {
  return SYMBOLS[operator] ?? t("processInstances.operatorLike")
}

/** The names the key's list offers for `typed`: the first ten, or every name that holds it. */
function offeredNames(names: readonly string[], typed: string): readonly string[] {
  const wanted = typed.toLowerCase()
  return wanted === ""
    ? names.slice(0, SHOWN)
    : names.filter((name) => name.toLowerCase().includes(wanted))
}

/**
 * A typed value as the feed takes it: text in quotes as text without them, anything else as typed,
 * its type read from it by the server; nothing for an empty entry.
 */
function conditionValue(typed: string): Pick<VariableConditionData, "value" | "as"> | undefined {
  const text = typed.trim()
  const quoted = /^"(.*)"$/s.exec(text)
  if (quoted) return { value: quoted[1] ?? "", as: "text" }
  return text === "" ? undefined : { value: text }
}

interface VariableNamesFeed {
  readonly names: readonly string[]
}

/**
 * The variable names of the version the list names (`namesDefinitionId`), read once `ask` is first
 * called; none where the list names no version.
 */
export function useVariableNames(engine: string, definitionId: string | null) {
  const [asked, setAsked] = useState(false)
  const noteId = useId()
  const query = useToolQuery<VariableNamesFeed>(
    ["engine:variable-names", engine],
    ENGINE_SCREEN_VARIABLE_NAMES_DATA,
    { engine, definitionId: definitionId ?? "" },
    { enabled: asked && definitionId !== null },
  )
  return { query, asked, definitionId, noteId, ask: () => setAsked(true) }
}

export type VariableNames = ReturnType<typeof useVariableNames>

interface ConditionEntryProps {
  readonly names: VariableNames
  /** How many conditions the list takes, and how many it holds. */
  readonly most: number
  readonly held: number
  /** The business key's field: the search, or the business key's chip in its place. */
  readonly search: ReactNode
  readonly onAdd: (condition: VariableConditionData) => void
}

type NamesNoteProps = Pick<ConditionEntryProps, "names" | "most" | "held">

/** Why the list offers no variable, or what it is still doing; nothing while it offers names. */
function useNamesNote({ names, most, held }: NamesNoteProps) {
  const t = useT()
  if (held >= most) return t("processInstances.conditionsMost", { count: most })
  if (names.definitionId === null) return t("processInstances.namesNoProcess")
  if (names.query.isLoading) return t("common.loading")
  return names.query.data?.names.length === 0 ? t("processInstances.namesNone") : undefined
}

/** A note under the list's bar: what the list does otherwise than it did, or does not offer. */
export function BarNote({ id, children }: { readonly id?: string; readonly children: ReactNode }) {
  return (
    <p id={id} role="status" className="px-gutter text-small text-muted-foreground py-1">
      {children}
    </p>
  )
}

/**
 * Under the list's bar, once the key's list was opened: why it offers no variable or what it is
 * still doing (the key's description), and the names' failure in the kit's words with Try again
 * where a retry can change it, the search beside the key still searching. Under the bar, so the
 * bar's controls keep their row.
 */
export function NamesNotes({ names, most, held }: NamesNoteProps) {
  const t = useT()
  const note = useNamesNote({ names, most, held })
  return (
    <>
      {names.asked && note !== undefined && <BarNote id={names.noteId}>{note}</BarNote>}
      {names.query.isError && (
        <div className="px-gutter py-2">
          <QueryFallback
            isError
            error={names.query.error}
            errorTitle={t("processInstances.namesError")}
            onRetry={() => void names.query.refetch()}
            skeleton={null}
          />
        </div>
      )}
    </>
  )
}

/** The entry's state: the key as typed, the operator, the value and whether it was refused. */
function useEntry(onAdd: ConditionEntryProps["onAdd"], focusKey: () => void) {
  const [key, setKey] = useState("")
  const [operator, setOperator] = useState<Operator>("equals")
  const [value, setValue] = useState("")
  const [invalid, setInvalid] = useState(false)
  const name = key.trim()
  const reset = () => {
    setKey("")
    setOperator("equals")
    setValue("")
    setInvalid(false)
  }
  return {
    key,
    setKey,
    name,
    operator,
    setOperator,
    value,
    invalid,
    setValue: (next: string) => {
      setValue(next)
      setInvalid(false)
    },
    /** Back to the business key, the focus in the key, whose list offers every name again. */
    clear: () => {
      reset()
      focusKey()
    },
    /** Esc: back to the business key, the focus in the key. */
    cancel: (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      reset()
      focusKey()
    },
    add: () => {
      const typed = conditionValue(value)
      if (!typed) return setInvalid(true)
      onAdd({ name, operator, ...typed })
      reset()
    },
  }
}

type Entry = ReturnType<typeof useEntry>

interface KeyFieldProps {
  readonly entry: Entry
  readonly names: VariableNames
  readonly note: string | undefined
  /** Whether the list takes a variable's condition. */
  readonly open: boolean
  /** Whether `BUSINESS_KEY` names a variable of the version. */
  readonly taken: boolean
  readonly keyInput: RefObject<HTMLInputElement | null>
  readonly valueInput: RefObject<HTMLInputElement | null>
}

/**
 * The key and its list, described by the note on what the list does not offer. A name picked from the
 * list, not typed, hands the focus to its value; the business key empties the key, whose
 * placeholder names it. The key's text is selected as it takes the focus or a click, so typing
 * replaces it; while it holds text, a clear button in place of the list's arrow empties it, back
 * to the business key, since the list offers only the names that hold what the key holds.
 */
function KeyField({ entry, names, note, open, taken, keyInput, valueInput }: KeyFieldProps) {
  const t = useT()
  const listId = useId()
  const shown = names.asked && note !== undefined
  const offered = open ? offeredNames(names.query.data?.names ?? [], entry.name) : []
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    names.ask()
    const next = event.target.value
    const { inputType } = event.nativeEvent as InputEvent
    const picked = inputType === undefined || inputType === "insertReplacementText"
    const variable = next.trim() !== "" && (taken || next !== BUSINESS_KEY)
    flushSync(() => entry.setKey(picked && !variable ? "" : next))
    if (picked) valueInput.current?.focus()
  }
  const cleared = entry.key !== ""
  return (
    <span className="relative shrink-0">
      <Input
        ref={keyInput}
        list={listId}
        autoComplete="off"
        className={cn("w-40", cleared && CLEARED_KEY)}
        aria-label={t("processInstances.conditionKey")}
        aria-describedby={shown ? names.noteId : undefined}
        placeholder={t("common.businessKey")}
        value={entry.key}
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => {
          names.ask()
          event.currentTarget.select()
        }}
        onKeyDown={(event) => {
          // The arrows open the list, as a click does.
          if (/^Arrow(Down|Up)$/.test(event.key)) names.ask()
          if (entry.key !== "") entry.cancel(event)
          if (isEnterToSend(event)) valueInput.current?.focus()
        }}
        onChange={pick}
      />
      <datalist id={listId}>
        {(taken ? offered : [BUSINESS_KEY, ...offered]).map((offer) => (
          <option key={offer} value={offer} />
        ))}
      </datalist>
      {cleared && <ClearKey onClear={entry.clear} />}
    </span>
  )
}

/**
 * A key that holds text: its list's arrow gives way to the clear button, its text room to both.
 * Important, since Chrome's own sheet shows the arrow on a focused or hovered field.
 */
const CLEARED_KEY = "pe-10 [&::-webkit-calendar-picker-indicator]:hidden!"

/** The clear button in the key, where its list's arrow stood, on the key's right edge. */
function ClearKey({ onClear }: { readonly onClear: () => void }) {
  const t = useT()
  return (
    <span className="pointer-events-none absolute inset-0 flex items-center justify-end pr-0.5">
      <Button
        type="button"
        variant="outline"
        size="icon-xs"
        className="pointer-events-auto"
        aria-label={t("processInstances.clearKey")}
        onClick={onClear}
      >
        <Icon icon={X} />
      </Button>
    </span>
  )
}

/** A variable's operator, its value and the check, then why the value was refused. */
function VariableFields({
  entry,
  valueInput,
}: {
  readonly entry: Entry
  readonly valueInput: RefObject<HTMLInputElement | null>
}) {
  const t = useT()
  const errorId = useId()
  return (
    <>
      <NativeSelect
        aria-label={t("processInstances.operator")}
        value={entry.operator}
        onChange={(event) => entry.setOperator(event.target.value as Operator)}
        onKeyDown={entry.cancel}
      >
        {OPERATORS.map((code) => (
          <option key={code} value={code}>
            {operatorWord(t, code)}
          </option>
        ))}
      </NativeSelect>
      <Input
        ref={valueInput}
        className="w-40 shrink-0"
        aria-label={t("instanceSections.valueOf", { name: entry.name })}
        placeholder={t("processInstances.valuePlaceholder")}
        value={entry.value}
        aria-invalid={entry.invalid}
        aria-describedby={entry.invalid ? errorId : undefined}
        onChange={(event) => entry.setValue(event.target.value)}
        onKeyDown={(event) => {
          entry.cancel(event)
          if (!isEnterToSend(event)) return
          // The focus moves to the new chip's button, which the browser would press with this
          // Enter's keypress, removing the condition it just added.
          event.preventDefault()
          entry.add()
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("processInstances.addCondition")}
        onClick={entry.add}
      >
        <Icon icon={Check} />
      </Button>
      {entry.invalid && (
        <span id={errorId} role="alert" className="text-small text-danger-ink">
          {t("processInstances.valueMissing")}
        </span>
      )}
    </>
  )
}

/**
 * The key, then its field: the search under the business key, an operator, a value and the check
 * under a variable. Esc leaves a variable for the business key; an empty value is refused at its
 * field, never sent.
 */
export function ConditionEntry({ names, most, held, search, onAdd }: ConditionEntryProps) {
  const keyInput = useRef<HTMLInputElement>(null)
  const valueInput = useRef<HTMLInputElement>(null)
  const entry = useEntry(onAdd, () => keyInput.current?.focus())
  const note = useNamesNote({ names, most, held })
  const open = held < most && names.definitionId !== null
  const taken = open && names.query.data?.names.includes(BUSINESS_KEY) === true
  const variable = open && entry.name !== "" && (taken || entry.name !== BUSINESS_KEY)
  return (
    <>
      <KeyField {...{ entry, names, note, open, taken, keyInput, valueInput }} />
      {variable ? <VariableFields entry={entry} valueInput={valueInput} /> : search}
    </>
  )
}
