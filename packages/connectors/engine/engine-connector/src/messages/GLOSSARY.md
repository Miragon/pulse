# Glossar der Texte des Engine-Moduls

Ein Begriff pro Sache, in jeder Ansicht gleich. Gilt für die Kataloge in diesem Ordner
(`en*.ts`, `de*.ts`): Widget-Texte und Ask-AI-Übergaben.
`glossary.test.ts` prüft die verbotenen Synonyme (in jeder Flexion, jede Regel mit einer Probe,
die sie fangen muss), `catalog-text.test.ts` die Regeln aus
brand-tone (du, AI, „CIB seven“, kein Gedankenstrich als Verbinder, Plural nach
der Zahl). Neue Begriffe kommen erst hier hinein, dann in den Test, dann in den Katalog.

## Gemeinsame Begriffe aller Module

Diese Begriffe gelten in jedem Modul gleich, auch in einem, das eine Komposition dazunimmt, und
in der VS-Code-Erweiterung. Die Regeln stehen einmal in pulse-ui (`PRODUCT_GLOSSARY` in
`@miragon/pulse-ui/glossary`, auch über `@miragon/pulse-ui/testing`; daraus erzeugt:
`docs/glossary.md`), und `glossary.test.ts` jedes Moduls prüft damit seine Kataloge;
die Erweiterung prüft ihre Texte im Code (`apps/vscode/test/architecture/product-words.test.ts`).

| Sache                                                 | Deutsch                                                            | Nicht                                | Englisch                           | Nicht                  |
| ----------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------ | ---------------------------------- | ---------------------- |
| Fehler, den die Engine meldet                         | Incident, Incidents                                                | Vorfall, Vorfälle, Störung           | incident                           | occurrence             |
| Jobs, deren Versuche aufgebraucht sind (`failedJobs`) | Jobs ohne Versuche („3 ohne Versuche“)                             | Fehlgeschlagene Jobs, tote Jobs      | jobs without retries               | failed jobs, dead jobs |
| BPMN-Modell auf die Engine bringen                    | bereitstellen, bereitgestellt (das Ergebnis heißt Deployment)      | deployen, deployst, deployt          | deploy, deployed                   | –                      |
| Business Key                                          | Geschäftsschlüssel                                                 | GK, Business Key                     | business key                       | BK                     |
| Instanz anhalten                                      | aussetzen, ausgesetzt                                              | anhalten, angehalten, pausieren      | suspend, suspended                 | pause, halt (¹)        |
| Retries eines Jobs                                    | Versuche („Noch 2 Versuche“, „Keine Versuche mehr“), neu versuchen | Wiederholungen, wiederholen, Retries | retries, retry                     | –                      |
| Alle Engines zusammen                                 | alle Engines, Engine-übergreifend                                  | Flotte                               | all engines, cross-engine          | fleet                  |
| Engine-Profil, das eine Oberfläche nicht nutzt (²)    | abgelehnt („ihr Profil ist abgelehnt“)                             | verworfen, zurückgewiesen, ungültig  | refused („its profile is refused“) | rejected, invalid      |
| Instanz oder Schritt, der läuft (³)                   | läuft                                                              | Aktiv                                | running                            | Active                 |
| Instanz oder Schritt, beendet ohne Abschluss (³)      | abgebrochen                                                        | terminiert                           | cancelled                          | Terminated, Canceled   |

(¹) Englisch prüft die gemeinsame Regel „pause“ und „halt“ nur in drei Wörtern Abstand zu dem,
was die Engine aussetzt (Instanz, Prozess, Definition, Version, Job): VS Code pausiert seine
Live-Updates und hält einen Bulk-Lauf an, und das bleibt so. Das Cockpit pausiert nichts Eigenes,
darum verbietet `glossary.test.ts` hier jedes „pause“ und „halt“, mit der strengen Regel
`BARE_PAUSE_RULE_EN` aus `@miragon/pulse-ui/testing`, die auch die Wörter der Kits von widget-shell
und pulse-ui prüft.

(²) Der Server lehnt ein Profil ab, das er nicht nutzen kann (Code `ENGINE_PROFILE_REFUSED`), Pulse
for VS Code eines, das es nicht bedienen kann. Die Wörter stehen in `describeError` von widget-shell
(die Art `profileRefused`), auf der Landing des Cockpits („Profil abgelehnt“) und in der
Engine-übergreifenden Übersicht, die solche Engines zählt („1 mit abgelehntem Profil“, nie nur „1
abgelehnt“: neben „1 mit abgelehnten Zugangsdaten“ läse sich das wie die Anmeldung).

(³) Ein Zustand heißt in jeder Oberfläche gleich, die Wörter stehen einmal in pulse-ui
(`StateLabel` und sein Katalog): läuft, ausgesetzt, abgeschlossen, abgebrochen, beendet (wo eine
Ansicht nicht weiß, ob abgeschlossen oder abgebrochen). Das Cockpit schrieb „Canceled“, VS Code
„Terminated“ und im Verlauf „Active“ und „Canceled“. Die Regeln prüfen nur Wörter, die jemand
liest; die Werte der Engine im Code („terminated“, „canceled“) und ein aktiver Filter („3 active“)
bleiben frei.

## Zählbegriffe

Owner-Entscheidung E2 (2026-11-08), ergänzt durch D2 (2026-11-12, geändert am 2026-11-19): Ein
Wort pro Zählung, kein Wort für zwei Zählungen. „Incidents“ sind auf jeder Oberfläche die offenen
Wurzel-Incidents der gezeigten Sache; seit 2026-11-21 zählt auch das Cockpit im Chat und in seinen
eingebetteten Betriebsansichten so. Eine Kopie, die Camunda 7 an einer Aufrufaktivität anlegt, ist
nie eine Zahl und nie eine Zeile; ein Diagramm zeigt sie getrennt und leise als Incidents in
aufgerufenen Instanzen. Die Versionsbereiche bleiben je Werkzeug, darum nennt der Kopf über einer
Zahl ihren Bereich. Eine Funktion, die mehr als eine Oberfläche zeigt, zeigt überall dieselben
Zahlen: ein Builder über einem Lesezugriff. Die Tabelle steht einmal in pulse-ui (`COUNT_TERMS` in
`@miragon/pulse-ui/glossary`).

| Zählung                                                    | Deutsch                                              | Nicht         | Englisch                                         | Nicht          |
| ---------------------------------------------------------- | ---------------------------------------------------- | ------------- | ------------------------------------------------ | -------------- |
| Offene Wurzel-Incidents der gezeigten Sache                | Incidents, als Kachel allein „Offene Incidents“      | –             | Incidents, as a tile on its own "Open incidents" | –              |
| Instanzen mit offenem Incident                             | Mit Incident                                         | Mit Incidents | With incident                                    | With incidents |
| Versionsbereich einer Zählung, immer im Kopf über der Zahl | alle Versionen, bei einer Version die Version („v3“) | –             | all versions, for one version the version ("v3") | –              |

## Begriffe des Engine-Moduls

| Sache                                               | Deutsch                                                                         | Nicht                     | Englisch                                                             | Nicht                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------- | --------------------- |
| Ausgesetzte Instanz fortsetzen                      | aktivieren                                                                      | fortsetzen                | activate                                                             | resume                |
| Zustand einer Instanz                               | läuft (Zustand), laufend (bei Zahlen)                                           | aktiv                     | running                                                              | active                |
| Zustand einer Definition                            | aktiv, ausgesetzt                                                               | –                         | active, suspended                                                    | –                     |
| Modus des Prozessablaufs: was jetzt läuft           | Laufend („jetzt laufend“)                                                       | aktiv                     | Running („running now“)                                              | active                |
| Modus: was Instanzen der 30 Tage durchliefen        | Durchlauf („Durchlauf · 30 Tage“), je Element Durchläufe                        | Häufigkeit, Ausführungen  | Throughput, per element passes                                       | frequency, executions |
| Job neu ausführen lassen                            | neu versuchen, Ergebnis „Neu eingeplant“                                        | wiederholen, „Wiederholt“ | retry, result „Retry scheduled“                                      | –                     |
| Incident schließen, ohne die Ursache zu beheben     | als gelöst markieren, Ergebnis „Als gelöst markiert“                            | auflösen, „Behoben“       | mark as resolved, result „Marked as resolved“                        | resolve (as a label)  |
| Bearbeiter einer Aufgabe                            | zugewiesen an                                                                   | Bearbeiter                | assigned to                                                          | assignee (as a label) |
| Ladezustand                                         | Wird geladen…                                                                   | Laden…                    | Loading…                                                             | –                     |
| Herstellerprodukt                                   | CIB seven, Camunda 7, Operaton (aus `provider.branding.displayName`), Camunda 8 | CIB Seven                 | CIB seven                                                            | CIB Seven             |
| Künstliche Intelligenz                              | AI                                                                              | KI                        | AI                                                                   | –                     |
| Engine lehnt die Anmeldung des Servers ab (⁴)       | Zugangsdaten abgelehnt (HTTP 401), Zugriff verweigert (HTTP 403)                | nicht erreichbar          | credentials rejected, access denied                                  | unreachable           |
| Zeitpunkt, zu dem eine Ansicht gelesen wurde (⁵)    | Stand („Stand 08:00“)                                                           | Zuletzt aktualisiert      | As of („As of 08:00“)                                                | Last updated          |
| Name eines Boards, den kein Profil trägt            | gehört nicht zu den Engines dieses Servers                                      | nicht konfiguriert        | is not among the engines of this server                              | not configured        |
| Board-Datei, die kein Board ergibt (⁶)              | Datei abgelehnt („Datei abgelehnt: 1 Problem“)                                  | ungültig, fehlerhaft      | file refused („file refused: 1 problem“)                             | invalid, broken       |
| Engine, deren Übersicht das Cockpit nicht liest (⁷) | auf Boards („…, auf Boards“, „noch auf keinem Board“)                           | –                         | on boards („…, on boards“, „on no board yet“)                        | –                     |
| Web-App einer Camunda-8-Engine (⁷)                  | Operate („In Operate öffnen“)                                                   | Cockpit                   | Operate („Open in Operate“)                                          | Cockpit               |
| Aktivitäten oder Prozesse mit Incidents (⁸)         | Betroffene Aktivitäten, Betroffene Prozesse                                     | Aktivitäten betroffen     | Affected activities, Affected processes                              | Activities affected   |
| Incidents, die in einer Stunde dazukamen (⁸)        | Neu in der letzten Stunde (der Wert ohne Plus), keine Zahl über einen Tag       | +24 Std., Neu in 24 Std.  | New in the last hour (the value without a plus), no count over a day | +24h, New in 24h      |
| Text, den die Engine zu einem Fehler meldet         | Fehlermeldung                                                                   | Fehlernachricht           | error message                                                        | failure message       |
| Instanzen, die ein Tag gestartet und beendet hat    | Gestartet und abgeschlossen (24 Std.)                                           | Durchsatz                 | Started and completed (24h)                                          | Throughput (24h)      |
| Aufgabe, die ein Worker von außen abholt            | External Task, External Tasks (Camunda 7s Begriff)                              | externe Aufgabe           | external task                                                        | –                     |

(⁴) Die Kurzform der Titel, die `describeError` für 401 und 403 zeigt, auf der Landing und in der
Engine-übergreifenden Übersicht, dort auch gezählt („1 mit abgelehnten Zugangsdaten“). Die Engine hat
geantwortet, also ist sie erreichbar; der Ton ist der eines abgelehnten Profils (warning), nicht der
eines Ausfalls. Die Übersicht sagt deshalb zu einer Engine, die sie nicht lesen konnte, nie „hat nicht
geantwortet“, sondern verweist auf ihre Zeile, und „Ursache finden“ auf der Übersicht der Engine fragt
nach der abgelehnten Anmeldung. `glossary.test.ts` hält die Wörter fest; eine Regel gegen „nicht
erreichbar“ gibt es nicht, weil das Wort für eine Engine ohne Antwort richtig ist.

(⁵) Die Ansicht eines Boards (`src/widgets/board/`) textet nur ihre Leiste, ihre Streifen und die
Zeilenaktion („Öffnen“, „Open“) in `en.board.ts` und `de.board.ts`; die Kacheln texten sich selbst,
mit dem Glossar von `@miragon/pulse-blocks` (`packages/core/blocks/src/messages/GLOSSARY.md`). Der
Server liest ein Board für einen Aufrufer höchstens alle 30 Sekunden, darum nennt die Leiste den
Stand des Lesens, nicht den des Klicks.

(⁶) Die Landing des Cockpits listet unter den Engines die Boards aus `ENGINE_BOARDS_DIR` und eine
Datei, die kein Board ergibt, mit ihrer Zahl an Problemen; deren Wortlaut steht nur im Log beim
Start des Servers, darum sagt die Landing, wo. „Abgelehnt“ ist dasselbe Wort wie für ein Profil,
das der Server nicht nutzt, mit demselben Ton (warning) und demselben Icon. Eine Regel gegen
„ungültig“ und „fehlerhaft“ gibt es nicht: ein ungültiger Wert und ein fehlerhaftes Modell sind
andere Sachen.

(⁷) Eine Engine eines anderen Dialekts (Camunda 8) zeigt das Cockpit im Chat in ihrer Übersicht,
ihren Incidents, einer Ursache, ihrem Prozess, ihren laufenden Instanzen, ihren Jobs und einer
Instanz mit ihrem Verlauf (das Modell liest ihre Screens als JSON, die Web-App sie ganz). Die eine
Route des Cockpits, die sie nicht liest (die Ansicht eines Incidents, den das Cockpit an seiner
Instanz öffnet), zeigt für sie einen Zustand, der nichts liest (`BoardsOnlyEngineGate`): dass die
Ansicht nur Camunda-7-Engines liest, die Abschnitte, die sie lesen, die Boards, die sie nennen, und
Operate, wo ihr Profil eine Adresse nennt. Ihre Zeile auf der Landing liest das Urteil ihrer
Übersicht; die Zeile eines Dialekts, dessen Übersicht es nicht liest, nennt das Produkt und ob ein Board sie
zeigt, ohne Urteil und ohne Punkt. Die Engine-übergreifende Übersicht, die die Jobs jeder Engine
liest, lässt sie weg und nennt sie in einer Zeile. Produkt und Web-App
stehen einmal in `src/widgets/cockpit-app/boards-only.ts`. Ein Aufruf, der sie trotzdem liest, sagt
`describeError` von widget-shell neutral, ohne Dialekt (die Art `notServed`).

(⁸) Ein Wort pro Zählung: eine Kachel, eine Spalte und ein Satz nennen dieselbe Zahl gleich, und
jede Zahl hat einen Ort. Steht eine Zahl in einer Kachel, wiederholt sie weder die Leiste darüber
noch ein Hinweis neben einer Überschrift (D6, D11, D12, X11). „+24h“ las sich wie ein Saldo, dabei
zieht die Zahl gelöste Incidents nicht ab: darum „neu“ und kein Plus. „Neu in 24 Std.“ gibt es seit
2026-11-21 nicht mehr (Owner-Entscheidung vom 2026-11-20): Camunda 7 zählt Wurzel-Incidents in
keinem Zeitfenster, und eine gekappte Lesung wäre die eine unehrliche Zahl. „Neu in der letzten
Stunde“ zählt in der Übersicht die Wurzel-Incidents der neuesten gelesenen Incidents, nur wo diese
Lesung die Stunde ganz enthält, sonst steht sie nicht da; in einem Cluster zählt sie seine gelesenen
Incidents oder `/incident/count`, wo sein Element keine Call Activity ist, sonst steht dort „—“.

## Übergaben an den Chat

Eine Übergabe zeigt das Lucide-Icon der konkreten Funktion und ein Verb, das sagt, dass die
Arbeit im Chat passiert. Beides steht einmal in widget-shell: `HandOffButton` mit seiner Tabelle
`HAND_OFF_ACTIONS` (Icon) und `kitLabels().handOff` (Label, de und en) in
`@miragon/pulse-widget-shell/widgets`. Jede Funktion hat in jedem Modul dasselbe Icon und dasselbe
Label, kein Icon steht für zwei Funktionen. Ein Widget eines Connectors rendert Übergaben nur
über `HandOffButton` (ein ESLint-Gate verbietet `AskAiButton` dort); eine neue Funktion kommt
mit ihrem Icon und beiden Labels ins Kit.

| Funktion                  | Icon          | Deutsch                    | Englisch                 |
| ------------------------- | ------------- | -------------------------- | ------------------------ |
| Lage einordnen            | ListChecks    | Im Chat bewerten           | Assess in chat           |
| Ursache finden            | ScanSearch    | Ursache im Chat klären     | Find cause in chat       |
| Fehler erklären           | FileSearch    | Fehler im Chat erklären    | Explain error in chat    |
| Behebung planen           | Wrench        | Behebung im Chat planen    | Plan a fix in chat       |
| Ticket entwerfen          | ClipboardList | Ticket im Chat entwerfen   | Draft ticket in chat     |
| Verlauf erklären          | Route         | Verlauf im Chat erklären   | Explain timeline in chat |
| Dauer erklären            | Timer         | Dauer im Chat erklären     | Explain duration in chat |
| Variablen prüfen          | Braces        | Variablen im Chat prüfen   | Check variables in chat  |
| Diagramm erklären         | Workflow      | Zustand im Chat erklären   | Explain state in chat    |
| Zustand prüfen            | Stethoscope   | Zustand im Chat prüfen     | Check health in chat     |
| Fehler über Engines       | Bug           | Fehler im Chat analysieren | Analyze failures in chat |
| Nach Dringlichkeit ordnen | ListOrdered   | Im Chat priorisieren       | Prioritize in chat       |

## Texte

- Fehlermeldungen sagen, was passiert ist, und was du tun kannst: „Der Job konnte nicht neu
  eingeplant werden (…). Prüf die Fehlermeldung und versuch es noch mal.“ Steht der erste Teil
  als Titel über einer Meldung (`ErrorState`), kommt der zweite als `description` darunter
  (`QueryFallback` nimmt beide aus `describeError`); der Titel hat nur eine Zeile.
- Booleans heißen „Ja“ und „Nein“ („Yes“ und „No“), nie `true`/`false`.
- Zahlen kommen formatiert in den Katalog (`formatNumber` im Widget); der Plural hängt an der
  Zahl (`countOf` in `plural.ts`), nie an zwei Schlüsseln `…One`/`…Other`.
- Englisch in Sentence case: „Open incidents“, nicht „Open Incidents“.
- Der Server setzt keinen Titel über eine Ansicht: die Überschrift des Widgets nennt sie in
  der Sprache des Hosts. Das gilt für jedes Tool, das eine Ansicht zeigt.
