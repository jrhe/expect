import { XMLParser } from "fast-xml-parser";
import type { Bounds, MobileRefEntry, MobileSnapshot } from "./types";

interface RawAndroidNode {
  readonly [key: string]: unknown;
  readonly class?: string;
  readonly text?: string;
  readonly "resource-id"?: string;
  readonly "content-desc"?: string;
  readonly clickable?: string | boolean;
  readonly enabled?: string | boolean;
  readonly focusable?: string | boolean;
  readonly displayed?: string | boolean;
  readonly bounds?: string;
  readonly node?: RawAndroidNode | RawAndroidNode[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  textNodeName: "value",
});

const toArray = <A>(value: A | A[] | undefined): A[] => {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
};

const isTrue = (value: string | boolean | undefined): boolean => value === true || value === "true";

const isRawNode = (value: unknown): value is RawAndroidNode =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const normalizeChildNode = (tagName: string, node: RawAndroidNode): RawAndroidNode =>
  tagName === "node" || node.class ? node : { ...node, class: tagName };

const childNodesFor = (node: RawAndroidNode): RawAndroidNode[] => {
  const children: RawAndroidNode[] = [];
  for (const [tagName, value] of Object.entries(node)) {
    for (const child of toArray(value as RawAndroidNode | RawAndroidNode[] | undefined)) {
      if (isRawNode(child)) children.push(normalizeChildNode(tagName, child));
    }
  }
  return children;
};

export const parseBounds = (raw: string | undefined): Bounds | undefined => {
  if (!raw) return undefined;
  const match = raw.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/);
  if (!match) return undefined;
  const [, x1, y1, x2, y2] = match;
  const x = Number.parseInt(x1!, 10);
  const y = Number.parseInt(y1!, 10);
  const endX = Number.parseInt(x2!, 10);
  const endY = Number.parseInt(y2!, 10);
  const width = Math.max(0, endX - x);
  const height = Math.max(0, endY - y);
  return {
    x,
    y,
    width,
    height,
    centerX: x + Math.round(width / 2),
    centerY: y + Math.round(height / 2),
  };
};

const roleFromClass = (className: string | undefined): string => {
  if (!className) return "node";
  const shortName = className.split(".").at(-1)?.toLowerCase() ?? className.toLowerCase();
  if (shortName.includes("button")) return "button";
  if (shortName.includes("edittext")) return "text field";
  if (shortName.includes("checkbox")) return "checkbox";
  if (shortName.includes("switch")) return "switch";
  if (shortName.includes("radiobutton")) return "radio";
  if (shortName.includes("image")) return "image";
  if (shortName.includes("textview")) return "text";
  if (shortName.includes("recyclerview") || shortName.includes("listview")) return "list";
  if (shortName.includes("scrollview")) return "scroll view";
  return shortName || "node";
};

const nameFromNode = (node: RawAndroidNode): string =>
  node["content-desc"] || node.text || node["resource-id"]?.split("/").at(-1) || "";

const isRefCandidate = (node: RawAndroidNode): boolean => {
  if (node.displayed !== undefined && !isTrue(node.displayed)) return false;
  const named = nameFromNode(node).length > 0;
  return named || isTrue(node.clickable) || isTrue(node.focusable);
};

const escapeJavaString = (value: string): string =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');

const xPathLiteral = (value: string): string => {
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('"')) return `"${value}"`;
  return `concat('${value.replace(/'/g, `', "'", '`)}')`;
};

const selectorForNode = (
  node: RawAndroidNode,
): Pick<MobileRefEntry, "selector" | "selectorType"> => {
  const contentDescription = node["content-desc"];
  if (contentDescription)
    return { selector: `~${contentDescription}`, selectorType: "accessibility-id" };

  const resourceId = node["resource-id"];
  if (resourceId) return { selector: `id=${resourceId}`, selectorType: "resource-id" };

  if (node.text) {
    return {
      selector: `android=new UiSelector().text("${escapeJavaString(node.text)}")`,
      selectorType: "uiautomator",
    };
  }

  const clauses = [
    node.bounds ? `@bounds=${xPathLiteral(node.bounds)}` : undefined,
    node.class ? `@class=${xPathLiteral(node.class)}` : undefined,
  ].filter(Boolean);

  return {
    selector: clauses.length > 0 ? `//*[${clauses.join(" and ")}]` : "//*",
    selectorType: "xpath",
  };
};

const appendLine = (
  lines: string[],
  indent: number,
  node: RawAndroidNode,
  ref: string | undefined,
) => {
  const role = roleFromClass(node.class);
  const name = nameFromNode(node);
  const attrs = [
    ref ? `ref=${ref}` : undefined,
    node["resource-id"] ? `id=${node["resource-id"]}` : undefined,
    node.bounds ? `bounds=${node.bounds}` : undefined,
    node.text && node.text !== name ? `text=${JSON.stringify(node.text)}` : undefined,
  ].filter(Boolean);
  const quotedName = name ? ` "${name}"` : "";
  const suffix = attrs.length > 0 ? ` [${attrs.join("] [")}]` : "";
  lines.push(`${"  ".repeat(indent)}- ${role}${quotedName}${suffix}`);
};

export const parseAndroidSnapshot = (xml: string): MobileSnapshot => {
  const parsed = parser.parse(xml) as { hierarchy?: RawAndroidNode };
  const root = parsed.hierarchy;
  const lines: string[] = [];
  const refs: Record<string, MobileRefEntry> = {};
  let nodeCount = 0;
  let refCount = 0;

  const visit = (node: RawAndroidNode, indent: number) => {
    nodeCount += 1;

    let ref: string | undefined;
    if (isRefCandidate(node)) {
      ref = `m${++refCount}`;
      const selector = selectorForNode(node);
      refs[ref] = {
        role: roleFromClass(node.class),
        name: nameFromNode(node),
        text: node.text || undefined,
        contentDescription: node["content-desc"] || undefined,
        resourceId: node["resource-id"] || undefined,
        bounds: parseBounds(node.bounds),
        ...selector,
      };
    }

    appendLine(lines, indent, node, ref);
    for (const child of childNodesFor(node)) visit(child, indent + 1);
  };

  if (root) {
    for (const child of childNodesFor(root)) visit(child, 0);
  }

  return {
    tree: lines.join("\n"),
    refs,
    stats: { nodeCount, refCount },
  };
};
