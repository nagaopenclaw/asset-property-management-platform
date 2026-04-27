import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Minimal type matching Playwright's storage state shape. */
export type StorageState = {
  cookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    expires: number;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Strict' | 'Lax' | 'None';
  }>;
  origins: Array<{
    origin: string;
    localStorage: Array<{ name: string; value: string }>;
  }>;
};

/**
 * Load persisted browser session state for a platform.
 * Returns null if no session file exists.
 */
export function loadSessionState(platform: string, sessionsDir: string): StorageState | null {
  const statePath = join(sessionsDir, platform, 'state.json');

  try {
    const raw = readFileSync(statePath, 'utf-8');
    return JSON.parse(raw) as StorageState;
  } catch {
    return null;
  }
}

/**
 * Persist browser session state (cookies + localStorage) for a platform.
 */
export function saveSessionState(platform: string, sessionsDir: string, state: StorageState): void {
  const dir = join(sessionsDir, platform);
  mkdirSync(dir, { recursive: true });

  const statePath = join(dir, 'state.json');
  writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf-8');
}

/**
 * Check whether a persisted session exists for a platform.
 */
export function sessionExists(platform: string, sessionsDir: string): boolean {
  const statePath = join(sessionsDir, platform, 'state.json');

  try {
    statSync(statePath);
    return true;
  } catch {
    return false;
  }
}
