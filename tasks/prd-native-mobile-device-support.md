# PRD: Native Mobile Device Support For Expect

## Introduction

Expect currently validates web applications through a browser runtime. The next product direction is to let Expect validate native mobile applications by stimulating a real or simulated device directly. The first milestone is Android emulator support for APKs, using Appium as the automation server/driver layer and WebdriverIO as the TypeScript client.

This feature should feel like a natural extension of Expect, not a separate product. Users should be able to keep using the Expect CLI and agent workflow, while choosing a mobile runtime when they provide `--platform android`.

## Goals

- Add a native Android runtime that works with already-running adb emulators.
- Reuse Expect's CLI, supervisor, agent, prompt, MCP, and artifact patterns.
- Give the agent a native UI tree with refs so it can prefer semantic interactions over coordinates.
- Make local setup diagnosable with `expect mobile doctor`.
- Keep WebView DOM inspection, iOS, and cloud device labs out of the first milestone.
- Provide enough tests and documentation for another developer to continue the work.

## User Stories

### US-001: Run Expect Against An Android APK

**Description:** As a developer, I want to run Expect against a native Android APK so that the agent can test the app on a real emulator.

**Acceptance Criteria:**

- [ ] `expect tui --platform android --app ./app-debug.apk -m "test login flow" -y` starts a mobile run.
- [ ] APK path is required for Android V1.
- [ ] The emulator must already be visible in `adb devices`.
- [ ] Expect auto-selects the only ready device or requires `--device-id` when multiple devices are ready.
- [ ] Typecheck, lint, and targeted CLI tests pass.

### US-002: Provide Native Mobile MCP Tools

**Description:** As an agent, I want mobile-specific MCP tools so that I can inspect and stimulate a native Android app without browser assumptions.

**Acceptance Criteria:**

- [ ] `mobile` MCP server exposes `open_app`, `snapshot`, `tap`, `type`, `swipe`, `press`, `screenshot`, `device_logs`, `webdriverio`, and `close`.
- [ ] `open_app` starts a WebdriverIO/Appium session.
- [ ] `snapshot` returns a parsed native tree with refs.
- [ ] `tap` and `type` support refs first and coordinates/focus as fallback.
- [ ] `close` ends the WebdriverIO session and stops any Appium process Expect started.
- [ ] MCP server tests cover the listed tools.

### US-003: Generate Useful Native UI Snapshots

**Description:** As an agent, I want native snapshots with refs and selectors so that I can interact with stable targets instead of guessing coordinates.

**Acceptance Criteria:**

- [ ] XML is parsed with a real XML parser.
- [ ] UiAutomator2 class-named tags such as `<android.widget.Button>` are traversed.
- [ ] Refs are generated for named, clickable, or focusable nodes.
- [ ] Selector priority is accessibility id, resource id, Android UiSelector text, XPath fallback.
- [ ] Tree output includes visible text when it differs from `content-desc`.
- [ ] Unit tests cover selector priority and class-named XML tags.

### US-004: Diagnose Android Setup

**Description:** As a developer, I want a doctor command so that I can see what is missing before running a test.

**Acceptance Criteria:**

- [ ] `expect mobile doctor` checks Android SDK env vars, Java, adb, ready devices, Appium, and UiAutomator2.
- [ ] Appium driver detection works when Appium prints driver list output on stderr.
- [ ] Missing items include actionable installation guidance.
- [ ] CLI tests cover command availability.

### US-005: Use A Mobile-Specific Agent Prompt

**Description:** As a developer, I want the agent prompt to match native mobile behavior so that it does not try to use browser concepts.

**Acceptance Criteria:**

- [ ] Mobile prompt tells the agent to call `open_app` first.
- [ ] Mobile prompt requires `snapshot` before acting.
- [ ] Mobile prompt prefers refs over coordinates.
- [ ] Mobile prompt tells the agent to verify after every action.
- [ ] Mobile prompt tells the agent to call `close` before `RUN_COMPLETED`.
- [ ] Prompt tests verify browser-only concepts are absent in mobile mode.

### US-006: Keep The Real Emulator Path Reproducible

**Description:** As a maintainer, I want an opt-in integration test so that real Appium/Android behavior can be checked without forcing every CI run to install Android.

**Acceptance Criteria:**

- [ ] Default mobile tests skip the emulator integration test.
- [ ] `EXPECT_ANDROID_INTEGRATION=1 EXPECT_ANDROID_APK=... EXPECT_ANDROID_DEVICE_ID=... pnpm --filter @expect/mobile test -- android-emulator.integration.test.ts` runs the real path.
- [ ] Test exercises `open_app`, `snapshot`, `tap`, `snapshot`, `screenshot`, `device_logs`, and `close`.
- [ ] Optional env vars allow asserting a known post-tap text.

## Functional Requirements

- FR-1: Add `@expect/mobile` as an internal workspace package.
- FR-2: Add Android target options to the CLI: `--platform android`, `--app`, `--device-id`, `--appium-url`, `--no-reset`.
- FR-3: Add `expect mobile doctor`.
- FR-4: Add a mobile MCP server entrypoint to the CLI build.
- FR-5: Extend supervisor execution options with a mobile target.
- FR-6: Extend the ACP client to choose `browser` or `mobile` MCP registration.
- FR-7: Add a mobile execution prompt without Playwright, DOM, CSS, ARIA, console, network, performance, or accessibility-audit assumptions.
- FR-8: Build Android capabilities for Appium UiAutomator2.
- FR-9: Start a local Appium server when `--appium-url` is not provided.
- FR-10: Store screenshots in Expect artifact locations so reporting can build on them.

## Non-Goals

- No iOS/XCUITest support in this milestone.
- No WebView context switching or WebView DOM testing in this milestone.
- No cloud device farm integration.
- No package/activity-only launch yet.
- No automatic Appium or UiAutomator2 driver installation during a test run.
- No replacement of the existing browser runtime.

## Technical Considerations

- Appium and WebdriverIO are open source and are the best fit for direct native stimulation across Android and later iOS.
- Appium should remain the driver/server boundary. Expect should own prompts, MCP tools, artifacts, and reporting.
- `@expect/mobile` should stay internal until the API surface stabilizes.
- The mobile MCP server should use the same MCP shape as browser mode, but the tools and prompt must remain mobile-specific.
- Snapshot parsing should stay parser-based, not string-scraped.
- The first real-app testing pass will likely expose permission dialog, keyboard, launch timing, and selector quality issues.

## Success Metrics

- A developer can run `expect mobile doctor` and understand what to install or start.
- A developer can run one command against a debug APK on a running emulator.
- The agent can complete simple native flows without coordinate-only interaction.
- The default test suite remains runnable without Android installed.
- The opt-in emulator integration test passes on a properly configured Android machine.

## Open Questions

- Should `@expect/mobile` be published as a public package later, or remain an internal workspace package?
- Should mobile artifacts be displayed differently from browser artifacts in reports?
- What is the right first real app to use as an ongoing manual/regression target?
- Should Appium dependency installation be documented only, or should Expect provide a guided setup command later?
- How should future WebView support be exposed without weakening the native-first prompt?
