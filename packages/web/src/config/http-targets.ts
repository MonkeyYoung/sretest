const SITE_ENTRY_BLOCKLIST = ["/api", "/callback", "/webhook", "/notify", "/health", "/ready"];

export function shouldDefaultFollowRedirects(rawUrl: string) {
  const value = rawUrl.trim();
  if (!value) {
    return false;
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") {
      return false;
    }

    const normalizedPath = parsed.pathname.replace(/\/+$/, "") || "/";
    if (SITE_ENTRY_BLOCKLIST.some((segment) => normalizedPath.toLowerCase().includes(segment))) {
      return false;
    }

    return normalizedPath === "/" || normalizedPath.split("/").filter(Boolean).length <= 1;
  } catch {
    return false;
  }
}
