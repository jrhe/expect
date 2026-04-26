import { describe, expect, it } from "vite-plus/test";
import { Effect, Exit } from "effect";
import {
  buildAndroidCapabilities,
  parseAppiumUrl,
  selectAndroidDeviceFromList,
} from "../src/android";

describe("parseAppiumUrl", () => {
  it("parses an Appium endpoint with base path", () => {
    expect(parseAppiumUrl("http://127.0.0.1:4723/wd/hub")).toEqual({
      protocol: "http",
      hostname: "127.0.0.1",
      port: 4723,
      path: "/wd/hub",
    });
  });

  it("normalizes the root base path", () => {
    expect(parseAppiumUrl("https://appium.example.com")).toEqual({
      protocol: "https",
      hostname: "appium.example.com",
      port: 443,
      path: "/",
    });
  });
});

describe("buildAndroidCapabilities", () => {
  it("builds UiAutomator2 capabilities for an APK", () => {
    const capabilities = buildAndroidCapabilities({
      app: "./app-debug.apk",
      deviceId: "emulator-5554",
      noReset: true,
    });

    expect(capabilities).toMatchObject({
      platformName: "Android",
      "appium:automationName": "UiAutomator2",
      "appium:udid": "emulator-5554",
      "appium:noReset": true,
      "appium:autoGrantPermissions": true,
    });
    expect(capabilities["appium:app"]).toContain("app-debug.apk");
  });
});

describe("selectAndroidDeviceFromList", () => {
  it("selects the only ready device", async () => {
    const device = await Effect.runPromise(
      selectAndroidDeviceFromList([
        { id: "emulator-5554", state: "device" },
        { id: "emulator-5556", state: "offline" },
      ]),
    );
    expect(device.id).toBe("emulator-5554");
  });

  it("requires --device-id when multiple devices are ready", async () => {
    const exit = await Effect.runPromiseExit(
      selectAndroidDeviceFromList([
        { id: "emulator-5554", state: "device" },
        { id: "emulator-5556", state: "device" },
      ]),
    );
    expect(Exit.isSuccess(exit)).toBe(false);
    if (!Exit.isSuccess(exit)) {
      expect(exit.cause.toString()).toContain("Pass --device-id");
    }
  });

  it("honors a requested device id", async () => {
    const device = await Effect.runPromise(
      selectAndroidDeviceFromList(
        [
          { id: "emulator-5554", state: "device" },
          { id: "emulator-5556", state: "device" },
        ],
        "emulator-5556",
      ),
    );
    expect(device.id).toBe("emulator-5556");
  });
});
