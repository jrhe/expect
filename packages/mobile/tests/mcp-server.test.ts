import { describe, expect, it } from "vite-plus/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MobileMcpRuntime } from "../src/mcp/runtime";
import { createMobileMcpServer } from "../src/mcp/server";

describe("mobile MCP server", () => {
  it("lists all v1 mobile tools", async () => {
    const { server } = createMobileMcpServer(MobileMcpRuntime);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-client", version: "0.0.1" });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    try {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
        "close",
        "device_logs",
        "open_app",
        "press",
        "screenshot",
        "snapshot",
        "swipe",
        "tap",
        "type",
        "webdriverio",
      ]);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("returns tool handles with handlers", () => {
    const { tools } = createMobileMcpServer(MobileMcpRuntime);
    expect(Object.keys(tools).sort()).toEqual([
      "close",
      "device_logs",
      "open_app",
      "press",
      "screenshot",
      "snapshot",
      "swipe",
      "tap",
      "type",
      "webdriverio",
    ]);
    for (const tool of Object.values(tools)) {
      expect(typeof tool.handler).toBe("function");
    }
  });
});
