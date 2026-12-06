import { describe, expect, test } from "vitest"
import { TextOrder } from "../../src/status/text-order.js"

describe("the order of a status's words", () => {
  test("orders text by its code units, equal text alike", () => {
    expect(TextOrder.compare("a", "b")).toBe(-1)
    expect(TextOrder.compare("b", "a")).toBe(1)
    expect(TextOrder.compare("a", "a")).toBe(0)
    expect(TextOrder.compare("Z", "a")).toBe(-1)
  })

  test("orders no tenant before any tenant, then tenants by their ids", () => {
    expect(TextOrder.tenants(undefined, undefined)).toBe(0)
    expect(TextOrder.tenants(undefined, "")).toBe(-1)
    expect(TextOrder.tenants("", undefined)).toBe(1)
    expect(TextOrder.tenants("tenant-a", "tenant-b")).toBe(-1)
    expect(TextOrder.tenants("tenant-b", "tenant-a")).toBe(1)
    expect(TextOrder.tenants("tenant-a", "tenant-a")).toBe(0)
  })
})
