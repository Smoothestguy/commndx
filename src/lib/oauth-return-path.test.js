import { describe, it, expect } from "bun:test";
import { oauthReturnPath, consentReturnPath } from "./oauth-return-path";

describe("return path after sign-in", () => {
  it("keeps a local path with its query", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=abc")).toBe("/.lovable/oauth/consent?authorization_id=abc");
  });
  it("refuses outside addresses", () => {
    for (const bad of ["//evil.example", "/\\evil.example/", "https://evil.example", "/a\nb", null, 5]) expect(oauthReturnPath(bad)).toBe("/");
  });
  it("only remembers the approval page", () => {
    expect(consentReturnPath("/.lovable/oauth/consent?authorization_id=abc")).toBe("/.lovable/oauth/consent?authorization_id=abc");
    expect(consentReturnPath("/projects")).toBeNull();
    expect(consentReturnPath("/.lovable/oauth/consent-other")).toBeNull();
    expect(consentReturnPath("//evil.example/.lovable/oauth/consent")).toBeNull();
  });
});
