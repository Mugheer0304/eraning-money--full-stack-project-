import type { Platform as PrismaPlatform } from "@prisma/client";
import type { PlatformKey } from "../../../shared/types";
import { badRequest } from "../utils/errors";

const toEnum: Record<PlatformKey, PrismaPlatform> = {
  youtube: "YOUTUBE",
  facebook: "FACEBOOK",
  instagram: "INSTAGRAM",
  adsense: "ADSENSE",
};

const fromEnum: Record<PrismaPlatform, PlatformKey> = {
  YOUTUBE: "youtube",
  FACEBOOK: "facebook",
  INSTAGRAM: "instagram",
  ADSENSE: "adsense",
};

export function platformEnum(key: PlatformKey): PrismaPlatform {
  return toEnum[key];
}

export function platformKey(value: PrismaPlatform): PlatformKey {
  return fromEnum[value];
}

const validKeys = new Set<PlatformKey>(Object.keys(toEnum) as PlatformKey[]);

export function assertPlatformKey(value: string): PlatformKey {
  if (!validKeys.has(value as PlatformKey)) {
    throw badRequest(`Unknown platform: ${value}`);
  }
  return value as PlatformKey;
}
