import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const CACHE_DIR = join(process.cwd(), '.cache', 'anchors');

export function cacheKey(
  essay: string,
  systemPrompt: string,
  model: string,
): string {
  const hash = createHash('sha256');
  hash.update(essay);
  hash.update(systemPrompt);
  hash.update(model);
  return hash.digest('hex');
}

export function cachePath(hash: string): string {
  return join(CACHE_DIR, `${hash}.json`);
}

export function cacheRead<T>(hash: string): T | null {
  const p = cachePath(hash);
  if (!existsSync(p)) return null;
  const raw = readFileSync(p, 'utf-8');
  return JSON.parse(raw) as T;
}

export function cacheWrite<T>(hash: string, data: T): string {
  mkdirSync(CACHE_DIR, { recursive: true });
  const p = cachePath(hash);
  writeFileSync(p, JSON.stringify(data, null, 2), 'utf-8');
  return p;
}

export function cacheHit(hash: string): boolean {
  return existsSync(cachePath(hash));
}
