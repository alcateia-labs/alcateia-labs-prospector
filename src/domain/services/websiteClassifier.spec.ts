import { describe, expect, it } from "vitest";
import { classifyWebsitePresence } from "./websiteClassifier.js";

describe("classifyWebsitePresence", () => {
  it("returns NO_WEBSITE when URL is missing or unparseable", () => {
    expect(classifyWebsitePresence(null)).toBe("NO_WEBSITE");
    expect(classifyWebsitePresence("   ")).toBe("NO_WEBSITE");
    expect(classifyWebsitePresence("http://:::invalid")).toBe("NO_WEBSITE");
  });

  it("returns SOCIAL_LINK_ONLY for Instagram, Linktree, WhatsApp, Facebook, and Canva links", () => {
    expect(classifyWebsitePresence("https://www.instagram.com/odontomax")).toBe(
      "SOCIAL_LINK_ONLY",
    );
    expect(classifyWebsitePresence("https://linktr.ee/clinicaexemplo")).toBe(
      "SOCIAL_LINK_ONLY",
    );
    expect(classifyWebsitePresence("https://wa.me/5541999999999")).toBe(
      "SOCIAL_LINK_ONLY",
    );
    expect(classifyWebsitePresence("https://odontomax.my.canva.site")).toBe(
      "SOCIAL_LINK_ONLY",
    );
  });

  it("returns INSECURE_HTTP when custom domain uses plain HTTP", () => {
    expect(classifyWebsitePresence("http://odontomaxantigo.com.br")).toBe(
      "INSECURE_HTTP",
    );
  });

  it("returns HAS_WEBSITE when business already owns an HTTPS custom domain", () => {
    expect(classifyWebsitePresence("https://odontomax.com.br")).toBe(
      "HAS_WEBSITE",
    );
  });
});
