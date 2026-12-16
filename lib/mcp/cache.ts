const MAX_ENTRIES = 500;

export const MCP_CACHE_TTL = {
  EFFECTIVE_USER_ID: 30 * 60_000,
  AUTH_TOKEN_USER: 10 * 60_000,
  PROFILE: 5 * 60_000,
  HOLDINGS: 5 * 60_000,
  SNAPSHOT: 5 * 60_000,
  SNAPSHOT_BY_ID: 10 * 60_000,
  MASTER: 10 * 60_000,
  CASHFLOW: 5 * 60_000,
  BACKUPS: 5 * 60_000,
  FULL_PORTFOLIO: 5 * 60_000,
} as const;

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
}

interface McpCacheState {
  store: Map<string, CacheEntry>;
  inFlight: Map<string, Promise<unknown>>;
  generation: number;
}

const GLOBAL_CACHE_KEY = "__aegisMcpCacheState__";

function getState(): McpCacheState {
  const g = globalThis as typeof globalThis & { [GLOBAL_CACHE_KEY]?: McpCacheState };
  if (!g[GLOBAL_CACHE_KEY]) {
    g[GLOBAL_CACHE_KEY] = {
      store: new Map<string, CacheEntry>(),
      inFlight: new Map<string, Promise<unknown>>(),
      generation: 0,
    };
  }
  return g[GLOBAL_CACHE_KEY];
}

function evictExpiredAndOverflow(state: McpCacheState, now: number): void {
  if (state.store.size < MAX_ENTRIES) return;
  for (const [key, entry] of state.store.entries()) {
    if (entry.expiresAt <= now) {
      state.store.delete(key);
    }
  }
  while (state.store.size >= MAX_ENTRIES) {
    const oldestKey = state.store.keys().next().value;
    if (oldestKey === undefined) break;
    state.store.delete(oldestKey);
  }
}

export function mcpCacheGet<T>(key: string): T | undefined {
  const state = getState();
  const entry = state.store.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    return undefined;
  }
  return entry.value as T;
}

export function mcpCacheGetStale<T>(key: string): T | undefined {
  const state = getState();
  const entry = state.store.get(key);
  return entry ? (entry.value as T) : undefined;
}

export function mcpCacheSet<T>(key: string, value: T, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const state = getState();
  const now = Date.now();
  if (!state.store.has(key)) {
    evictExpiredAndOverflow(state, now);
  } else {
    state.store.delete(key);
  }
  state.store.set(key, {
    value,
    expiresAt: now + ttlMs,
  });
}

export async function mcpCacheGetOrFetch<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
): Promise<T> {
  const cached = mcpCacheGet<T>(key);
  if (cached !== undefined) {
    return cached;
  }

  const state = getState();
  const existingFlight = state.inFlight.get(key);
  if (existingFlight) {
    return existingFlight as Promise<T>;
  }

  const startGen = state.generation;
  const holder: { flight?: Promise<T> } = {};
  const flight = (async () => {
    try {
      const value = await fetcher();
      if (state.generation === startGen) {
        mcpCacheSet(key, value, ttlMs);
      }
      return value;
    } finally {
      if (state.inFlight.get(key) === holder.flight) {
        state.inFlight.delete(key);
      }
    }
  })();

  holder.flight = flight;
  state.inFlight.set(key, flight);
  return flight;
}

export function mcpCacheInvalidateKey(key: string): void {
  const state = getState();
  state.generation += 1;
  state.store.delete(key);
  state.inFlight.delete(key);
}

export function mcpCacheInvalidatePrefix(prefix: string): void {
  const state = getState();
  state.generation += 1;
  for (const key of state.store.keys()) {
    if (key.startsWith(prefix)) {
      state.store.delete(key);
    }
  }
  for (const key of state.inFlight.keys()) {
    if (key.startsWith(prefix)) {
      state.inFlight.delete(key);
    }
  }
}

export function mcpCacheFindByPrefix<T>(prefix: string): Array<{ key: string; value: T }> {
  const state = getState();
  const now = Date.now();
  const results: Array<{ key: string; value: T }> = [];
  for (const [key, entry] of state.store.entries()) {
    if (!key.startsWith(prefix)) continue;
    if (entry.expiresAt <= now) {
      state.store.delete(key);
      continue;
    }
    results.push({ key, value: entry.value as T });
  }
  return results;
}

export function invalidateUserSlice(effectiveUserId: string, slicePrefix: string): void {
  mcpCacheInvalidatePrefix(`u:${effectiveUserId}:${slicePrefix}`);
  mcpCacheInvalidateKey(`u:${effectiveUserId}:fullPortfolio`);
}

export function invalidateUserDataCache(effectiveUserId: string): void {
  mcpCacheInvalidatePrefix(`u:${effectiveUserId}:`);
}

export function clearAllMcpCache(): void {
  const state = getState();
  state.generation += 1;
  state.store.clear();
  state.inFlight.clear();
}
