type RateLimitState = {
  count: number;
  resetAt: number;
};

export type RateLimitRule = {
  id: string;
  windowMs: number;
  max: number;
};

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
};

export class FixedWindowRateLimiter {
  private states = new Map<string, RateLimitState>();

  check(rule: RateLimitRule, keyParts: Array<string | number | null | undefined>, now = Date.now()): RateLimitResult {
    const key = [rule.id, ...keyParts.map((part) => String(part ?? "anonymous"))].join(":");
    const current = this.states.get(key);

    if (!current || current.resetAt <= now) {
      this.states.set(key, {
        count: 1,
        resetAt: now + rule.windowMs
      });

      return {
        allowed: true,
        retryAfterSeconds: Math.ceil(rule.windowMs / 1000),
        remaining: Math.max(rule.max - 1, 0)
      };
    }

    if (current.count >= rule.max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(Math.ceil((current.resetAt - now) / 1000), 1),
        remaining: 0
      };
    }

    current.count += 1;
    this.states.set(key, current);

    return {
      allowed: true,
      retryAfterSeconds: Math.max(Math.ceil((current.resetAt - now) / 1000), 1),
      remaining: Math.max(rule.max - current.count, 0)
    };
  }
}
