import { describe, expect, it } from "vitest";
import { clientAddress } from "./http";

const address = (ip: string | undefined) => clientAddress({ ip });

describe("clientAddress", () => {
  it("übernimmt IPv4 unverändert", () => {
    expect(address("203.0.113.7")).toBe("203.0.113.7");
    expect(address("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("fasst IPv6-Adressen eines /64-Netzes zusammen", () => {
    expect(address("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(address("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(address("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(address("::1")).toBe("0:0:0:0::/64");
    expect(address("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("liefert ohne Adresse einen leeren Schlüssel", () => {
    expect(address(undefined)).toBe("");
  });
});
