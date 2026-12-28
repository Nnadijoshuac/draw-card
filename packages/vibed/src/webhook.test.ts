import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseWebhook, verifyWebhook } from "./webhook";

const secret = "whsec_test";
const body = JSON.stringify({ id: "evt_1", type: "test.ping", created_at: "2026-12-28T00:00:00Z", data: {} });
const sign = (b: string, s = secret) => createHmac("sha256", s).update(b).digest("hex");

describe("verifyWebhook", () => {
  it("accepts the signature Vibed would send", () => {
    expect(verifyWebhook(body, sign(body), secret)).toBe(true);
  });
  it("rejects a body changed after signing", () => {
    expect(verifyWebhook(body.replace("ping", "pong"), sign(body), secret)).toBe(false);
  });
  it("rejects a signature made with another secret", () => {
    expect(verifyWebhook(body, sign(body, "other"), secret)).toBe(false);
  });
  it("rejects a missing signature or secret", () => {
    expect(verifyWebhook(body, undefined, secret)).toBe(false);
    expect(verifyWebhook(body, sign(body), "")).toBe(false);
  });
  it("parses only after the signature checks out", () => {
    expect(parseWebhook(body, sign(body), secret).type).toBe("test.ping");
    expect(() => parseWebhook(body, "00", secret)).toThrow();
  });
});
