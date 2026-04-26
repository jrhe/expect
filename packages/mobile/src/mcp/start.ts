import { Effect } from "effect";
import { MobileSession } from "../mobile-session";
import { MobileMcpRuntime } from "./runtime";
import { startMobileMcpServer } from "./server";

let cleanupRegistered = false;

const closeSession = Effect.gen(function* () {
  const session = yield* MobileSession;
  yield* session.close();
});

const registerProcessCleanup = () => {
  if (cleanupRegistered) return;
  cleanupRegistered = true;

  const handleShutdown = () => {
    void MobileMcpRuntime.runPromise(closeSession).finally(() => process.exit(0));
  };

  process.once("SIGINT", handleShutdown);
  process.once("SIGTERM", handleShutdown);
  process.once("beforeExit", () => {
    void MobileMcpRuntime.runPromise(closeSession);
  });
};

registerProcessCleanup();
void startMobileMcpServer(MobileMcpRuntime);
