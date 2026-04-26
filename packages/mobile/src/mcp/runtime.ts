import { Layer, ManagedRuntime } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Analytics, Tracing, layerOnlyFileLogger } from "@expect/shared/observability";
import { MobileSession } from "../mobile-session";

export const MobileMcpRuntime = ManagedRuntime.make(
  MobileSession.layer.pipe(
    Layer.provideMerge(Analytics.layerPostHog),
    Layer.provideMerge(NodeServices.layer),
    Layer.provideMerge(layerOnlyFileLogger),
    Layer.provide(Tracing.layerAxiom("expect-mobile-mcp")),
  ),
);
