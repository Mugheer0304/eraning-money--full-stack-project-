import type { PlatformKey } from "../../../shared/types";
import type { PlatformAdapter } from "./types";
import { YoutubeAdapter } from "./youtube.adapter";
import { MetaAdapter } from "./meta.adapter";
import { AdsenseAdapter } from "./google.adapter";

/**
 * Registry of all platform adapters. Extend here when adding platforms.
 */
const adapters: Record<PlatformKey, PlatformAdapter> = {
  youtube: new YoutubeAdapter(),
  facebook: new MetaAdapter("facebook"),
  instagram: new MetaAdapter("instagram"),
  adsense: new AdsenseAdapter(),
};

export function getAdapter(key: PlatformKey): PlatformAdapter {
  const adapter = adapters[key];
  if (!adapter) throw new Error(`No adapter registered for platform: ${key}`);
  return adapter;
}

export function listAdapters(): PlatformAdapter[] {
  return Object.values(adapters);
}
