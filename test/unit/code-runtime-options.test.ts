/** The coding runtime's client options (app/main/code/runtime-options.ts): no GitHub token reaches its children. */
import { describe, expect, it } from "vitest";
import { codingRuntimeOptions } from "../../app/main/code/runtime-options";

describe("the coding runtime's client options", () => {
  it("never pass a client-level token or inherited GitHub credentials to its child", () => {
    const options = codingRuntimeOptions({ userData: "/data", runtimePath: "/runtime", env: {
      PATH: "/bin", GH_TOKEN: "secret", GITHUB_ENTERPRISE_TOKEN: "other", COPILOT_SDK_AUTH_TOKEN: "third",
    } }, "/private/runtime");
    expect(options.gitHubToken).toBeUndefined();
    expect(options.useLoggedInUser).toBe(false);
    expect(options.baseDirectory).toBe("/private/runtime");
    expect(options.env).toEqual({ PATH: "/bin" });
  });
});
