import assert from "node:assert/strict"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

test("writes complete request and response rows", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "pi-agent-trace-"))
  process.env.TRACE_DIR = root
  process.env.TRACE_FILENAME = "agent-test"

  const handlers = new Map<string, (event: any) => void>()
  const pi = {
    on(name: string, handler: (event: any) => void) {
      handlers.set(name, handler)
    },
  } as unknown as ExtensionAPI

  const { default: extension } = await import(`../index.ts?test=${Date.now()}`)
  extension(pi)

  const systemPrompt = "s".repeat(9001)
  handlers.get("before_provider_request")?.({
    payload: {
      model: "test-model",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: "hello" },
      ],
      tools: [{ type: "function", function: { name: "read", parameters: { type: "object" } } }],
    },
  })
  handlers.get("after_provider_response")?.({ status: 200, headers: {} })
  handlers.get("message_end")?.({ message: { role: "assistant", content: [{ type: "text", text: "world" }] } })

  const rows = readFileSync(path.join(root, "agent-test.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))

  assert.equal(rows.length, 2)
  assert.equal(rows[0]._kind, "request")
  assert.equal(rows[0].messages[0].content, systemPrompt)
  assert.deepEqual(rows[0].tools[0].function.parameters, { type: "object" })
  assert.equal(rows[1]._kind, "response")
  assert.equal(rows[1]._id, rows[0]._id)
  assert.equal(rows[1]._status, 200)
  assert.equal(rows[1].content[0].text, "world")
})

test("does nothing without a valid output path", async () => {
  process.env.TRACE_DIR = "relative"
  process.env.TRACE_FILENAME = "bad/name"
  const handlers = new Map<string, (event: any) => void>()
  const pi = { on: (name: string, handler: (event: any) => void) => handlers.set(name, handler) } as unknown as ExtensionAPI
  const { default: extension } = await import(`../index.ts?invalid=${Date.now()}`)
  extension(pi)
  assert.doesNotThrow(() => handlers.get("before_provider_request")?.({ payload: { model: "test" } }))
})
