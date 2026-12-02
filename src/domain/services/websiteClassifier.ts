import type { DigitalPresence } from "../entities/types.js";

const SOCIAL_OR_AGGREGATOR_DOMAINS = [
  "instagram.com",
  "facebook.com",
  "fb.com",
  "linktr.ee",
  "wa.me",
  "whatsapp.com",
  "api.whatsapp.com",
  "bio.site",
  "beacons.ai",
  "canva.site",
  "my.canva.site",
  "sites.google.com",
  "negocio.site",
  "carrd.co",
  "taplink.cc",
  "bit.ly",
];

export function classifyWebsitePresence(
  rawUrl: string | null | undefined,
): DigitalPresence {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return "NO_WEBSITE";
  }

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return "NO_WEBSITE";
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");

  const isSocialOrLinkAggregator = SOCIAL_OR_AGGREGATOR_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`),
  );

  if (isSocialOrLinkAggregator) {
    return "SOCIAL_LINK_ONLY";
  }

  if (parsed.protocol === "http:") {
    return "INSECURE_HTTP";
  }

  return "HAS_WEBSITE";
}
