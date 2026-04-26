import { describe, expect, it } from "vite-plus/test";
import { parseAndroidSnapshot, parseBounds } from "../src/snapshot";

const TEST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<hierarchy rotation="0">
  <node index="0" text="" resource-id="" class="android.widget.FrameLayout" clickable="false" enabled="true" bounds="[0,0][1080,1920]">
    <node index="1" text="Sign in" resource-id="com.example:id/title" class="android.widget.TextView" clickable="false" enabled="true" bounds="[48,80][1032,140]" />
    <node index="2" text="" content-desc="Email input" resource-id="com.example:id/email" class="android.widget.EditText" clickable="true" focusable="true" enabled="true" bounds="[48,180][1032,260]" />
    <node index="3" text="Continue" resource-id="com.example:id/continue" class="android.widget.Button" clickable="true" enabled="true" bounds="[48,300][1032,380]" />
    <node index="4" text="Forgot password" class="android.widget.TextView" clickable="true" enabled="true" bounds="[48,420][520,480]" />
    <node index="5" text="" class="android.view.View" clickable="true" enabled="true" bounds="[0,500][100,600]" />
  </node>
</hierarchy>`;

const CLASS_TAG_XML = `<?xml version="1.0" encoding="UTF-8"?>
<hierarchy rotation="0">
  <android.widget.FrameLayout index="0" class="android.widget.FrameLayout" text="" clickable="false" enabled="true" bounds="[0,0][1080,1920]">
    <android.widget.LinearLayout index="0" class="android.widget.LinearLayout" text="" clickable="false" enabled="true" bounds="[0,0][1080,1920]">
      <android.widget.TextView index="0" class="android.widget.TextView" text="Expect Mobile Smoke" content-desc="smoke-title" clickable="false" enabled="true" bounds="[48,100][1032,160]" displayed="true" />
      <android.widget.Button index="1" class="android.widget.Button" text="TAP ME" content-desc="tap-button" clickable="true" focusable="true" enabled="true" bounds="[48,200][1032,300]" displayed="true" />
    </android.widget.LinearLayout>
  </android.widget.FrameLayout>
</hierarchy>`;

describe("parseBounds", () => {
  it("parses Android bounds and center point", () => {
    expect(parseBounds("[10,20][110,220]")).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 200,
      centerX: 60,
      centerY: 120,
    });
  });

  it("returns undefined for invalid bounds", () => {
    expect(parseBounds("10,20,110,220")).toBeUndefined();
  });
});

describe("parseAndroidSnapshot", () => {
  it("returns a readable tree with stable refs", () => {
    const snapshot = parseAndroidSnapshot(TEST_XML);
    expect(snapshot.tree).toContain('- text "Sign in" [ref=m1]');
    expect(snapshot.tree).toContain('- text field "Email input" [ref=m2]');
    expect(snapshot.tree).toContain('- button "Continue" [ref=m3]');
    expect(snapshot.stats).toEqual({ nodeCount: 6, refCount: 5 });
  });

  it("prefers accessibility id, then resource id, then text, then XPath", () => {
    const snapshot = parseAndroidSnapshot(TEST_XML);
    expect(snapshot.refs.m2).toMatchObject({
      selector: "~Email input",
      selectorType: "accessibility-id",
    });
    expect(snapshot.refs.m1).toMatchObject({
      selector: "id=com.example:id/title",
      selectorType: "resource-id",
    });
    expect(snapshot.refs.m4).toMatchObject({
      selector: 'android=new UiSelector().text("Forgot password")',
      selectorType: "uiautomator",
    });
    expect(snapshot.refs.m5?.selectorType).toBe("xpath");
  });

  it("walks Appium class-named XML tags", () => {
    const snapshot = parseAndroidSnapshot(CLASS_TAG_XML);
    expect(snapshot.tree).toContain('- text "smoke-title" [ref=m1]');
    expect(snapshot.tree).toContain('- button "tap-button" [ref=m2]');
    expect(snapshot.refs.m2).toMatchObject({
      selector: "~tap-button",
      selectorType: "accessibility-id",
      text: "TAP ME",
      contentDescription: "tap-button",
    });
    expect(snapshot.stats).toEqual({ nodeCount: 4, refCount: 2 });
  });
});
