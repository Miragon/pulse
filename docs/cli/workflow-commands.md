# Workflow commands

Seven top-level workflow commands combine several requests of the REST API. Inspect, wait,
advance and retry select a process instance by id, `--business-key` or
`--process-definition-key <key> --latest`. The views list ready-to-run follow-ups under `next`,
and `pulse describe <command>` lists every option and the requests it sends.

| Command                | Effect                              | What it does                                                                       |
| ---------------------- | ----------------------------------- | ---------------------------------------------------------------------------------- |
| `pulse inspect`        | read                                | Where an instance waits and why: wait states, root incidents, variables            |
| `pulse wait`           | read (write with `--execute-jobs`)  | Waits until the instance is idle or reaches an `--until` condition                 |
| `pulse advance`        | write                               | Completes what the instance waits for                                              |
| `pulse retry`          | write (bulk for a whole definition) | Sets the retries behind open incidents; `--now` executes the jobs                  |
| `pulse deploy`         | write                               | Deploys changed files and directories, can start an instance                       |
| `pulse status`         | read                                | Engine triage per process: incidents by root cause, overdue jobs, workers, batches |
| `pulse plan-migration` | read (writes the plan file)         | Writes a migration plan between two versions as a file Pulse for VS Code edits     |

The development loop, without an id:

```sh
pulse deploy bpmn --start --business-key B-1 --var amount=250
pulse inspect --business-key B-1
pulse advance --business-key B-1 --var approved=true --wait
pulse retry --business-key B-1 --now
pulse wait --business-key B-1 --until ended
pulse status
```

On a terminal, or with `-o table`, a view prints as sections:

```text
$ pulse inspect --business-key ORD-1001 -o table
Process instance  391a7907-c652-11f1-9fc4-1a2aceba9a9d
State             ACTIVE
Definition        order-process v1 (Order process)
Business key      ORD-1001
Started           2026-10-12T15:33:07.285+0000

Waiting at:
ACTIVITY      KIND      ID                                    DETAIL        INSTANCE
review-order  userTask  391a790c-c652-11f1-9fc4-1a2aceba9a9d  Review order

Variables:
NAME    VALUE  TYPE
amount  250

Next:
  pulse advance 391a7907-c652-11f1-9fc4-1a2aceba9a9d
```

- **Waiting** replaces `sleep`: `pulse wait`, and `--wait` / `--until` of advance, retry and
  deploy, poll until the condition holds or `--wait-timeout` (default `60s`) runs out. An incident
  ends it at once.
- **Exit code 9**: every request succeeded, but the process did not reach the expected state; the
  view still prints.
- **A failure after a write**: `advance`, `deploy --start` and `retry` print what was done, then
  the error; else see the [write log](configuration.md#log-of-writes). `retry` marks that
  entry `error`; a failed execution stops the others (`executed: false`). On
  [`mayHaveApplied`](output-and-errors.md#errors-and-exit-codes) read the state first.
- **`--dry-run`**: inspect, wait, status and plan-migration send and write nothing; advance
  and retry send their reads and preview the writes; deploy previews the upload.
- **Guards**: inspect, wait, status and plan-migration work in read-only mode; advance, deploy,
  retry and `wait --execute-jobs` are writes; `retry --process-definition-key` alone is a bulk
  operation that needs `--yes`, which `--tenant-id` or `--without-tenant-id` narrows to one process.
- **`status`** groups incidents by cause with the MCP cockpit's mask (ids, numbers and quoted
  values masked) and is critical from 50 open root incidents, 25 of one cause or an overdue job.
- **`status` on a [Camunda 8](engines.md#camunda-8) cluster** gives what the MCP server's
  `engine_status` gives, by the same rules and the default thresholds: the processes with their
  jobs without retries, the newest 1,000 open incidents by cause and the open user tasks (of a
  named process `null` in `unread` where one may run unlisted), as exported, so new
  incidents may show on a later run only. Past 10,000 processes it lists those it read
  (`definitionsAtLeast`); named ones it reads alone. A lower bound is marked `atLeast`, a
  count it could not read is `null`, and what only Camunda 7 reads is `null` and named in
  `unread`. Where the cluster lists no process to the login there is no status (`null`), and
  `--fail-on` fails with exit 9. `--process-definition-key` names BPMN process IDs,
  `--stale-after` is a usage error, and `--dry-run` shows the requests no answer shapes.
- **`inspect` on a Camunda 8 cluster** gives what the MCP server's
  `engine_inspect_process_instance` gives, as exported: `--latest` right after a start may show the
  instance before. The id is its key, `--process-definition-key` a BPMN process ID; a business key
  selects the instance no other match called. An incident's `message` is its first line,
  `--stacktrace` adds the text. What only Camunda 7 reads is `null` or missing, named in `unread`,
  a list read in part in `truncated`. A value the cluster cut is `{value, truncated: true}`; an
  ended instance has no `children`.
- **`wait` on a Camunda 8 cluster** needs `--until ended`, `incident` or `activity:<id>` (the
  instance or one it called entered it, despite an open incident) and a key or `--business-key`.
  `idle`, `task`, `--latest`, `--batch` and `--execute-jobs` are usage errors: the cluster's jobs
  wait for workers and it answers as exported. What that lag can fake (an unknown id, an incident,
  an end before the activity, a match of `--business-key` whose calling instance does not show)
  counts once it was shown for 10 s, or at `--wait-timeout`; after `WAIT_TIMEOUT` the condition may
  hold by now. A business key used before selects the earlier instance until the new one is
  exported, then it is a usage error: wait for the id. A step the view does not show yet,
  `pulse inspect` reads again.
- `advance` needs `--activity-id` when the instance waits at several places; the error lists them.
- `plan-migration` writes its file on engine problems too and replaces one only with `--replace`;
  `--dry-run` names it only with the target version or `--plan-file`; `--out-file` writes the view.
- Options worth knowing: `inspect --history --stacktrace` (the path in start order),
  `wait --until ended|incident|task[:key]|activity:<id>` (a multi-instance body as
  `<id>#multiInstanceBody`) and `--batch <id>`, `advance --bpmn-error <code>` or
  `--fail <message>`, `retry --now`, `deploy --start-key <key>` and
  `status --fail-on warning|critical` for CI.
