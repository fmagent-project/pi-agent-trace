import { appendFileSync, mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

const root = process.env.TRACE_DIR
const filename = process.env.TRACE_FILENAME
let initialized = false
let nextId = 0
let activeId: number | undefined
let responseStatus: number | undefined

function write(row: Record<string, unknown>): void {
  try {
    if (root === undefined || filename === undefined) return
    if (!path.isAbsolute(root)) return
    if (filename === "" || filename.includes("/") || filename.includes("\\")) return

    const file = path.join(root, `${filename}.jsonl`)
    mkdirSync(root, { recursive: true })
    if (!initialized) {
      writeFileSync(file, "")
      initialized = true
    }
    appendFileSync(file, `${JSON.stringify(row)}\n`)
  } catch {
    // Tracing must never interrupt the agent.
  }
}

function row(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : { _body: value }
}

export default function piAgentTrace(pi: ExtensionAPI): void {
  pi.on("before_provider_request", (event) => {
    activeId = ++nextId
    responseStatus = undefined
    write({
      ...row(event.payload),
      _id: activeId,
      _kind: "request",
      _ts: new Date().toISOString(),
    })
  })

  pi.on("after_provider_response", (event) => {
    responseStatus = event.status
  })

  pi.on("message_end", (event) => {
    const message = row(event.message)
    if (message.role !== "assistant" || activeId === undefined) return
    write({
      ...message,
      _id: activeId,
      _kind: "response",
      _ts: new Date().toISOString(),
      ...(responseStatus === undefined ? {} : { _status: responseStatus }),
    })
    activeId = undefined
    responseStatus = undefined
  })
}
