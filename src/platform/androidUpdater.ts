import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Capacitor } from '@capacitor/core';

const RELEASES_API = 'https://api.github.com/repos/kinanmjeed88/D.hassan/releases/latest';

interface GithubRelease {
  tag_name?: string;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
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

  // The app version baked into the APK is authoritative for whether a release is
  // newer. The plugin's current bundle metadata can be absent/throw on first launch;
  // do not let that stop the release check.
  const response = await fetch(RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`release-check-failed:${response.status}`);

  const release = (await response.json()) as GithubRelease;
  const version = release.tag_name?.replace(/^v/, '');
  const bundle = release.assets?.find((asset) => asset.name === 'echo-web-update.zip');
  const downloadUrl = bundle?.browser_download_url;
  const installedVersion = currentAppVersion;

  if (!version || !downloadUrl || compareVersions(version, installedVersion) <= 0) return null;
  return { version, downloadUrl };
}

/** Downloads the release bundle from GitHub, installs it and reloads the web view in-app. */
export async function installAndroidUpdate(update: AndroidUpdate): Promise<void> {
  const bundle = await CapacitorUpdater.download({ url: update.downloadUrl, version: update.version });
  await CapacitorUpdater.set({ id: bundle.id });
}

function compareVersions(left: string, right: string): number {
  const parse = (value: string): number[] => value.split(/[.+-]/).map((part) => Number(part) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}
