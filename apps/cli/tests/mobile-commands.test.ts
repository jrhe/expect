import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vite-plus/test";

const CLI_BIN = path.resolve(__dirname, "../dist/index.js");
const MOBILE_MCP_BIN = path.resolve(__dirname, "../dist/mobile-mcp.js");

const runCli = (args: string[]): string =>
  execFileSync(process.execPath, [CLI_BIN, ...args], {
    encoding: "utf8",
    timeout: 10_000,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, EXPECT_NO_VERSION_CHECK: "1" },
  });

describe("mobile CLI commands", () => {
  it("mobile-mcp.js exists in dist", () => {
    expect(fs.existsSync(MOBILE_MCP_BIN)).toBe(true);
  });

  it("tui exposes Android mobile options", () => {
    const helpOutput = runCli(["tui", "--help"]);
    expect(helpOutput).toContain("--platform");
    expect(helpOutput).toContain("--app");
    expect(helpOutput).toContain("--device-id");
    expect(helpOutput).toContain("--appium-url");
    expect(helpOutput).toContain("--no-reset");
  }, 15_000);

  it("mobile doctor appears in help", () => {
    const helpOutput = runCli(["mobile", "--help"]);
    expect(helpOutput).toContain("doctor");
    expect(helpOutput).toContain("native mobile device utilities");
  }, 15_000);

  it("requires an APK path for Android runs", () => {
    let output = "";
    try {
      runCli(["tui", "--platform", "android", "-m", "test login"]);
    } catch (error) {
      output = String((error as { stdout?: Buffer; stderr?: Buffer }).stderr ?? "");
      output += String((error as { stdout?: Buffer; stderr?: Buffer }).stdout ?? "");
    }
    expect(output).toContain("--app <apk-path> is required");
  }, 15_000);
});
