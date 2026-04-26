# Native Mobile Android Todo

## Current Checkpoint

- [x] Create branch `codex/native-mobile-android`.
- [x] Create fork `jrhe/expect`.
- [x] Push branch to `jrhe/codex/native-mobile-android`.
- [x] Add internal package `@expect/mobile`.
- [x] Add Android/Appium/WebdriverIO session support.
- [x] Add mobile MCP tools.
- [x] Add mobile CLI flags and `expect mobile doctor`.
- [x] Add mobile prompt and MCP server selection.
- [x] Add unit and CLI tests.
- [x] Add opt-in emulator integration test.
- [x] Test the real emulator path with a smoke APK.
- [x] Commit checkpoint `acee6763 Add Android native mobile runtime`.

## Pick Up On Another Machine

1. Clone the fork and branch.

   ```bash
   git clone git@github.com:jrhe/expect.git
   cd expect
   git checkout codex/native-mobile-android
   pnpm install
   ```

2. Install Android Studio, create an Android emulator, and set env vars.

   ```bash
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export ANDROID_SDK_ROOT="$ANDROID_HOME"
   export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
   export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$JAVA_HOME/bin:$PATH"
   ```

3. Install Appium.

   ```bash
   npm install -g appium
   appium driver install uiautomator2
   ```

4. Start an emulator and validate.

   ```bash
   emulator -list-avds
   emulator -avd <AVD_NAME>
   adb devices -l
   pnpm --filter expect-cli build
   node apps/cli/dist/index.js mobile doctor
   ```

5. Run tests.

   ```bash
   pnpm format:check
   pnpm typecheck
   pnpm lint
   pnpm --filter @expect/mobile test
   ```

## Next Implementation Tasks

### 1. Test Against A Real App APK

- [ ] Choose the first real APK target.
- [ ] Start emulator and run `expect mobile doctor`.
- [ ] Run:

  ```bash
  node apps/cli/dist/index.js tui --platform android --app /path/to/app.apk --device-id emulator-5554 -m "smoke test the app" -y
  ```

- [ ] Record any blockers in this file.
- [ ] Fix launch timing issues.
- [ ] Fix permission dialog handling issues.
- [ ] Fix keyboard/text-entry issues.
- [ ] Fix selector/ref quality issues.
- [ ] Confirm screenshots and log artifacts are useful.

### 2. Improve Setup UX

- [ ] Add `expect mobile list-devices`.
- [ ] Consider `expect mobile doctor --json`.
- [ ] Improve Appium startup failure messages.
- [ ] Improve APK install failure messages.
- [ ] Document macOS Android Studio JDK path.
- [ ] Document Linux setup once tested.

### 3. Strengthen Mobile Artifacts And Reporting

- [ ] Confirm screenshot artifacts are attached to the same event model expected by reports.
- [ ] Add structured mobile events for `open_app`, `snapshot`, interactions, screenshots, and logs if needed.
- [ ] Decide whether logcat output should be persisted as a file artifact.
- [ ] Decide whether snapshots should be persisted for debugging.

### 4. Harden Tool Behavior

- [ ] Add optional waits/retries around first app snapshot after launch.
- [ ] Add permission dialog helper behavior if common apps hit runtime permission prompts.
- [ ] Add better handling for stale refs after screen transitions.
- [ ] Add keyboard hide/done behavior if text entry exposes issues.
- [ ] Add scroll-to-ref or search-ref helpers if long native lists are difficult.
- [ ] Add package/activity launch as a later option.

### 5. Real-App Integration Test Strategy

- [ ] Decide if the smoke APK should be committed as source, generated in a test fixture, or left external.
- [ ] Decide where Android integration tests should run, if anywhere, in CI.
- [ ] Add documentation for `EXPECT_ANDROID_TAP_TEXT` and `EXPECT_ANDROID_EXPECT_TEXT_AFTER_TAP`.
- [ ] Add a script wrapper for the integration test if the env command becomes too long.

### 6. Future Platform Work

- [ ] Design iOS support in the same `@expect/mobile` package using Appium XCUITest.
- [ ] Decide how to expose WebView support while keeping native stimulation first.
- [ ] Evaluate real-device support beyond emulators.
- [ ] Evaluate device-farm support later.

## Known Risks

- Appium installation varies by machine and Node version.
- Android emulator startup can be slow and flaky.
- Native UI trees vary heavily by app framework.
- `content-desc` may hide changing text if snapshot output does not include both; current implementation now includes visible text.
- Coordinate fallback is necessary but should remain secondary.
- WebView apps may need future context-switching work.

## Definition Of MVP Done

- [x] Android emulator can launch an APK through Expect.
- [x] Agent can inspect native UI through `snapshot`.
- [x] Agent can tap by ref.
- [x] Agent can capture screenshots and logs.
- [x] Setup can be diagnosed with `expect mobile doctor`.
- [x] Default tests do not require Android.
- [x] Real emulator path has an opt-in test.
- [ ] At least one real app APK has been tested end to end.
- [ ] Remaining real-app blockers have been triaged.
