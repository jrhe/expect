import { Schema } from "effect";

export const McpEnvEntry = Schema.Struct({
  name: Schema.String,
  value: Schema.String,
});

export const McpServerKind = Schema.Literals(["browser", "mobile"] as const);
export type McpServerKind = typeof McpServerKind.Type;

const ModelPreference = Schema.Struct({
  configId: Schema.String,
  value: Schema.String,
});

export class AgentStreamOptions extends Schema.Class<AgentStreamOptions>("AgentStreamOptions")({
  cwd: Schema.String,
  sessionId: Schema.Option(Schema.String),
  prompt: Schema.String,
  systemPrompt: Schema.Option(Schema.String),
  mcpEnv: Schema.optional(Schema.Array(McpEnvEntry)),
  mcpServerKind: Schema.optional(McpServerKind),
  modelPreference: Schema.optional(ModelPreference),
}) {}
