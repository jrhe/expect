# Native Mobile Android Runtime Handoff

## Status

This branch adds the first native mobile runtime for Expect. The work lives on:

- Fork: `jrhe/expect`
- Branch: `codex/native-mobile-android`
- Checkpoint commit: `acee6763 Add Android native mobile runtime`
- Upstream base: `millionco/expect@main` at `39e97500725783490136a8fc7040e6e4dbaafa44`

The implementation is intentionally Android-first. iOS, WebView DOM inspection, package/activity-only launch, and cloud device grids are deferred.

## Goal

Allow Expect to test native Android apps by stimulating a running Android emulator/device directly, while reusing the existing Expect CLI, supervisor, agent, prompt, MCP, and artifact/reporting architecture.

Primary command shape:

```bash
expect tui --platform android --app ./app-debug.apk -m "test login flow" -y
```

V1 assumptions:

- Android only.
- User starts the emulator first.
- APK path is required.
- Expect starts a local Appium server unless `--appium-url` is provided.
- Native UI tree refs are preferred over coordinates.
- WebView context support is out of scope.

## Architecture

```mermaid
flowchart TD
  CLI["expect CLI"] --> Platform{"--platform android?"}
  Platform -->|no| Browser["browser runtime MCP"]
  Platform -->|yes| MobileTarget["mobileTarget: app, deviceId, appiumUrl, noReset"]
  MobileTarget --> Supervisor["supervisor executor"]
  Supervisor --> Prompt["mobile execution prompt"]
  Supervisor --> Agent["ACP client"]
  Agent --> MobileMcp["mobile MCP server"]
  MobileMcp --> MobileSession["@expect/mobile MobileSession"]
  MobileSession --> WebdriverIO["WebdriverIO remote()"]
  WebdriverIO --> Appium["Appium UiAutomator2"]
  Appium --> Device["Android emulator/device via adb"]
```

Mobile is not a forked product. It is a sibling runtime inside the same monorepo:

- Browser mode continues to use `@expect/browser`.
- Android mode uses `@expect/mobile`.
- The CLI selects the runtime from `--platform android`.
- The supervisor selects a mobile-specific system prompt.
- The ACP client registers the `mobile` MCP server instead of `browser`.

## Implemented Surface

### CLI

- `expect tui --platform android`
- `--app <apk-path>`
- `--device-id <adb-serial>`
- `--appium-url <url>`
- `--no-reset`
- `expect mobile doctor`

### MCP Tools

- `open_app`
- `snapshot`
- `tap`
- `type`
- `swipe`
- `press`
- `screenshot`
- `device_logs`
- `webdriverio`
- `close`

### Package

New workspace package:

```text
packages/mobile
```

Important files:

- `packages/mobile/src/android.ts`: adb selection, Appium startup, doctor checks, capabilities.
- `packages/mobile/src/mobile-session.ts`: WebdriverIO/Appium session lifecycle and tool behavior.
- `packages/mobile/src/snapshot.ts`: UiAutomator2 XML parser and ref generation.
- `packages/mobile/src/mcp/server.ts`: MCP tool registration.
- `packages/mobile/tests/android-emulator.integration.test.ts`: opt-in real emulator test.

## Snapshot Behavior

The `snapshot` tool parses Appium page source with `fast-xml-parser`.

Refs are generated for visible nodes that are named, clickable, or focusable. Selector priority is:

1. Accessibility id from `content-desc`, e.g. `~login-button`
2. Resource id, e.g. `id=com.example:id/login`
3. Android UiSelector by text, e.g. `android=new UiSelector().text("Continue")`
4. XPath fallback using bounds/class

The tree shows stable refs plus observable state. For example:

```text
- button "tap-button" [ref=m4] [bounds=[48,1368][1232,1512]] [text="TAP ME"]
```

Two real-emulator fixes are already included:

- Appium driver list output is read from stdout and stderr because Appium prints installed drivers on stderr.
- UiAutomator2 class-named XML tags, such as `<android.widget.Button>`, are traversed instead of only `<node>` tags.

## Local Setup On A New Machine

Clone and check out the branch:

```bash
git clone git@github.com:jrhe/expect.git
cd expect
git checkout codex/native-mobile-android
pnpm install
```

Install Android dependencies:

```bash
# Android Studio is the easiest way to install SDK, emulator, platform-tools, and a JDK.
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$JAVA_HOME/bin:$PATH"
```

Install Appium:

```bash
npm install -g appium
appium driver install uiautomator2
```

Start an emulator:

```bash
emulator -list-avds
emulator -avd <AVD_NAME>
adb devices -l
```

Validate setup:

```bash
pnpm --filter expect-cli build
node apps/cli/dist/index.js mobile doctor
```

Run a native app test:

```bash
pnpm --filter expect-cli build
node apps/cli/dist/index.js tui --platform android --app /path/to/app-debug.apk --device-id emulator-5554 -m "smoke test the app" -y
```

## Test Commands

Default verification:

```bash
pnpm format:check
pnpm typecheck
pnpm lint
pnpm --filter @expect/mobile test
pnpm --filter expect-cli test -- mobile-commands.test.ts mcp-subcommand.test.ts
pnpm --filter @expect/shared exec vp test run tests/prompts.test.ts
pnpm --filter expect-cli build
```

Opt-in emulator integration:

```bash
EXPECT_ANDROID_INTEGRATION=1 \
EXPECT_ANDROID_APK=/path/to/app-debug.apk \
EXPECT_ANDROID_DEVICE_ID=emulator-5554 \
pnpm --filter @expect/mobile test -- android-emulator.integration.test.ts
```

Optional assertions for a known smoke app:

```bash
EXPECT_ANDROID_TAP_TEXT=tap-button \
EXPECT_ANDROID_EXPECT_TEXT_AFTER_TAP="Taps: 1"
```

## Verified Evidence So Far

The branch was tested against a real Android emulator named `Pixel_10_Pro`, adb serial `emulator-5554`, with a temporary smoke APK.

The live path passed:

1. `open_app` started Appium and launched the APK.
2. `snapshot` returned native refs.
3. `tap` by ref clicked a native Android button.
4. A fresh `snapshot` verified text changed from `Taps: 0` to `Taps: 1`.
5. `screenshot` saved a PNG artifact.
6. `device_logs` returned logcat output.
7. `close` ended the session and stopped owned Appium.

## Development Notes

- Do not assume `adb` is on `PATH`; `ANDROID_HOME`/`ANDROID_SDK_ROOT` is supported.
- The emulator must be ready in `adb devices` before a run.
- Multiple ready devices require `--device-id`.
- `expect mobile doctor` intentionally reports setup problems and does not silently install Appium drivers.
- Coordinates are available as an escape hatch, but the agent prompt instructs refs first.
- The `webdriverio` tool is intentionally an escape hatch for advanced/debug use.

## Related Planning Docs

- `tasks/prd-native-mobile-device-support.md`
- `tasks/native-mobile-todo.md`
