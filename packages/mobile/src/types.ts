import type { remote } from "webdriverio";

export type MobilePlatform = "android";
export type WdioDriver = Awaited<ReturnType<typeof remote>>;

export interface AndroidDevice {
  readonly id: string;
  readonly state: string;
}

export interface AndroidTarget {
  readonly app: string;
  readonly deviceId?: string;
  readonly appiumUrl?: string;
  readonly noReset?: boolean;
}

export interface AppiumEndpoint {
  readonly protocol: "http" | "https";
  readonly hostname: string;
  readonly port: number;
  readonly path: string;
}

export interface MobileRefEntry {
  readonly role: string;
  readonly name: string;
  readonly text?: string;
  readonly contentDescription?: string;
  readonly resourceId?: string;
  readonly selector: string;
  readonly selectorType: "accessibility-id" | "resource-id" | "uiautomator" | "xpath";
  readonly bounds?: Bounds;
}

export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
}

export interface MobileSnapshot {
  readonly tree: string;
  readonly refs: Record<string, MobileRefEntry>;
  readonly stats: {
    readonly nodeCount: number;
    readonly refCount: number;
  };
}

export type AndroidKey = "back" | "home" | "enter" | "recent_apps";

export type SwipeDirection = "up" | "down" | "left" | "right";
