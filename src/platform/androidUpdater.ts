import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';

const RELEASES_API = 'https://api.github.com/repos/kinanmjeed88/D.hassan/releases/latest';
const APK_FILE = 'echo-report-update.apk';

interface GithubRelease {
  tag_name?: string;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
}

export interface AndroidUpdate {
  version: string;
  downloadUrl: string;
}

/** Checks the public GitHub release and installs its APK through Android's installer. */
export async function checkAndroidUpdate(currentVersion: string): Promise<AndroidUpdate | null> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return null;
  const response = await fetch(RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`release-check-failed:${response.status}`);

  const release = (await response.json()) as GithubRelease;
  const version = release.tag_name?.replace(/^v/, '').split('+')[0];
  const apk = release.assets?.find((asset) => asset.name?.endsWith('.apk'));
  if (!version || !apk?.browser_download_url || compareVersions(version, currentVersion) <= 0) return null;
  return { version, downloadUrl: apk.browser_download_url };
}

/** Downloads the APK into app-private cache and hands it to Android's package installer. */
export async function downloadAndInstallAndroidUpdate(update: AndroidUpdate): Promise<void> {
  const response = await fetch(update.downloadUrl, { cache: 'no-store' });
  if (!response.ok) throw new Error(`update-download-failed:${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error('update-download-empty');

  const base64 = bytesToBase64(bytes);
  const file = await Filesystem.writeFile({
    path: APK_FILE,
    data: base64,
    directory: Directory.Cache,
    recursive: true,
  });
  await FileOpener.open({ filePath: file.uri, contentType: 'application/vnd.android.package-archive' });
}

function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
