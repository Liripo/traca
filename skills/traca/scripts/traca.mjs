import { createInterface } from "node:readline"
import { tools, call } from "./tools.mjs"

const versions = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"]
function fail(code, message) {
  return { error: { code, message } }
}
async function dispatch(message) {
  const { method, params } = message
  if (method === "initialize") {
    const version = params?.protocolVersion
    return {
      result: {
        protocolVersion: versions.includes(version) ? version : versions[0],
        capabilities: { tools: {} },
        serverInfo: { name: "traca", version: "0.1.0" },
      },
    }
  }
  if (method === "ping") return { result: {} }
  if (method === "tools/list") return { result: { tools } }
  if (method !== "tools/call") return fail(-32601, "Method not found")
  if (!tools.some((t) => t.name === params?.name)) return fail(-32602, "Unknown tool")
  try {
    const data = await call(params.name, params.arguments)
    return {
      result: { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data },
    }
  } catch (error) {
    return {
      result: {
        isError: true,
        content: [
          {
            type: "text",
            text:
              error instanceof Error && !error.message.includes("http")
                ? error.message
                : "OpenAlex network error",
          },
        ],
      },
    }
  }
}

// With no arguments the same read-only tools serve MCP over stdio.
const [command, input] = process.argv.slice(2)
if (command) {
  if (command === "--help") {
    console.log(
      JSON.stringify(
        tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        null,
        2,
      ),
    )
  } else {
    try {
      const raw = input ?? (await import("node:fs")).readFileSync(0, "utf8")
      const result = await call("traca_" + command, JSON.parse(raw))
      console.log(JSON.stringify(result, null, 2))
    } catch (err) {
      const detail = err instanceof SyntaxError ? "Expected JSON input" : err.message
      console.error(detail.includes("http") ? "OpenAlex network error" : detail)
      process.exitCode = 1
    }
  }
} else {
  // stdio carries one JSON-RPC message per line. Keep stdout protocol-only.
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let request
    try {
      request = JSON.parse(line)
    } catch {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: null, ...fail(-32700, "Parse error") }))
      continue
    }
    if (request?.jsonrpc !== "2.0" || typeof request.method !== "string") {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: null, ...fail(-32600, "Invalid request") }))
      continue
    }
    if (!Object.hasOwn(request, "id")) continue
    const reply = await dispatch(request)
    console.log(JSON.stringify({ jsonrpc: "2.0", id: request.id, ...reply }))
  }
}
