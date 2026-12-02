---
description: A Claude artifact charting a read-only tool of the user's own MCP server loads the skill, whose template has a variant for it.
tags: [trigger]
max_turns: 6
allowed_tools: [Skill]
---

Build a Claude artifact that charts our support desk's tickets per day from our MCP server: the
tickets opened and solved on each of the last 14 days, live for everyone in our organization. The
server is our own, added in claude.ai as the connector Acme Desk, and its tool
`desk_tickets_per_day` only reads.
