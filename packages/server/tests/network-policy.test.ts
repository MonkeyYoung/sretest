import { describe, expect, it } from "vitest";
import {
  assertAllowedHttpTarget,
  assertAllowedResolvedHttpTarget,
  assertAllowedResolvedTcpTarget,
  assertAllowedTcpTarget,
  DisallowedNetworkTargetError
} from "../src/security/network-policy";

describe("network policy", () => {
  it("allows RFC1918 intranet HTTP and TCP targets", async () => {
    expect(() => assertAllowedHttpTarget("http://10.25.245.224/health")).not.toThrow();
    expect(() => assertAllowedTcpTarget("192.168.1.10")).not.toThrow();

    await expect(
      assertAllowedResolvedHttpTarget("http://10.25.245.224/health", async () => [
        { address: "10.25.245.224", family: 4 }
      ])
    ).resolves.toBeUndefined();

    await expect(
      assertAllowedResolvedTcpTarget("192.168.1.10", async () => [
        { address: "192.168.1.10", family: 4 }
      ])
    ).resolves.toBeUndefined();
  });

  it("still blocks localhost, loopback, and link-local targets", async () => {
    expect(() => assertAllowedHttpTarget("http://127.0.0.1/health")).toThrow(DisallowedNetworkTargetError);
    expect(() => assertAllowedTcpTarget("localhost")).toThrow(DisallowedNetworkTargetError);

    await expect(
      assertAllowedResolvedHttpTarget("https://blocked.example.com/health", async () => [
        { address: "127.0.0.1", family: 4 }
      ])
    ).rejects.toThrow(DisallowedNetworkTargetError);

    await expect(
      assertAllowedResolvedTcpTarget("metadata.example.com", async () => [
        { address: "169.254.169.254", family: 4 }
      ])
    ).rejects.toThrow(DisallowedNetworkTargetError);
  });
});
