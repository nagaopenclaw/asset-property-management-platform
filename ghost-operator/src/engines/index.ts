import type { PlatformCode } from '../types.js';
import type { BaseEngine } from './base-engine.js';
import { LivingInsiderEngine } from './livinginsider.js';
import { RentHubEngine } from './renthub.js';

const engines: Record<string, () => BaseEngine> = {
  livinginsider: () => new LivingInsiderEngine(),
  renthub: () => new RentHubEngine(),
  // ddproperty: () => new DDPropertyEngine(),
  // kaidee: () => new KaideeEngine(),
  // fazwaz: () => new FazWazEngine(),
  // baania: () => new BaaniaEngine(),
};

/**
 * Get the automation engine for a given platform.
 * Throws if the platform is not yet implemented.
 */
export function getEngine(platform: PlatformCode): BaseEngine {
  const factory = engines[platform];

  if (!factory) {
    throw new Error(`Platform "${platform}" is not yet implemented. Supported: ${Object.keys(engines).join(', ')}`);
  }

  return factory();
}
