import { describe, expect, test } from "vitest"
import { ElementNames } from "../../src/builder/index.js"

describe("the names of a diagram's elements", () => {
  test("are read by id from any prefix, whatever the attribute order, references resolved", () => {
    const names = ElementNames.of(`<bpmn:definitions><bpmn:process id="p" name="Order">
      <bpmn:userTask id="Activity_Approve" name="Approve each" />
      <task name="A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;" id="T1"/>
      <task id="T2" name="Two&#10;lines,   one   space" />
    </bpmn:process></bpmn:definitions>`)
    expect(Object.fromEntries(names)).toEqual({
      p: "Order",
      Activity_Approve: "Approve each",
      T1: `A & B <C> "D" 'E'`,
      T2: "Two lines, one space",
    })
  })

  test("skip an unnamed element or a blank name and keep the first name of an id", () => {
    const names = ElementNames.of(
      '<task id="a"/><task id="b" name=" &#10; "/><task id="c" name="One"/><task id="c" name="Two"/>',
    )
    expect([...names.entries()]).toEqual([["c", "One"]])
  })

  test("resolve the decimal and hex references the Camunda Modeler writes, as pulse-ui's reader", () => {
    const names = ElementNames.of(`<task id="d" name="Prüfen &#38; Freigeben" />
      <task id="q" name="&#34;A&#34; &#60;B&#62; &#39;C&#39;" />
      <task id="h" name="Rechnung&#10;prüfen &#x26; &#X42;uchen &AMP; mehr" />`)
    expect(Object.fromEntries(names)).toEqual({
      d: "Prüfen & Freigeben",
      q: `"A" <B> 'C'`,
      h: "Rechnung prüfen & Buchen & mehr",
    })
  })

  test("leave a reference they do not know or past Unicode as written, and read nothing of text that is no diagram", () => {
    expect(ElementNames.of('<task id="r" name="&copy; &#1114112;"/>').get("r")).toBe(
      "&copy; &#1114112;",
    )
    expect(ElementNames.of("").size).toBe(0)
    expect(ElementNames.of("not xml < at all >").size).toBe(0)
  })

  test("read a tag up to the next one, so text of open tags without an end takes linear time", () => {
    const started = Date.now()
    expect(ElementNames.of("<-\t".repeat(50_000)).size).toBe(0)
    expect(Date.now() - started).toBeLessThan(1000)
    expect(ElementNames.of('<task id="a" name="A" <task id="b" name="B"/>').get("b")).toBe("B")
  })
})
