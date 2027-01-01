/**
 * The complete help of the workflow commands that run on a Camunda 8 cluster too, which shows what
 * they read there and their requests beside Camunda 7's (80 columns, not a terminal).
 */

import { describe, expect, it } from "vitest"
import { docsOf } from "../../../test/support/help-output.js"
import { run } from "../run.js"

const { help } = docsOf(run)

describe("the help of a workflow command that runs on a cluster", () => {
  it("documents inspect", async () => {
    expect(await help("inspect")).toMatchInlineSnapshot(`
      "Usage: pulse inspect [process-instance-id] [options]

      Shows where a process instance waits and why in one call: its wait states (user
      tasks, external tasks, messages, timers, jobs, ...) across the called instances
      below it, the open root incidents with their root cause, the called instances
      and the variables. Finds ended instances through the history; --history adds the
      timeline.

      Requests: the selection (GET /history/process-instance and GET
      /process-instance, filters only), GET /process-instance/{id} and GET
      /history/process-instance/{id}, the tree of called instances (GET
      /process-instance?superProcessInstance=, one round per level), per instance its
      activity instances, incidents and event subscriptions, once the tasks, external
      tasks, jobs, process definitions and job definitions of the tree, the variables,
      with --history the activity history (POST /history/activity-instance, by start,
      occurrence and id) and the incident history, and the root causes (job
      stacktraces, external task error details).

      On a Camunda 8 cluster (flavor camunda8) it reads what the MCP server's
      engine_inspect_process_instance reads, every list whole: where the instance and
      those it called wait (a job for a worker is a workerTask, its key the jobId),
      the open incidents of its tree with their root cause, the running instances it
      called and its own variables. The id is the instance's key, another id a usage
      error; --process-definition-key names a BPMN process id. A business key selects
      the instance that no other match called, since the called instances carry it
      too. It reads the state as exported, so a new instance, wait or incident may
      show on a later run only, one that just ended may still read as ACTIVE, and
      --latest right after a start may still show the instance before. An incident's
      message is its first line; --stacktrace adds the whole text (200 lines at most)
      where it says more. What only Camunda 7 reads is null or left out and named in
      unread, an ended instance has no children, and a list the cluster read in part
      (beyond 50 called instances, 200 incidents, 1,000 variables or 10,000 steps) is
      named in truncated. A long value the cluster cut is {value, truncated: true}.
      --no-variables and a missing --history only leave the variables and the path out
      of the answer: both are read all the same, so the login must be allowed to read
      them. next names only what runs on a cluster. --dry-run shows the requests no
      answer shapes.

      Requests on a cluster: GET /v2/topology, with filters the selection (POST
      /v2/process-instances/search for the running and the ended ones, with --latest
      for the most recently started, the callers of matches another instance called
      and, where the cluster holds more matches and that leaves it open, the newest
      1,000), GET /v2/process-instances/{key}, the instances it called (POST
      /v2/process-instances/search, one per level), of each its active elements, jobs,
      user tasks and message subscriptions (POST /v2/element-instances/search,
      /v2/jobs/search, /v2/user-tasks/search and /v2/message-subscriptions/search, for
      any other wait GET /v2/process-definitions/{key}/xml), then the path (POST
      /v2/element-instances/search), the variables (POST /v2/variables/search) and the
      open incidents of the tree (POST /v2/incidents/search).

      Effect: read

      Arguments:
        process-instance-id             Process instance id; or select it with
                                        --business-key / --process-definition-key

      Options:
        --business-key <key>            Select the process instance by business key
                                        (running or ended)
        --process-definition-key <key>  Select by process definition key; with
                                        --latest the most recently started instance
        --latest                        Take the most recently started instance that
                                        matches the filters
        --no-variables                  Leave out the variables of the instance view
                                        (and their request)
        --history                       Add the timeline: activities by start, then
                                        occurrence, then id, each once, with their
                                        incidents, from the history
        --stacktrace                    Add the stacktrace (at most 200 lines) to each
                                        incident

      Global Options: (see help-texts.test.ts)

      Examples:
        $ pulse inspect $INSTANCE_ID
        $ pulse inspect --business-key B-1 --history
        $ pulse inspect --process-definition-key order-process --latest --no-variables
      "
    `)
  })

  it("documents status", async () => {
    expect(await help("status")).toMatchInlineSnapshot(`
      "Usage: pulse status [options]

      Engine triage in one call: the definitions with instances and incidents, the
      root incidents grouped by definition, activity, type and message with their root
      cause, overdue executable jobs (is the job executor running?), external task
      topics with waiting, locked and expired tasks (is a worker subscribed?), open
      tasks and failed batches. Every finding names the next command. The status is
      critical from 50 open root incidents (a call activity's copy of a called
      instance's incident never counts), 25 of one cause or an overdue job, warning
      with any other finding; --fail-on makes CI fail on it.

      Requests: in parallel GET /version, GET /process-definition/statistics, GET
      /incident and /incident/count, GET /external-task and /external-task/count, GET
      /job/count and GET /job (executable, created before --stale-after), GET
      /task/count, GET /batch/statistics (with failed jobs) and
      /batch/statistics/count; then one root cause per incident group shown.

      On a Camunda 8 cluster (flavor camunda8) it reads the status the MCP server's
      engine_status gives, by the same rules and the default thresholds (critical from
      50 open root incidents or 25 of one cause; a server may set others): the
      processes with instances or incidents and the named ones, each with its jobs
      without retries, the newest 1,000 open incidents grouped by process and cause
      (element, type and masked message) with their root cause, those of a version the
      cluster no longer answers among them, and the open user tasks. It reads the
      state as exported, so a new incident may show on a later run only. A count is
      exact, a lower bound (atLeast) or unknown (null); past 10,000 processes it lists
      those it read (definitionsAtLeast) and takes its total and verdict from the
      cluster's count of its open incidents, and a status of named processes reads
      only theirs. What only Camunda 7 reads (external tasks, the job executor's jobs,
      batches, every open incident and the copies) is null and named in unread. Where
      the cluster lists no process to the login the status is null and --fail-on fails
      (exit 9). --process-definition-key names BPMN process ids; --stale-after is a
      usage error. --dry-run shows the requests no answer shapes.

      Requests on a cluster: GET /v2/topology, then the processes (POST
      /v2/process-definitions/search and
      /v2/process-definitions/statistics/process-instances; of each named one its
      versions and /v2/process-definitions/statistics/process-instances-by-version),
      the newest open incidents (POST /v2/incidents/search, 100 a page, 1,000 at most;
      past 10,000 processes also their count, a search of no row) and from their
      answers each process's incidents and the versions they name, each process's jobs
      without retries (POST /v2/jobs/search) and the open user tasks (POST
      /v2/user-tasks/search and /v2/jobs/search).

      Effect: read

      Options:
        --process-definition-key <key>  Only these process definition keys; repeatable
        --stale-after <duration>        Jobs and external tasks waiting longer than
                                        this are findings (default 5m)
        --max-groups <n>                Incident groups to show, 1 to 100 (default 10)
        --fail-on <level>               Exit with code 9 (CHECK_FAILED) when the
                                        status reaches this level (choices: warning,
                                        critical)

      Global Options: (see help-texts.test.ts)

      Examples:
        $ pulse status
        $ pulse status --process-definition-key payment --fail-on warning
      "
    `)
  })

  it("documents wait", async () => {
    expect(await help("wait")).toMatchInlineSnapshot(`
      "Usage: pulse wait [process-instance-id] [options]

      Waits until the process instance is idle (no executable job left, so it rests in
      wait states), or until the --until conditions; fails fast with exit code 9
      (INCIDENT) when an incident appears, and with WAIT_TIMEOUT after --wait-timeout.
      Prints the instance view with "waited". Use it instead of sleep after every
      asynchronous step. With --batch it waits until the batch finished.

      Requests: the selection, for --until activity:<id> or task:<key> the BPMN of the
      tree and the processes it calls (GET /process-definition/{id}/xml, a typo fails
      at once), then per poll (after 0, 250, 500, 1000 ms, then every 2 s) GET
      /process-instance/{id} (the history when it ended), the tree, the counts the
      conditions need, then the incident count (before it reports idle the instance
      and the tree once more); with --execute-jobs the due jobs (GET /job, POST
      /job/{id}/execute); at the end the instance view; with --batch GET
      /batch/statistics and GET /history/batch/{id}.

      On a Camunda 8 cluster (flavor camunda8) it needs --until with ended, incident
      or activity:<id>, any of them ends the wait; activity:<id> holds once the
      instance or one it called entered the activity, also if it left it again or has
      an open incident. There is no idle and no task: the cluster's jobs wait for
      workers and it answers as exported, so an open task may be done already. The
      instance is the id or --business-key, which --process-definition-key (a BPMN
      process id) narrows. A business key used before selects the earlier instance
      until the new one is exported and is a usage error that lists both from then on:
      wait for the id. --latest, --execute-jobs and --batch are usage errors. What the
      lag of the export can fake counts only once it was shown for 10 s, or at
      --wait-timeout: an id or business key the cluster does not know, a match of
      --business-key whose calling instance it does not show (not exported yet, or not
      readable by the login; a wait for an id has no such delay), an open incident and
      an end before the activity; so INCIDENT comes 10 s later than on Camunda 7, and
      a wait right after a start finds its instance. An activity no process of the
      instance has is a usage error after 10 s where the cluster tells every process
      it calls, else the wait times out. WAIT_TIMEOUT says what the cluster showed,
      the condition may hold by now. It prints the view of pulse inspect, which may
      lag behind the condition: it is read again for up to 10 s, also past
      --wait-timeout, while it does not show the instance, its end or, after an
      activity, any wait, and where a task or job key is still missing, pulse inspect
      reads it once more. --no-variables only leaves the variables out of the answer:
      they are read all the same, so the login must be allowed to read them. --dry-run
      shows the requests of the first look that no answer shapes.

      Requests on a cluster: GET /v2/topology, with --business-key the selection as
      pulse inspect selects, then per poll (after 0, 250, 500, 1000 ms, then every 2
      s) POST /v2/process-instances/search for the instance, with --until
      activity:<id> also for those it called (one per level, 1,000 instances at most)
      and for one that entered the activity, once after 10 s the BPMN of those
      processes (GET /v2/process-definitions/{key}/xml and POST
      /v2/process-definitions/search); at the end the requests of pulse inspect, once
      or more.

      Effect: read; write with --execute-jobs

      Arguments:
        process-instance-id             Process instance id; or select it with
                                        --business-key / --process-definition-key

      Options:
        --business-key <key>            Select the process instance by business key
                                        (running or ended)
        --process-definition-key <key>  Select by process definition key; with
                                        --latest the most recently started instance
        --latest                        Take the most recently started instance that
                                        matches the filters
        --until <condition>             Wait until idle, ended, incident, task,
                                        task:<taskDefinitionKey> or
                                        activity:<activityId>; repeatable, any one
                                        ends the wait
        --wait-timeout <duration>       Total wait budget like 500ms, 30s, 2m or 1h
                                        (default 60s; --timeout is per request)
        --no-fail-on-incident           Keep waiting when an incident appears
                                        (default: fail fast with INCIDENT)
        --execute-jobs                  Execute due jobs of the instance tree on every
                                        poll instead of waiting for the job executor
                                        (a write)
        --no-variables                  Leave out the variables of the instance view
                                        (and their request)
        --batch <batch-id>              Wait until this batch finished instead of a
                                        process instance

      Global Options: (see help-texts.test.ts)

      Examples:
        $ pulse wait $INSTANCE_ID
        $ pulse wait --business-key B-1 --until task --until ended --wait-timeout 2m
        $ pulse wait $INSTANCE_ID --until activity:book --execute-jobs
        $ pulse wait --batch $BATCH_ID
      "
    `)
  })
})
