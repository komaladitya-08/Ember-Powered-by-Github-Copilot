/**
 * The client options of the coding runtime: tokenless, since SDK 1.0.21 otherwise exports a client-level GitHub token
 * to the runtime's children (every command a session runs). Taken from the retired per-task coding runtime
 * (app/main/agent/coding-runtime.ts, 28 November 2026). Pure.
 */

import type { CopilotClientOptions } from "@github/copilot-sdk";
import { runtimeClientOptions } from "../agent/runtime-env";

/** What the options are made from. */
export interface CodingRuntimeInput {
  userData: string;
  runtimePath: string;
  env: NodeJS.ProcessEnv;
}

/** No client-level GitHub token, and none of the environment's GitHub credentials, for a runtime in `baseDirectory`. */
export function codingRuntimeOptions(input: CodingRuntimeInput, baseDirectory: string): CopilotClientOptions {
  return { ...runtimeClientOptions({ ...input, token: null, provider: true }), baseDirectory };
}
