import { timingSafeEqual } from "node:crypto";

export interface MinimalHttpRequest {
  headers: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}

function firstString(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export function extractProvidedSecret(
  req: MinimalHttpRequest,
  customHeaderName: string,
): string | null {
  const authHeader = firstString(req.headers.authorization);
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const customHeader = firstString(req.headers[customHeaderName.toLowerCase()]);
  if (customHeader?.trim()) {
    return customHeader.trim();
  }

  const querySecret = firstString(req.query?.secret);
  if (querySecret?.trim()) {
    return querySecret.trim();
  }

  return null;
}

export function isAuthorizedSecret(
  req: MinimalHttpRequest,
  expectedSecret: string,
  customHeaderName: string,
): boolean {
  const provided = extractProvidedSecret(req, customHeaderName);
  if (!provided || !expectedSecret) return false;

  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, expectedBuf);
}
