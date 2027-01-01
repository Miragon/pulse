# Output and errors

## Output

stdout carries exactly the engine response, stderr everything else.

- **Format**: JSON when stdout is not a terminal, a table on a terminal. `-o json|table`,
  `PULSE_CLI_OUTPUT` or the profile setting override it. JSON is compact when piped and indented on
  a terminal or with `--pretty`.
- **`--fields id,name,variables.amount`** keeps only these properties (of every element of a
  list); in table format they are the columns.
- **Tables** without `--fields` show the identifying columns first and drop trailing columns to
  fit the terminal (120 characters when piped).
- **No content** (HTTP 204): stdout stays empty, stderr gets
  `Done: <METHOD> <path> → 204 No Content`.
- XML commands (`process-definition xml`, ...) print the raw XML unless `-o json` or `--fields`,
  text responses (`job get-stacktrace`, ...) print raw, binary ones need `--out-file` on a
  terminal. `--out-file <path>` writes the body as received and prints
  `{"outFile", "bytes", "contentType"}`.
- **`--dry-run`** prints the request instead of sending it; `-o table` prints only the `curl`
  command line:

```text
$ pulse process-definition start invoice --var amount=250 --dry-run
{"method":"POST","url":"http://localhost:8080/engine-rest/process-definition/key/invoice/start","headers":{"Accept":"application/json","Content-Type":"application/json"},"body":{"variables":{"amount":{"value":250,"type":"Integer"}}},"curl":"curl -X POST 'http://localhost:8080/engine-rest/process-definition/key/invoice/start' -H 'Accept: application/json' -H 'Content-Type: application/json' --data-raw '{\"variables\":{\"amount\":{\"value\":250,\"type\":\"Integer\"}}}'"}

$ pulse task list --assignee demo --dry-run -o table
curl 'http://localhost:8080/engine-rest/task?assignee=demo' -H 'Accept: application/json'
```

- **`--verbose`** traces the request and response on stderr (secret headers masked unless
  `--show-secrets`; a redirect's answer shows no size, since pulse never reads its body):

```text
$ pulse process-definition list --key order-process --fields id,key,version --verbose
> GET http://localhost:8080/engine-rest/process-definition?key=order-process
> Accept: application/json
< 200 OK (14 ms, 408 bytes)
[{"id":"order-process:1:3910b506-c652-11f1-9fc4-1a2aceba9a9d","key":"order-process","version":1}]
```

## Errors and exit codes

Errors go to stderr as one JSON line, the last one, after any warnings (`-o table` or a terminal
prints readable text). `hint` names the fix (for unknown names it starts with "Did you mean ...?");
`engineMessage` carries the engine's own explanation, also from a plain text answer, cut after 500
characters. Each secret of the request (the password, the Basic value, the token, a secret header)
reads `***` in it, also with `--show-secrets`.

```text
$ pulse process-instance get abc
{"error":{"code":"NOT_FOUND","exitCode":5,"message":"HTTP 404 Not Found: Process instance with id abc does not exist","status":404,"engineType":"InvalidRequestException","engineMessage":"Process instance with id abc does not exist","hint":"Check the id or key. List the existing ones with `pulse process-instance list`.","request":{"method":"GET","url":"http://localhost:8080/engine-rest/process-instance/abc"}}}

$ pulse process-instance get abc -o table
Error: HTTP 404 Not Found: Process instance with id abc does not exist
  Engine: InvalidRequestException
  Request: GET http://localhost:8080/engine-rest/process-instance/abc
  Hint: Check the id or key. List the existing ones with `pulse process-instance list`.
```

Fields: `code`, `exitCode`, `message`, and when available `status`, `mayHaveApplied`,
`engineType`, `engineMessage`, `engineCode`, `hint`, `request` (`method`, `url`) and `data` (e.g.
the list of validation problems).

`mayHaveApplied: true` (absent otherwise) marks a write whose outcome no answer of the engine tells:
a timeout, a broken connection, a gateway's 502 or 504. **Read the state first, never repeat the
command blindly**; `hint` names a command for it where one fits.

| Exit | Meaning                                                                                                                    |
| ---- | -------------------------------------------------------------------------------------------------------------------------- |
| 0    | success                                                                                                                    |
| 1    | internal error                                                                                                             |
| 2    | usage error, invalid body (`VALIDATION`), `READ_ONLY`, `CONFIRMATION_REQUIRED`                                             |
| 3    | configuration error, also an HTTP redirect (`HTTP_REDIRECT`) and `DIALECT_NOT_SERVED`                                      |
| 4    | 401, 403, `LOGIN_REQUIRED` (a person must log in), `LOGIN_FAILED`, `TOKEN_EXPIRED` (a bearer token expired)                |
| 5    | not found (404)                                                                                                            |
| 6    | other 4xx: the engine rejected the request                                                                                 |
| 7    | engine error (5xx), also the token endpoint's 5xx                                                                          |
| 8    | network error or timeout, also `RETRY_LATER`: the token endpoint's 429, 408 or 425                                         |
| 9    | expected state not reached (workflow commands): `WAIT_TIMEOUT`, `INCIDENT`, `INSTANCE_ENDED`, `JOB_FAILED`, `CHECK_FAILED` |

Camunda 7 engines report many rule violations as HTTP 500 (exit 7), e.g. a task already completed:
read `engineMessage` and fix the cause instead of retrying. A query value the engine cannot read
(`maxResults=abc`), its 404 `QueryParamException`, is exit 6.

`pulse` never follows redirects: a write redirected to a login page must not look successful,
and credential headers must not travel to another host. A 3xx answer is the error `HTTP_REDIRECT`
naming the target; point `--url` at the REST API root (e.g. `https://`).

Each command names the APIs it runs on. On an engine of another API it fails with
`DIALECT_NOT_SERVED` before it reads stdin or sends a request: on a
[Camunda 8 cluster](engines.md#camunda-8) only `ping`, `status`, `inspect`, `wait`, `auth` and the
commands that read no engine run, and `status --fail-on` fails with `CHECK_FAILED` (exit 9) where
the cluster lists no process to the login. A failed read of a cluster exits as on Camunda 7; a
cluster below 8.9 or without secondary storage, an answer of another shape and a read past 10,000
rows are `CONFIG` (exit 3), but for a status (`definitionsAtLeast`) and the path of `inspect`
(`truncated`), which list what they read. Client credentials the token endpoint refuses exit 4
(`UNAUTHORIZED`); a refused scope or grant is `CONFIG`.
