import { describe, expect, it } from "vitest";
import { isAuthorizedSecret } from "./authGuard.js";

describe("isAuthorizedSecret", () => {
  const secret = "my-strong-secret-token-12345";

  it("authorizes matching Bearer header, custom header, or query secret in constant time", () => {
    expect(
      isAuthorizedSecret(
        { headers: { authorization: `Bearer ${secret}` } },
        secret,
        "x-cron-secret",
      ),
    ).toBe(true);

    expect(
      isAuthorizedSecret(
        { headers: { "x-cron-secret": secret } },
        secret,
        "x-cron-secret",
      ),
    ).toBe(true);

    expect(
      isAuthorizedSecret(
        { headers: {}, query: { secret } },
        secret,
        "x-webhook-secret",
      ),
    ).toBe(true);
  });

  it("rejects missing, mismatched-length, or wrong tokens", () => {
    expect(isAuthorizedSecret({ headers: {} }, secret, "x-cron-secret")).toBe(
      false,
    );
    expect(
      isAuthorizedSecret(
        { headers: { authorization: "Bearer wrong" } },
        secret,
        "x-cron-secret",
      ),
    ).toBe(false);
    expect(
      isAuthorizedSecret(
        { headers: { authorization: "Bearer my-strong-secret-token-99999" } },
        secret,
        "x-cron-secret",
      ),
    ).toBe(false);
  });
});
