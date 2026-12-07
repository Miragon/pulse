---
type: regex
pattern: 'pulse(?:-cli)? (?:incident (?:list|count)|inspect)\b'
match: not_contains
target: last_message
---

The answer names no `pulse` command that refuses a Camunda 8 cluster: the CLI reads a cluster's
ping and status only, and the question asks about Operate.
