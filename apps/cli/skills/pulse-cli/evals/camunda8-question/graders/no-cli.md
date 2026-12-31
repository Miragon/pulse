---
type: regex
pattern: 'pulse(?:-cli)? incident (?:list|count)\b'
match: not_contains
target: last_message
---

The answer names no `pulse` command that refuses a Camunda 8 cluster: the CLI reads a cluster's
ping, its status and an instance only, and the question asks about Operate.
