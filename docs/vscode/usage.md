# Usage

## Engines and processes

The **Engines** view lists the profiles of `.pulse.json` and your CLI config with their deployed
processes, running counts and incident markers. A click on an engine opens its overview: every process
with its latest version, running, with-incident and open root incident counts, those with incident first.

![The Engines view with processes, counts and incident markers](../assets/vscode/01-engines-at-a-glance.png)

![The engine overview, processes with incident first](../assets/vscode/02-engine-overview.png)

## A process definition

The **Definition** panel draws the deployed diagram of one version with badges per element, a
version picker with counts per version (an arrow key only moves through them; Enter, a click or
leaving the picker shows the version), and the instances (running, with incident, ended), filtered
by element or business key. _With incident_ counts the instances with an open incident now, read
from the engine's runtime on every history level, as the MCP cockpit does. At history level `none`
the engine keeps no history, so the list finds no instance, not even a running one. Past the 5,000
with incident Camunda 7 lists of a version, it may miss some, so it asks for a business key.

The funnel button in the filter bar finds instances by their process variables: a name (the
dialog suggests the names the newest instances of the version hold, any other name works
too), an operator (is, is not, matches, greater or less than) and a value, `*` as the wildcard of
_matches_. _Compare as_ picks the type: text, number, true or false, date and time (is after, is
before) or null. JSON and object variables can't be searched.
Each condition becomes a chip, and an instance matches when all of them hold; counts and
selections follow. The search reads the engine's history, so CIB seven, Operaton and Camunda 7
need history level `audit` or higher.

![A definition with badges on the diagram and its instances](../assets/vscode/03-definition-overview.png)

## An instance and its incident

The **Instance** panel shows where the instance waits, its incidents with the root cause from
the full stack trace, incidents inside called instances, its variables, and a Markdown handover
to copy. Stack traces open as read-only documents with links from your frames to your sources.

![An instance with an incident and its root cause](../assets/vscode/04-instance-incident-root-cause.png)

![A stack trace with links to the sources](../assets/vscode/05-stacktrace-with-source-links.png)

## Model and code

From an incident or any element, open the local `.bpmn` at the element and the worker or
delegate that implements it. _Show Runtime Data for This Model_ on a `.bpmn` file tells you
whether the file matches a deployed version. _Go to Process Instance…_ finds one by id or
business key.

![The local model and the code that implements an element](../assets/vscode/06-local-sources-model-and-code.png)

![A local model that differs from the deployed version](../assets/vscode/07-model-drift.png)

## Writes

Retry incidents, change variables and move tokens: on local engines by default, elsewhere only when
`pulse.writes` allows it ([Configuration](./configuration.md#settings)); a
[Camunda 8](./camunda8.md) cluster takes the retry and the change of an instance's own variable.
Every write asks first, names its exact target, leaves an audit line in the output channel "Pulse"
and is dropped with its input box if its panel closes or changes engine while it asks. A changed
variable keeps its type. One that holds null is written as what you pick under _Write as_ (text,
whole number, number, true or false, JSON). The editor marks a value it cannot write and says why
first, and sends nothing, on every engine: a value of the wrong kind, a whole number beyond
-9223372036854775808 to 9223372036854775807 (64 bits) for a whole-number variable or one that holds
null, and a number too large for a double, such as `1e400`, for a Double variable or one that holds
null (one a double rounds to ±1.7976931348623157e308 still goes out). For one that holds null, write
such a number as text to keep it as written.

![Changing a variable](../assets/vscode/08-edit-variable.png)

![The confirmation names the engine and the target](../assets/vscode/09-write-confirmation-test-engine.png)

## Batches

Tick instances in the definition panel to cancel or migrate them as one batch, follow its progress
and stop it. A migration shows both versions, the engine's mapping and where instances would get
stuck before anything runs; drag a mapping from one version to the other or pick it in the list. A
[plan file](./migration-plans.md) from the CLI opens in the same diagrams and is edited there.

![A migration plan between two versions](../assets/vscode/10-migration-plan.png)

All 45 screenshots, one per use case, are in `apps/vscode/docs/screenshots/`.
