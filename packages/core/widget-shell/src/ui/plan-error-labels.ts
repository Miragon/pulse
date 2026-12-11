import type { ErrorKindLabels } from "./error-labels.js"
import type { Locale } from "./host-context.js"

/**
 * The words of a write's plan that ran nothing (W7 (c) of #842), each saying so first: the person
 * said no where their chat app asked them to run it, their chat app handed the ask back
 * unanswered, the server refused the plan's token (expired, or no longer valid for this call or
 * this server, as Details says), or the view wrote through a hook that runs no plan
 * (`useToolMutation`; Details names the one that does). The person's no shows only where a widget
 * words a write's error itself: a write's failure toast says nothing for it (`useActionFeedback`).
 * Part of `ERROR_LABELS`, so `kit-words.test.ts` checks them with the rest.
 */
export interface PlanErrorLabels {
  planDeclined: ErrorKindLabels
  planUnanswered: ErrorKindLabels
  planRefused: ErrorKindLabels
  planUnconfirmed: ErrorKindLabels
}

export const PLAN_ERROR_LABELS: Readonly<Record<Locale, PlanErrorLabels>> = {
  en: {
    planDeclined: {
      title: () => "Nothing was sent because you said no",
      hint: () => "Start the change again if you want it after all.",
    },
    planUnanswered: {
      title: () => "Nothing was sent because your chat app didn't ask you",
      hint: () => "Try again. If it happens again, make the change another way.",
    },
    planRefused: {
      title: () => "Nothing was sent because the plan is no longer valid",
      hint: () =>
        "Start the change again for a new plan. If it fails again, ask whoever runs this server.",
    },
    planUnconfirmed: {
      title: () => "Nothing was sent because this view can't confirm the change",
      hint: () => "Make the change another way, and let whoever built this view know.",
    },
  },
  de: {
    planDeclined: {
      title: () => "Es wurde nichts gesendet, weil du Nein gesagt hast",
      hint: () => "Starte die Änderung noch mal, wenn du sie doch willst.",
    },
    planUnanswered: {
      title: () => "Es wurde nichts gesendet, weil deine Chat-App dich nicht gefragt hat",
      hint: () =>
        "Versuch es noch mal. Passiert das wieder, nimm die Änderung auf einem anderen Weg vor.",
    },
    planRefused: {
      title: () => "Es wurde nichts gesendet, weil der Plan nicht mehr gilt",
      hint: () =>
        "Starte die Änderung noch mal für einen neuen Plan. Klappt es wieder nicht, frag die Person, die den Server betreibt.",
    },
    planUnconfirmed: {
      title: () =>
        "Es wurde nichts gesendet, weil diese Ansicht die Änderung nicht bestätigen kann",
      hint: () =>
        "Nimm die Änderung auf einem anderen Weg vor und sag der Person Bescheid, die diese Ansicht gebaut hat.",
    },
  },
}
