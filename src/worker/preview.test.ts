import { describe, expect, it } from "vitest";
import { previewExpiry, previewNeedsRefresh } from "./preview";

const url = (exp: number) =>
  `https://cdnt-preview.dzcdn.net/api/1/1/6/a/2/0/abc.mp3?hdnea=exp=${exp}~acl=/api/1/1/6/a/2/0/abc.mp3*~data=user_id=0~hmac=ff`;

describe("preview links", () => {
  it("reads the expiry from a signed link", () => {
    expect(previewExpiry(url(1797282000))).toBe(1797282000_000);
    expect(previewExpiry("https://example.com/a.mp3")).toBeNull();
  });

  it("refreshes links that expire within five minutes or carry no expiry", () => {
    const now = 1797282000_000;
    expect(previewNeedsRefresh(url(now / 1000 + 14 * 60), now)).toBe(false);
    expect(previewNeedsRefresh(url(now / 1000 + 4 * 60), now)).toBe(true);
    expect(previewNeedsRefresh(url(now / 1000 - 60), now)).toBe(true);
    expect(previewNeedsRefresh("https://example.com/a.mp3", now)).toBe(true);
  });
});
