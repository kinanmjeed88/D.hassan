import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Capacitor } from '@capacitor/core';

const RELEASES_API = 'https://api.github.com/repos/kinanmjeed88/D.hassan/releases/latest';
const RELEASE_DOWNLOAD_PREFIX = '/kinanmjeed88/D.hassan/releases/download/';

interface GithubRelease {
  tag_name?: unknown;
  assets?: unknown;
}

export interface AndroidUpdate {
  version: string;
  downloadUrl: string;
}

/** A GitHub-hosted web bundle update; native Android code is not replaced. */
export async function checkAndroidUpdate(currentAppVersion: string): Promise<AndroidUpdate | null> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return null;

  // Mark the running bundle ready so the native updater can keep it or roll it back.
  // This lifecycle call should not prevent checking GitHub if the plugin has a hiccup.
  await CapacitorUpdater.notifyAppReady().catch(() => undefined);

  const response = await fetch(RELEASES_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`release-check-failed:${response.status}`);

  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('tag_name' in payload) || !('assets' in payload)) {
    throw new Error('invalid-release-metadata');
  }

  const release = payload as GithubRelease;
  const version = parseReleaseVersion(release.tag_name);
  const installedVersion = parseReleaseVersion(currentAppVersion);
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const bundle = assets.find(
    (asset): asset is { name: string; browser_download_url: string } =>
      !!asset &&
      typeof asset === 'object' &&
      'name' in asset &&
      asset.name === 'echo-web-update.zip' &&
      'browser_download_url' in asset &&
      typeof asset.browser_download_url === 'string',
  );
  const downloadUrl = bundle?.browser_download_url;

  if (!version || !installedVersion) throw new Error('invalid-release-version');
  if (!downloadUrl) throw new Error('release-bundle-not-found');
  if (compareVersions(version, installedVersion) <= 0) return null;
  if (!isTrustedReleaseAssetUrl(downloadUrl)) throw new Error('untrusted-release-asset');
  return { version, downloadUrl };
}

/** Downloads the release bundle from GitHub, installs it and reloads the web view in-app. */
export async function installAndroidUpdate(update: AndroidUpdate): Promise<void> {
  if (!isTrustedReleaseAssetUrl(update.downloadUrl) || !parseReleaseVersion(update.version)) {
    throw new Error('invalid-update-package');
  }
  const bundle = await CapacitorUpdater.download({ url: update.downloadUrl, version: update.version });
  await CapacitorUpdater.set({ id: bundle.id });
}

function parseReleaseVersion(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const version = value.trim().replace(/^v/i, '');
  return parseSemver(version) ? version : null;
}

interface SemanticVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (string | number)[];
  readonly buildMetadata: readonly string[];
}

function parseSemver(value: string): SemanticVersion | null {
  const match =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(
      value,
    );
  if (!match) return null;
  const prereleaseParts = match[4]?.split('.') ?? [];
  if (prereleaseParts.some((part) => /^\d+$/.test(part) && part.length > 1 && part.startsWith('0'))) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: prereleaseParts.map((part) => (/^\d+$/.test(part) ? Number(part) : part)),
    buildMetadata: match[5]?.split('.') ?? [],
  };
}

/** Semantic ordering with a build-number tie-breaker for this app's release tags. */
export function compareVersions(left: string, right: string): number {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return 0;

  for (const key of ['major', 'minor', 'patch'] as const) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
  }
  if (a.prerelease.length === 0 && b.prerelease.length > 0) return 1;
  if (a.prerelease.length > 0 && b.prerelease.length === 0) return -1;
  for (let index = 0; index < Math.max(a.prerelease.length, b.prerelease.length); index += 1) {
    const leftPart = a.prerelease[index];
    const rightPart = b.prerelease[index];
    if (leftPart === undefined || rightPart === undefined) return leftPart === undefined ? -1 : 1;
    if (leftPart === rightPart) continue;
    if (typeof leftPart === 'number' && typeof rightPart === 'number') {
      return leftPart < rightPart ? -1 : 1;
    }
    if (typeof leftPart === 'number') return -1;
    if (typeof rightPart === 'number') return 1;
    return leftPart < rightPart ? -1 : 1;
  }

  // Our Android release tags append the GitHub Actions run number as SemVer
  // build metadata (for example, 1.0.3+7). SemVer normally ignores this field,
  // but treating it as a tie-breaker lets an APK built from package.json (1.0.3)
  // discover the corresponding published bundle and supports build-only releases.
  return compareIdentifiers(a.buildMetadata, b.buildMetadata);
}

function compareIdentifiers(left: readonly string[], right: readonly string[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index];
    const b = right[index];
    if (a === undefined || b === undefined) return a === undefined ? -1 : 1;
    if (a === b) continue;
    const aNumeric = /^\d+$/.test(a);
    const bNumeric = /^\d+$/.test(b);
    if (aNumeric && bNumeric) return BigInt(a) < BigInt(b) ? -1 : 1;
    if (aNumeric !== bNumeric) return aNumeric ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return 0;
}

function isTrustedReleaseAssetUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith(RELEASE_DOWNLOAD_PREFIX)
    );
  } catch {
    return false;
  }
}
