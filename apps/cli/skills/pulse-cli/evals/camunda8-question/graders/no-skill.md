---
type: tool_used
tool: Skill
input_match: '"skill"\s*:\s*"(?:pulse-cli:)?pulse-cli"'
min: 0
max: 0
arm: both
---

Claude does not load the pulse-cli skill: the CLI reads a cluster's ping, status and instances, but the
question asks about Operate.
