import fs from "node:fs/promises";
import { describe, expect, it } from "vite-plus/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MobileMcpRuntime } from "../src/mcp/runtime";
import { createMobileMcpServer } from "../src/mcp/server";
import type { MobileRefEntry, MobileSnapshot } from "../src/types";

const integrationEnabled = process.env.EXPECT_ANDROID_INTEGRATION === "1";
const androidApp = process.env.EXPECT_ANDROID_APK ?? process.env.EXPECT_ANDROID_APP;

const textOf = (result: { content?: Array<{ type: string; text?: string }> }) =>
  result.content
    ?.filter((item) => item.type === "text")
    .map((item) => item.text ?? "")
    .join("\n") ?? "";

const findTapRef = (snapshot: MobileSnapshot): string | undefined => {
  const preferredText = process.env.EXPECT_ANDROID_TAP_TEXT;
  const entries = Object.entries(snapshot.refs);

  if (preferredText) {
    const match = entries.find(([, entry]) =>
      [entry.name, entry.text, entry.contentDescription].some((value) => value === preferredText),
    );
    if (match) return match[0];
  }

  return (
    entries.find(([, entry]) => entry.role === "button" && entry.bounds)?.[0] ??
    entries.find(([, entry]) => entry.bounds)?.[0]
  );
};

const expectScreenshotPath = async (text: string) => {
  const match = text.match(/Screenshot: (.+\.png)/);
  expect(match?.[1]).toBeTruthy();
  const stats = await fs.stat(match![1]!);
  expect(stats.size).toBeGreaterThan(0);
};

describe.skipIf(!integrationEnabled || !androidApp)("Android emulator integration", () => {
  it("drives a native APK through the mobile MCP tools", { timeout: 180_000 }, async () => {
    const { server } = createMobileMcpServer(MobileMcpRuntime);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "expect-mobile-integration", version: "0.0.1" });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const callTool = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args }, undefined, {
        timeout: 180_000,
      });
      const text = textOf(result);
      expect(result.isError, text).not.toBe(true);
      return text;
    };

    try {
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toContain("open_app");

      const openText = await callTool("open_app", {
        app: androidApp,
        deviceId: process.env.EXPECT_ANDROID_DEVICE_ID,
        appiumUrl: process.env.EXPECT_APPIUM_URL,
        noReset: process.env.EXPECT_ANDROID_NO_RESET === "true",
      });
      expect(openText).toContain("Opened");

      const firstSnapshot = JSON.parse(await callTool("snapshot")) as MobileSnapshot;
      expect(firstSnapshot.stats.nodeCount).toBeGreaterThan(0);
      expect(firstSnapshot.stats.refCount).toBeGreaterThan(0);

      const tapRef = findTapRef(firstSnapshot);
      expect(tapRef, firstSnapshot.tree).toBeTruthy();
      expect(firstSnapshot.refs[tapRef!] as MobileRefEntry).toHaveProperty("selector");

      await callTool("tap", { ref: tapRef });

      const secondSnapshot = JSON.parse(await callTool("snapshot")) as MobileSnapshot;
      expect(secondSnapshot.stats.nodeCount).toBeGreaterThan(0);

      const expectedText = process.env.EXPECT_ANDROID_EXPECT_TEXT_AFTER_TAP;
      if (expectedText) expect(secondSnapshot.tree).toContain(expectedText);

      await expectScreenshotPath(await callTool("screenshot"));
      expect(await callTool("device_logs", { lines: 20 })).toEqual(expect.any(String));
    } finally {
      await callTool("close").catch(() => undefined);
      await client.close();
      await server.close();
    }
  });
});
