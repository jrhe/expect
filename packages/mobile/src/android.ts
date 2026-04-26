import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import which from "which";
import {
  APPIUM_NEW_COMMAND_TIMEOUT_SECONDS,
  APPIUM_POLL_INTERVAL_MS,
  APPIUM_STARTUP_TIMEOUT_MS,
  DEFAULT_APPIUM_BASE_PATH,
  DEFAULT_APPIUM_HOST,
} from "./constants";
import { AndroidDeviceSelectionError, AndroidToolchainError, AppiumServerError } from "./errors";
import type { AndroidDevice, AndroidTarget, AppiumEndpoint } from "./types";

const execFileAsync = promisify(execFile);

export interface AppiumServerHandle {
  readonly endpoint: AppiumEndpoint;
  readonly cleanup: Effect.Effect<void>;
  readonly owned: boolean;
}

export interface DoctorCheck {
  readonly name: string;
  readonly ok: boolean;
  readonly message: string;
}

const execText = Effect.fn("Mobile.execText")(function* (
  command: string,
  args: readonly string[] = [],
) {
  const { stdout, stderr } = yield* Effect.tryPromise({
    try: () => execFileAsync(command, [...args], { timeout: 10_000 }),
    catch: (cause) =>
      new AndroidToolchainError({
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
  });
  return `${stdout}${stderr}`;
});

const findAdb = (): string | undefined => {
  const sdkRoot = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  if (sdkRoot) {
    const candidate = path.join(sdkRoot, "platform-tools", "adb");
    if (fs.existsSync(candidate)) return candidate;
  }
  return which.sync("adb", { nothrow: true }) ?? undefined;
};

const requireAdb = Effect.fn("Mobile.requireAdb")(function* () {
  const adb = findAdb();
  if (!adb) {
    return yield* new AndroidToolchainError({
      cause:
        "adb was not found. Install Android SDK Platform-Tools and set ANDROID_HOME or ANDROID_SDK_ROOT.",
    });
  }
  return adb;
});

export const runAdb = Effect.fn("Mobile.runAdb")(function* (args: readonly string[]) {
  const adb = yield* requireAdb();
  return yield* execText(adb, args);
});

export const listAndroidDevices = Effect.fn("Mobile.listAndroidDevices")(function* () {
  const output = yield* runAdb(["devices"]);
  const devices: AndroidDevice[] = [];
  for (const line of output.split("\n").slice(1)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [id, state] = trimmed.split(/\s+/);
    if (id && state) devices.push({ id, state });
  }
  return devices;
});

export const selectAndroidDeviceFromList = Effect.fn("Mobile.selectAndroidDeviceFromList")(
  function* (devices: readonly AndroidDevice[], requestedId?: string) {
    const ready = devices.filter((device) => device.state === "device");

    if (requestedId) {
      const found = ready.find((device) => device.id === requestedId);
      if (!found) {
        return yield* new AndroidDeviceSelectionError({
          cause: `Android device ${requestedId} was not found or is not ready. Connected devices: ${
            devices.map((device) => `${device.id} (${device.state})`).join(", ") || "none"
          }`,
        });
      }
      return found;
    }

    if (ready.length === 0) {
      return yield* new AndroidDeviceSelectionError({
        cause:
          "No ready Android emulator/device found. Start an emulator first, then verify it appears in `adb devices`.",
      });
    }

    if (ready.length > 1) {
      return yield* new AndroidDeviceSelectionError({
        cause: `Multiple Android devices are ready (${ready
          .map((device) => device.id)
          .join(", ")}). Pass --device-id to select one.`,
      });
    }

    return ready[0]!;
  },
);

export const selectAndroidDevice = Effect.fn("Mobile.selectAndroidDevice")(function* (
  requestedId?: string,
) {
  const devices = yield* listAndroidDevices();
  return yield* selectAndroidDeviceFromList(devices, requestedId);
});

const normalizeBasePath = (value: string): string => {
  if (!value || value === "/") return DEFAULT_APPIUM_BASE_PATH;
  const withLeadingSlash = value.startsWith("/") ? value : `/${value}`;
  return withLeadingSlash.endsWith("/") && withLeadingSlash.length > 1
    ? withLeadingSlash.slice(0, -1)
    : withLeadingSlash;
};

export const parseAppiumUrl = (raw: string): AppiumEndpoint => {
  const url = new URL(raw);
  const protocol = url.protocol === "https:" ? "https" : "http";
  return {
    protocol,
    hostname: url.hostname || DEFAULT_APPIUM_HOST,
    port: url.port ? Number.parseInt(url.port, 10) : protocol === "https" ? 443 : 80,
    path: normalizeBasePath(url.pathname),
  };
};

const endpointToStatusUrl = (endpoint: AppiumEndpoint): string => {
  const basePath = endpoint.path === "/" ? "" : endpoint.path;
  return `${endpoint.protocol}://${endpoint.hostname}:${endpoint.port}${basePath}/status`;
};

const findFreePort = Effect.fn("Mobile.findFreePort")(function* () {
  return yield* Effect.promise(
    () =>
      new Promise<number>((resolve, reject) => {
        const server = net.createServer();
        server.once("error", reject);
        server.listen(0, DEFAULT_APPIUM_HOST, () => {
          const address = server.address();
          const port = typeof address === "object" && address ? address.port : undefined;
          server.close(() => {
            if (port) resolve(port);
            else reject(new Error("No port assigned"));
          });
        });
      }),
  );
});

const isAppiumRunning = Effect.fn("Mobile.isAppiumRunning")(function* (endpoint: AppiumEndpoint) {
  return yield* Effect.promise(async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2_000);
    try {
      const response = await fetch(endpointToStatusUrl(endpoint), { signal: controller.signal });
      clearTimeout(timeout);
      return response.ok;
    } catch {
      clearTimeout(timeout);
      return false;
    }
  });
});

const requireAppiumBinary = Effect.fn("Mobile.requireAppiumBinary")(function* () {
  const appium = which.sync("appium", { nothrow: true });
  if (!appium) {
    return yield* new AppiumServerError({
      cause:
        "Appium was not found on PATH. Install it and the UiAutomator2 driver, then run `expect mobile doctor`.",
    });
  }
  return appium;
});

export const startAppiumServer = Effect.fn("Mobile.startAppiumServer")(function* (
  appiumUrl?: string,
) {
  if (appiumUrl) {
    const endpoint = parseAppiumUrl(appiumUrl);
    const running = yield* isAppiumRunning(endpoint);
    if (!running) {
      return yield* new AppiumServerError({
        cause: `No Appium server responded at ${endpointToStatusUrl(endpoint)}.`,
      });
    }
    return {
      endpoint,
      cleanup: Effect.void,
      owned: false,
    } satisfies AppiumServerHandle;
  }

  const appium = yield* requireAppiumBinary();
  const port = yield* findFreePort();
  const endpoint: AppiumEndpoint = {
    protocol: "http",
    hostname: DEFAULT_APPIUM_HOST,
    port,
    path: DEFAULT_APPIUM_BASE_PATH,
  };

  const child = spawn(
    appium,
    [
      "server",
      "--address",
      endpoint.hostname,
      "--port",
      String(endpoint.port),
      "--base-path",
      endpoint.path,
      "--use-drivers",
      "uiautomator2",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  const deadline = Date.now() + APPIUM_STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const running = yield* isAppiumRunning(endpoint);
    if (running) {
      yield* Effect.logInfo("Appium server started", { port });
      return {
        endpoint,
        cleanup: killAppiumProcess(child),
        owned: true,
      } satisfies AppiumServerHandle;
    }
    if (child.exitCode !== null) {
      return yield* new AppiumServerError({
        cause: `Appium exited before becoming ready (exit code ${child.exitCode}). Run \`expect mobile doctor\` for setup details.`,
      });
    }
    yield* Effect.sleep(`${APPIUM_POLL_INTERVAL_MS} millis`);
  }

  child.kill();
  return yield* new AppiumServerError({
    cause: `Timed out waiting for Appium server after ${APPIUM_STARTUP_TIMEOUT_MS}ms.`,
  });
});

const killAppiumProcess = (child: ChildProcess): Effect.Effect<void> =>
  Effect.sync(() => {
    if (child.exitCode === null) child.kill();
  });

export const buildAndroidCapabilities = (target: AndroidTarget & { deviceId: string }) => ({
  platformName: "Android",
  "appium:automationName": "UiAutomator2",
  "appium:app": path.resolve(target.app),
  "appium:udid": target.deviceId,
  "appium:noReset": target.noReset ?? false,
  "appium:autoGrantPermissions": true,
  "appium:newCommandTimeout": APPIUM_NEW_COMMAND_TIMEOUT_SECONDS,
});

export const runAndroidDoctor = Effect.fn("Mobile.runAndroidDoctor")(function* () {
  const checks: DoctorCheck[] = [];
  const sdkRoot = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  checks.push({
    name: "Android SDK",
    ok: Boolean(sdkRoot),
    message: sdkRoot
      ? `Found ${process.env.ANDROID_HOME ? "ANDROID_HOME" : "ANDROID_SDK_ROOT"}=${sdkRoot}`
      : "Set ANDROID_HOME or ANDROID_SDK_ROOT to your Android SDK directory.",
  });

  checks.push({
    name: "JAVA_HOME",
    ok: Boolean(process.env.JAVA_HOME),
    message: process.env.JAVA_HOME
      ? `Found JAVA_HOME=${process.env.JAVA_HOME}`
      : "Set JAVA_HOME to a JDK installation.",
  });

  const adb = findAdb();
  checks.push({
    name: "adb",
    ok: Boolean(adb),
    message: adb ? `Found adb at ${adb}` : "Install Android SDK Platform-Tools.",
  });

  if (adb) {
    const devices = yield* listAndroidDevices().pipe(
      Effect.catch(() => Effect.succeed([] as AndroidDevice[])),
    );
    const ready = devices.filter((device) => device.state === "device");
    checks.push({
      name: "adb devices",
      ok: ready.length > 0,
      message:
        ready.length > 0
          ? `Ready devices: ${ready.map((device) => device.id).join(", ")}`
          : "No ready devices. Start an emulator and confirm it appears in `adb devices`.",
    });
  }

  const appium = which.sync("appium", { nothrow: true });
  checks.push({
    name: "Appium",
    ok: Boolean(appium),
    message: appium ? `Found Appium at ${appium}` : "Install Appium: npm install -g appium",
  });

  if (appium) {
    const driverList = yield* execText(appium, ["driver", "list", "--installed"]).pipe(
      Effect.catch(() => Effect.succeed("")),
    );
    checks.push({
      name: "UiAutomator2 driver",
      ok: driverList.toLowerCase().includes("uiautomator2"),
      message: driverList.toLowerCase().includes("uiautomator2")
        ? "UiAutomator2 driver is installed."
        : "Install it with: appium driver install uiautomator2",
    });
  }

  return checks;
});
