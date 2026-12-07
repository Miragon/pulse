import type { GlossaryLanguage } from "./catalog.js"

/** A word for a count: what it counts, in every Pulse UI that shows it. */
export interface CountTerm extends Readonly<Record<GlossaryLanguage, string>> {
  readonly counts: string
  /**
   * The same word spelled out, for a label that stands alone, away from the thing it counts on
   * (a KPI tile): one count, the word in two lengths, never a second count.
   */
  readonly long?: Readonly<Record<GlossaryLanguage, string>>
}

/**
 * The count terms (owner decision E2, 2026-11-08, amended by D2, 2026-11-12 and 2026-11-19): one
 * word per count, and a word never names two counts. "Incidents" are the open ROOT incidents of the
 * thing shown on every surface (the chat's cockpit and its views the web app embeds since
 * 2026-11-21): a copy Camunda 7 holds at a call activity of a called instance's incident is never a
 * number (nor a row of a process, an activity or a cause), a diagram shows it apart as an incident
 * in called instances, and an instance counts the root incidents of its tree. "With incident" keeps the reading of 2026-11-14:
 * an open incident the runtime holds now, so a caller that waits on a failed called instance
 * counts. A feature more than one surface shows shows the same numbers on every surface, from one
 * builder over one read. The surfaces may still read a different version scope (one version or
 * every one), so a count's version scope is always named in the header above it: "all versions"
 * for every version of a process, the version itself ("v3") for one. An engine's open root
 * incidents outside any process (a batch's or the history cleanup's failed job, which no process
 * counts) are a count of their own beside those in processes, never summed into them (owner
 * decision of 2026-11-26). "Incidents together" are an element's incidents its engine did not tell
 * apart from those inside it and in the instances it called (#767): one sum, never its incidents.
 * "Jobs without retries" are an engine's open jobs whose retries ran out, each engine's own jobs
 * (#841): each such job stopped and holds an open incident, so the count overlaps the incidents,
 * is never summed into them and never a rate. "Open user tasks" are the user tasks that wait at an
 * element (#841 U3), each where a token waits, so the count overlaps the running, is never summed
 * into it and never a rate, and unknown where a cluster holds a token there but lists no task.
 */
export const COUNT_TERMS = {
  incidents: {
    counts: "the open root incidents of the thing shown",
    de: "Incidents",
    en: "Incidents",
    long: { de: "Offene Incidents", en: "Open incidents" },
  },
  withIncident: {
    counts: "the instances that have an open incident",
    de: "Mit Incident",
    en: "With incident",
  },
  undividedIncidents: {
    counts:
      "an element's own open incidents with those inside it and in the instances it called, which its engine did not tell apart (Camunda 8 past its search's cap); never its incidents",
    de: "Incidents zusammen",
    en: "incidents together",
  },
  allVersions: {
    counts: "the version scope of a count over every version of a process",
    de: "alle Versionen",
    en: "all versions",
  },
  inProcesses: {
    counts:
      "the scope of an engine's open root incidents its processes hold, beside those outside any process",
    de: "in Prozessen",
    en: "in processes",
  },
  outsideAnyProcess: {
    counts:
      "an engine's open root incidents no process holds (a batch's or the history cleanup's failed job), apart from those in processes, a lower bound where the incidents read stop",
    de: "außerhalb von Prozessen",
    en: "outside any process",
  },
  jobsWithoutRetries: {
    counts:
      "an engine's open jobs whose retries ran out (Camunda 7's job executor's jobs, a Camunda 8 cluster's jobs of every kind), each holding an open incident: never summed into the incidents, never a rate, a lower bound where the cluster stopped counting",
    de: "Jobs ohne Versuche",
    en: "Jobs without retries",
  },
  openUserTasks: {
    counts:
      "the user tasks open at an element (a Camunda 8 cluster's Camunda and job-worker user tasks), each where a token waits: never summed into the running, never a rate, a lower bound where the cluster stopped counting, unknown where a token runs at what may be a Camunda user task while the cluster lists none",
    de: "Offene Benutzeraufgaben",
    en: "Open user tasks",
  },
} as const satisfies Readonly<Record<string, CountTerm>>
