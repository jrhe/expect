import fs from "node:fs/promises";
import path from "node:path";
import { Config, Effect, Layer, Option, Ref, ServiceMap } from "effect";
import { remote } from "webdriverio";
import {
  EXPECT_ANDROID_APP_ENV_NAME,
  EXPECT_ANDROID_DEVICE_ID_ENV_NAME,
  EXPECT_ANDROID_NO_RESET_ENV_NAME,
  EXPECT_APPIUM_URL_ENV_NAME,
  EXPECT_MOBILE_PLATFORM_ENV_NAME,
  MOBILE_SCREENSHOTS_DIR,
  DEFAULT_LOGCAT_LINES,
  DEFAULT_SWIPE_DURATION_MS,
} from "./constants";
import {
  buildAndroidCapabilities,
  runAdb,
  selectAndroidDevice,
  startAppiumServer,
  type AppiumServerHandle,
} from "./android";
import { MobileRefNotFoundError, MobileSessionError } from "./errors";
import { parseAndroidSnapshot } from "./snapshot";
import type {
  AndroidKey,
  AndroidTarget,
  MobileSnapshot,
  SwipeDirection,
  WdioDriver,
} from "./types";

// HACK: get AsyncFunction constructor for dynamic code evaluation in webdriverio tool
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
type WdioElement = ReturnType<WdioDriver["$"]>;

interface MobileSessionData {
  readonly driver: WdioDriver;
  readonly deviceId: string;
  readonly app: string;
  readonly appium: AppiumServerHandle;
  lastSnapshot: MobileSnapshot | undefined;
  screenshotIndex: number;
}

export interface OpenAppResult {
  readonly deviceId: string;
  readonly app: string;
  readonly appiumUrl: string;
  readonly startedAppium: boolean;
}

export interface CoordinatePoint {
  readonly x: number;
  readonly y: number;
}

const endpointToUrl = (appium: AppiumServerHandle): string =>
  `${appium.endpoint.protocol}://${appium.endpoint.hostname}:${appium.endpoint.port}${appium.endpoint.path}`;

const keyCodes: Record<AndroidKey, number> = {
  back: 4,
  home: 3,
  enter: 66,
  recent_apps: 187,
};

const requireTargetFromEnv = Effect.fn("MobileSession.requireTargetFromEnv")(function* (
  overrides: Partial<AndroidTarget>,
) {
  const envApp = yield* Config.option(Config.string(EXPECT_ANDROID_APP_ENV_NAME));
  const envDeviceId = yield* Config.option(Config.string(EXPECT_ANDROID_DEVICE_ID_ENV_NAME));
  const envAppiumUrl = yield* Config.option(Config.string(EXPECT_APPIUM_URL_ENV_NAME));
  const envNoReset = yield* Config.option(Config.string(EXPECT_ANDROID_NO_RESET_ENV_NAME));
  const envPlatform = yield* Config.option(Config.string(EXPECT_MOBILE_PLATFORM_ENV_NAME));

  const platform = Option.getOrUndefined(envPlatform) ?? "android";
  if (platform !== "android") {
    return yield* new MobileSessionError({
      cause: `Unsupported mobile platform "${platform}". V1 supports android.`,
    });
  }

  const app = overrides.app ?? Option.getOrUndefined(envApp);
  if (!app) {
    return yield* new MobileSessionError({
      cause: `No Android APK provided. Pass --app or set ${EXPECT_ANDROID_APP_ENV_NAME}.`,
    });
  }

  return {
    app,
    deviceId: overrides.deviceId ?? Option.getOrUndefined(envDeviceId),
    appiumUrl: overrides.appiumUrl ?? Option.getOrUndefined(envAppiumUrl),
    noReset:
      overrides.noReset ??
      Option.match(envNoReset, { onNone: () => false, onSome: (value) => value === "true" }),
  } satisfies AndroidTarget;
});

const pointerAction = (
  points: Array<{ type: string; duration?: number; x?: number; y?: number; button?: number }>,
) => [
  {
    type: "pointer",
    id: "finger1",
    parameters: { pointerType: "touch" },
    actions: points,
  },
];

export class MobileSession extends ServiceMap.Service<MobileSession>()("@mobile/MobileSession", {
  make: Effect.gen(function* () {
    const sessionRef = yield* Ref.make<MobileSessionData | undefined>(undefined);

    const getSession = Effect.fn("MobileSession.getSession")(function* () {
      const session = yield* Ref.get(sessionRef);
      if (!session) return yield* new MobileSessionError({ cause: "No mobile session open." });
      return session;
    });

    const resolveRef = Effect.fn("MobileSession.resolveRef")(function* (
      session: MobileSessionData,
      refId: string,
    ) {
      const entry = session.lastSnapshot?.refs[refId];
      if (!entry) return yield* new MobileRefNotFoundError({ ref: refId });
      return entry;
    });

    const elementForRef = Effect.fn("MobileSession.elementForRef")(function* (
      session: MobileSessionData,
      refId: string,
    ) {
      const entry = yield* resolveRef(session, refId);
      return yield* Effect.try({
        try: () => session.driver.$(entry.selector),
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
    });

    const openApp = Effect.fn("MobileSession.openApp")(function* (
      targetOverrides: Partial<AndroidTarget> = {},
    ) {
      const existing = yield* Ref.get(sessionRef);
      if (existing) {
        return {
          deviceId: existing.deviceId,
          app: existing.app,
          appiumUrl: endpointToUrl(existing.appium),
          startedAppium: false,
        } satisfies OpenAppResult;
      }

      const target = yield* requireTargetFromEnv(targetOverrides);
      const device = yield* selectAndroidDevice(target.deviceId);
      const appium = yield* startAppiumServer(target.appiumUrl);
      const capabilities = buildAndroidCapabilities({
        app: target.app,
        deviceId: device.id,
        noReset: target.noReset,
      });

      const driver = yield* Effect.tryPromise({
        try: () =>
          remote({
            protocol: appium.endpoint.protocol,
            hostname: appium.endpoint.hostname,
            port: appium.endpoint.port,
            path: appium.endpoint.path,
            capabilities,
            logLevel: "error",
          }),
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      }).pipe(Effect.tapError(() => appium.cleanup));

      yield* Ref.set(sessionRef, {
        driver,
        deviceId: device.id,
        app: path.resolve(target.app),
        appium,
        lastSnapshot: undefined,
        screenshotIndex: 0,
      });

      return {
        deviceId: device.id,
        app: path.resolve(target.app),
        appiumUrl: endpointToUrl(appium),
        startedAppium: appium.owned,
      } satisfies OpenAppResult;
    });

    const snapshot = Effect.fn("MobileSession.snapshot")(function* () {
      const session = yield* getSession();
      const source = yield* Effect.tryPromise({
        try: () => session.driver.getPageSource(),
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
      const result = parseAndroidSnapshot(source);
      session.lastSnapshot = result;
      return result;
    });

    const tap = Effect.fn("MobileSession.tap")(function* (options: {
      ref?: string;
      x?: number;
      y?: number;
    }) {
      const session = yield* getSession();
      if (options.ref) {
        const element = yield* elementForRef(session, options.ref);
        return yield* Effect.tryPromise({
          try: async () => {
            await element.click();
          },
          catch: (cause) =>
            new MobileSessionError({
              cause: cause instanceof Error ? cause.message : String(cause),
            }),
        });
      }

      if (options.x === undefined || options.y === undefined) {
        return yield* new MobileSessionError({ cause: "tap requires either ref or x/y." });
      }

      yield* performTouch(session.driver, [
        { type: "pointerMove", duration: 0, x: Math.round(options.x), y: Math.round(options.y) },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 50 },
        { type: "pointerUp", button: 0 },
      ]);
    });

    const clearAndType = Effect.fn("MobileSession.clearAndType")(function* (options: {
      text: string;
      ref?: string;
      clear?: boolean;
    }) {
      const session = yield* getSession();
      if (!options.ref) {
        return yield* Effect.tryPromise({
          try: () =>
            (session.driver as unknown as { keys: (value: string) => Promise<void> }).keys(
              options.text,
            ),
          catch: (cause) =>
            new MobileSessionError({
              cause: cause instanceof Error ? cause.message : String(cause),
            }),
        });
      }

      const element = yield* elementForRef(session, options.ref);
      return yield* Effect.tryPromise({
        try: async () => {
          if (options.clear) await (element as WdioElement).clearValue();
          await (element as WdioElement).setValue(options.text);
        },
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
    });

    const swipe = Effect.fn("MobileSession.swipe")(function* (options: {
      direction?: SwipeDirection;
      start?: CoordinatePoint;
      end?: CoordinatePoint;
      durationMs?: number;
    }) {
      const session = yield* getSession();
      const duration = options.durationMs ?? DEFAULT_SWIPE_DURATION_MS;
      const points =
        options.start && options.end
          ? { start: options.start, end: options.end }
          : yield* pointsForDirection(session.driver, options.direction ?? "up");

      yield* performTouch(session.driver, [
        {
          type: "pointerMove",
          duration: 0,
          x: Math.round(points.start.x),
          y: Math.round(points.start.y),
        },
        { type: "pointerDown", button: 0 },
        {
          type: "pointerMove",
          duration,
          x: Math.round(points.end.x),
          y: Math.round(points.end.y),
        },
        { type: "pointerUp", button: 0 },
      ]);
    });

    const press = Effect.fn("MobileSession.press")(function* (key: AndroidKey) {
      const session = yield* getSession();
      return yield* Effect.tryPromise({
        try: () =>
          (
            session.driver as unknown as { pressKeyCode: (code: number) => Promise<void> }
          ).pressKeyCode(keyCodes[key]),
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
    });

    const screenshot = Effect.fn("MobileSession.screenshot")(function* () {
      const session = yield* getSession();
      const base64 = yield* Effect.tryPromise({
        try: () => session.driver.takeScreenshot(),
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
      const screenshotPath = path.join(
        MOBILE_SCREENSHOTS_DIR,
        `screenshot-${session.screenshotIndex++}.png`,
      );
      yield* Effect.tryPromise({
        try: async () => {
          await fs.mkdir(MOBILE_SCREENSHOTS_DIR, { recursive: true });
          await fs.writeFile(screenshotPath, Buffer.from(base64, "base64"));
        },
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
      return { base64, screenshotPath };
    });

    const deviceLogs = Effect.fn("MobileSession.deviceLogs")(function* (
      lines = DEFAULT_LOGCAT_LINES,
    ) {
      const session = yield* getSession();
      return yield* runAdb(["-s", session.deviceId, "logcat", "-d", "-t", String(lines)]);
    });

    const execute = Effect.fn("MobileSession.execute")(function* (code: string) {
      const session = yield* getSession();
      const ref = async (refId: string) => {
        const entry = Effect.runSync(resolveRef(session, refId));
        return session.driver.$(entry.selector);
      };
      return yield* Effect.tryPromise({
        try: async () => {
          const userFunction = new AsyncFunction("driver", "ref", code);
          return await userFunction(session.driver, ref);
        },
        catch: (cause) =>
          new MobileSessionError({
            cause: cause instanceof Error ? cause.message : String(cause),
          }),
      });
    });

    const close = Effect.fn("MobileSession.close")(function* () {
      const session = yield* Ref.get(sessionRef);
      if (!session) return undefined;

      yield* Effect.tryPromise({
        try: () => session.driver.deleteSession(),
        catch: () => undefined,
      });
      yield* session.appium.cleanup;
      yield* Ref.set(sessionRef, undefined);
      return { screenshotCount: session.screenshotIndex };
    });

    return {
      openApp,
      snapshot,
      tap,
      typeText: clearAndType,
      swipe,
      press,
      screenshot,
      deviceLogs,
      execute,
      close,
      hasSession: () => Boolean(Ref.getUnsafe(sessionRef)),
      requireRef: (refId: string) =>
        Effect.gen(function* () {
          const session = yield* getSession();
          return yield* resolveRef(session, refId);
        }),
    } as const;
  }),
}) {
  static layer = Layer.effect(this)(this.make);
}

const performTouch = (
  driver: WdioDriver,
  actions: Array<{ type: string; duration?: number; x?: number; y?: number; button?: number }>,
): Effect.Effect<void, MobileSessionError> =>
  Effect.tryPromise({
    try: async () => {
      await driver.performActions(pointerAction(actions));
      await driver.releaseActions();
    },
    catch: (cause) =>
      new MobileSessionError({
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
  });

const pointsForDirection = Effect.fn("MobileSession.pointsForDirection")(function* (
  driver: WdioDriver,
  direction: SwipeDirection,
) {
  const size = yield* Effect.tryPromise({
    try: () => driver.getWindowSize(),
    catch: (cause) =>
      new MobileSessionError({
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
  });
  const centerX = Math.round(size.width / 2);
  const centerY = Math.round(size.height / 2);
  const horizontalDelta = Math.round(size.width * 0.35);
  const verticalDelta = Math.round(size.height * 0.35);
  switch (direction) {
    case "down":
      return {
        start: { x: centerX, y: centerY - verticalDelta },
        end: { x: centerX, y: centerY + verticalDelta },
      };
    case "left":
      return {
        start: { x: centerX + horizontalDelta, y: centerY },
        end: { x: centerX - horizontalDelta, y: centerY },
      };
    case "right":
      return {
        start: { x: centerX - horizontalDelta, y: centerY },
        end: { x: centerX + horizontalDelta, y: centerY },
      };
    case "up":
      return {
        start: { x: centerX, y: centerY + verticalDelta },
        end: { x: centerX, y: centerY - verticalDelta },
      };
  }
});

export const runMobile = <A, E>(
  effect: (session: typeof MobileSession.Service) => Effect.Effect<A, E, never>,
): Promise<A> =>
  Effect.gen(function* () {
    const session = yield* MobileSession;
    return yield* effect(session);
  }).pipe(Effect.provide(MobileSession.layer), Effect.runPromise);
