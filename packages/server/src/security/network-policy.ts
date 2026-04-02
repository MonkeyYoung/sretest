import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const BLOCKED_HOSTNAMES = new Set(["localhost"]);
const BLOCKED_IPV4_RANGES: Array<[number, number]> = [
  [toIpv4Number("0.0.0.0"), toIpv4Number("0.255.255.255")],
  [toIpv4Number("127.0.0.0"), toIpv4Number("127.255.255.255")],
  [toIpv4Number("169.254.0.0"), toIpv4Number("169.254.255.255")]
];

export class DisallowedNetworkTargetError extends Error {
  constructor() {
    super("Target is not allowed");
    this.name = "DisallowedNetworkTargetError";
  }
}

export function assertAllowedHttpTarget(url: string) {
  const parsedUrl = new URL(url);
  assertAllowedHost(parsedUrl.hostname);
}

export function assertAllowedTcpTarget(host: string) {
  assertAllowedHost(host);
}

function assertAllowedHost(host: string) {
  const normalizedHost = normalizeHost(host);

  if (isExplicitlyAllowedTarget(normalizedHost)) {
    return;
  }

  if (BLOCKED_HOSTNAMES.has(normalizedHost)) {
    throw new DisallowedNetworkTargetError();
  }

  const ipVersion = isIP(normalizedHost);
  if (ipVersion === 4 && isBlockedIpv4(normalizedHost)) {
    throw new DisallowedNetworkTargetError();
  }

  if (ipVersion === 6 && isBlockedIpv6(normalizedHost)) {
    throw new DisallowedNetworkTargetError();
  }
}

export async function resolveHostAddresses(host: string) {
  return lookup(host, { all: true, verbatim: true });
}

export async function assertAllowedResolvedHttpTarget(
  url: string,
  resolver: typeof resolveHostAddresses = resolveHostAddresses
) {
  const parsedUrl = new URL(url);
  await assertAllowedResolvedHost(parsedUrl.hostname, resolver);
}

export async function assertAllowedResolvedTcpTarget(
  host: string,
  resolver: typeof resolveHostAddresses = resolveHostAddresses
) {
  await assertAllowedResolvedHost(host, resolver);
}

async function assertAllowedResolvedHost(
  host: string,
  resolver: typeof resolveHostAddresses
) {
  const normalizedHost = normalizeHost(host);
  assertAllowedHost(normalizedHost);

  if (isIP(normalizedHost) !== 0) {
    return;
  }

  const resolvedAddresses = await resolver(normalizedHost);
  if (resolvedAddresses.some((entry) => isExplicitlyAllowedTarget(normalizeHost(entry.address)))) {
    return;
  }
  if (resolvedAddresses.some((entry) => isBlockedResolvedAddress(entry.address))) {
    throw new DisallowedNetworkTargetError();
  }
}

function normalizeHost(host: string) {
  return host.trim().toLowerCase().replace(/^\[|\]$/g, "");
}

function isExplicitlyAllowedTarget(value: string) {
  return getAllowedPrivateTargets().has(normalizeHost(value));
}

function getAllowedPrivateTargets() {
  const configuredTargets = process.env.API_MONITOR_ALLOWED_PRIVATE_TARGETS
    ?.split(",")
    .map((item) => normalizeHost(item))
    .filter(Boolean);

  return new Set(configuredTargets ?? []);
}

function isBlockedIpv4(ipAddress: string) {
  const numericIp = toIpv4Number(ipAddress);
  return BLOCKED_IPV4_RANGES.some(([start, end]) => numericIp >= start && numericIp <= end);
}

function isBlockedIpv6(ipAddress: string) {
  return ipAddress === "::1" || ipAddress.startsWith("fe80:");
}

function isBlockedResolvedAddress(address: string) {
  const ipVersion = isIP(address);
  if (ipVersion === 4) {
    return isBlockedIpv4(address);
  }

  if (ipVersion === 6) {
    return isBlockedIpv6(address);
  }

  return false;
}

function toIpv4Number(ipAddress: string) {
  return ipAddress
    .split(".")
    .map((segment) => Number(segment))
    .reduce((value, segment) => (value << 8) + segment, 0) >>> 0;
}
