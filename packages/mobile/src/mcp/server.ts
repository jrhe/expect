import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Effect, ManagedRuntime } from "effect";
import { z } from "zod";
import { MobileSession } from "../mobile-session";
import type { AndroidKey, SwipeDirection } from "../types";

const textResult = (text: string) => ({
  content: [{ type: "text" as const, text }],
});

const jsonResult = (value: unknown) => textResult(JSON.stringify(value, null, 2));

const imageResult = (base64: string) => ({
  content: [{ type: "image" as const, data: base64, mimeType: "image/png" }],
});

export const createMobileMcpServer = <E>(
  runtime: ManagedRuntime.ManagedRuntime<MobileSession, E>,
) => {
  const runMcp = <A>(effect: Effect.Effect<A, unknown, MobileSession>) =>
    runtime.runPromise(effect);

  const server = new McpServer({
    name: "expect-mobile",
    version: "0.0.1",
  });

  const openAppTool = server.registerTool(
    "open_app",
    {
      title: "Open Android App",
      description:
        "Launch the configured Android APK on a running adb emulator/device. Call this before any other mobile tool.",
      inputSchema: {
        app: z.string().optional().describe("APK path. Defaults to EXPECT_ANDROID_APP."),
        deviceId: z
          .string()
          .optional()
          .describe(
            "adb device serial. Defaults to EXPECT_ANDROID_DEVICE_ID or the only ready device.",
          ),
        appiumUrl: z
          .string()
          .optional()
          .describe("Existing Appium server URL. Defaults to EXPECT_APPIUM_URL or a local server."),
        noReset: z.boolean().optional().describe("Preserve app state between runs."),
      },
    },
    ({ app, deviceId, appiumUrl, noReset }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          const result = yield* session.openApp({ app, deviceId, appiumUrl, noReset });
          return textResult(
            `Opened ${result.app} on Android device ${result.deviceId} via ${result.appiumUrl}` +
              (result.startedAppium ? " (started Appium)" : ""),
          );
        }).pipe(Effect.withSpan("mobile.tool.open_app")),
      ),
  );

  const snapshotTool = server.registerTool(
    "snapshot",
    {
      title: "Mobile Snapshot",
      description:
        "Return the native Android UI tree with refs. Always call this before interacting by ref.",
      inputSchema: {},
    },
    () =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          return jsonResult(yield* session.snapshot());
        }).pipe(Effect.withSpan("mobile.tool.snapshot")),
      ),
  );

  const tapTool = server.registerTool(
    "tap",
    {
      title: "Tap",
      description: "Tap a native element by snapshot ref, or explicit screen coordinates.",
      inputSchema: {
        ref: z.string().optional().describe("Ref from snapshot, e.g. m1."),
        x: z.number().optional().describe("Screen x coordinate."),
        y: z.number().optional().describe("Screen y coordinate."),
      },
    },
    ({ ref, x, y }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          yield* session.tap({ ref, x, y });
          return textResult(ref ? `Tapped ${ref}` : `Tapped (${x}, ${y})`);
        }).pipe(Effect.withSpan("mobile.tool.tap")),
      ),
  );

  const typeTool = server.registerTool(
    "type",
    {
      title: "Type Text",
      description: "Type text into a focused element, or into an element by snapshot ref.",
      inputSchema: {
        text: z.string().describe("Text to type."),
        ref: z.string().optional().describe("Ref from snapshot, e.g. m1."),
        clear: z.boolean().optional().describe("Clear the target element before typing."),
      },
    },
    ({ text, ref, clear }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          yield* session.typeText({ text, ref, clear });
          return textResult(ref ? `Typed into ${ref}` : "Typed text");
        }).pipe(Effect.withSpan("mobile.tool.type")),
      ),
  );

  const swipeTool = server.registerTool(
    "swipe",
    {
      title: "Swipe",
      description: "Swipe by direction or by explicit start/end coordinates.",
      inputSchema: {
        direction: z.enum(["up", "down", "left", "right"]).optional(),
        startX: z.number().optional(),
        startY: z.number().optional(),
        endX: z.number().optional(),
        endY: z.number().optional(),
        durationMs: z.number().optional(),
      },
    },
    ({ direction, startX, startY, endX, endY, durationMs }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          const hasCoordinates =
            startX !== undefined &&
            startY !== undefined &&
            endX !== undefined &&
            endY !== undefined;
          yield* session.swipe({
            direction: direction as SwipeDirection | undefined,
            start: hasCoordinates ? { x: startX!, y: startY! } : undefined,
            end: hasCoordinates ? { x: endX!, y: endY! } : undefined,
            durationMs,
          });
          return textResult(`Swiped ${direction ?? "by coordinates"}`);
        }).pipe(Effect.withSpan("mobile.tool.swipe")),
      ),
  );

  const pressTool = server.registerTool(
    "press",
    {
      title: "Press Android Key",
      description: "Press an Android system key.",
      inputSchema: {
        key: z.enum(["back", "home", "enter", "recent_apps"]).describe("Android key to press."),
      },
    },
    ({ key }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          yield* session.press(key as AndroidKey);
          return textResult(`Pressed ${key}`);
        }).pipe(Effect.withSpan("mobile.tool.press")),
      ),
  );

  const screenshotTool = server.registerTool(
    "screenshot",
    {
      title: "Mobile Screenshot",
      description: "Capture and save a screenshot from the Android device.",
      inputSchema: {},
    },
    () =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          const result = yield* session.screenshot();
          return {
            ...imageResult(result.base64),
            content: [
              ...imageResult(result.base64).content,
              { type: "text" as const, text: `Screenshot: ${result.screenshotPath}` },
            ],
          };
        }).pipe(Effect.withSpan("mobile.tool.screenshot")),
      ),
  );

  const deviceLogsTool = server.registerTool(
    "device_logs",
    {
      title: "Device Logs",
      description: "Return recent Android logcat output from the active device.",
      inputSchema: {
        lines: z.number().optional().describe("Number of recent logcat lines to return."),
      },
    },
    ({ lines }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          return textResult(yield* session.deviceLogs(lines));
        }).pipe(Effect.withSpan("mobile.tool.device_logs")),
      ),
  );

  const webdriverioTool = server.registerTool(
    "webdriverio",
    {
      title: "Execute WebdriverIO",
      description:
        "Execute advanced WebdriverIO code. Globals: driver, ref(id). Use return to collect JSON data.",
      inputSchema: {
        code: z.string().describe("WebdriverIO code to execute."),
      },
    },
    ({ code }) =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          const result = yield* session.execute(code);
          return result === undefined ? textResult("OK") : jsonResult({ result });
        }).pipe(Effect.withSpan("mobile.tool.webdriverio")),
      ),
  );

  const closeTool = server.registerTool(
    "close",
    {
      title: "Close Mobile Session",
      description: "Close the active Android session and stop any Appium server Expect started.",
      annotations: { destructiveHint: true },
      inputSchema: {},
    },
    () =>
      runMcp(
        Effect.gen(function* () {
          const session = yield* MobileSession;
          const result = yield* session.close();
          if (!result) return textResult("No mobile session open.");
          return textResult(`Mobile session closed. Screenshots: ${result.screenshotCount}`);
        }).pipe(Effect.withSpan("mobile.tool.close")),
      ),
  );

  return {
    server,
    tools: {
      open_app: openAppTool,
      snapshot: snapshotTool,
      tap: tapTool,
      type: typeTool,
      swipe: swipeTool,
      press: pressTool,
      screenshot: screenshotTool,
      device_logs: deviceLogsTool,
      webdriverio: webdriverioTool,
      close: closeTool,
    },
  };
};

export type MobileToolMap = ReturnType<typeof createMobileMcpServer>["tools"];

export const startMobileMcpServer = async <E>(
  runtime: ManagedRuntime.ManagedRuntime<MobileSession, E>,
) => {
  const { server } = createMobileMcpServer(runtime);
  const transport = new StdioServerTransport();
  await server.connect(transport);
};
