import { describe, expect, it } from "vitest";
import { assertPublicHttpUrl, isPrivateIp } from "@/lib/ssrf";

describe("SSRF protections", () => {
  it("blocks private IPs", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.4")).toBe(true);
    expect(isPrivateIp("192.168.1.9")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
  });

  it("rejects localhost and non-http schemes", async () => {
    await expect(assertPublicHttpUrl("http://localhost/admin")).rejects.toThrow();
    await expect(assertPublicHttpUrl("file:///etc/passwd")).rejects.toThrow();
    await expect(assertPublicHttpUrl("http://127.0.0.1/")).rejects.toThrow();
  });
});
