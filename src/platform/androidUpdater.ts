import { AppUpdate, AppUpdateAvailability } from '@capawesome/capacitor-app-update';
import { Capacitor } from '@capacitor/core';

const RELEASES_API = 'https://api.github.com/repos/kinanmjeed88/D.hassan/releases/latest';

interface GithubRelease {
  tag_name?: string;
}

export interface AndroidUpdate {
  version: string;
}

/**
 * Checks Play Core for a real update offered by Google Play.
 * GitHub Releases provides the human-readable version label; it does not host
 * the install payload for this Play-managed in-app update flow.
 */
export async function checkAndroidUpdate(): Promise<AndroidUpdate | null> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return null;
  const info = await AppUpdate.getAppUpdateInfo();
  if (info.updateAvailability !== AppUpdateAvailability.UPDATE_AVAILABLE) return null;

  const response = await fetch(RELEASES_API.replace('/latest', '?per_page=100'), {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`release-check-failed:${response.status}`);
  const releases = (await response.json()) as GithubRelease[];
  const buildCode = info.availableVersionCode;
  const matchingRelease = buildCode
    ? releases.find((release) => release.tag_name?.split('+')[1] === buildCode)
    : undefined;
  const version = matchingRelease?.tag_name?.replace(/^v/, '').split('+')[0];
  return { version: version ?? `build ${buildCode ?? 'available'}` };
}

/** Starts Google's native Play in-app update flow; no external APK installer is launched. */
export async function installAndroidUpdate(): Promise<void> {
  const info = await AppUpdate.getAppUpdateInfo();
  if (info.updateAvailability !== AppUpdateAvailability.UPDATE_AVAILABLE) {
    throw new Error('update-no-longer-available');
  }
  if (info.immediateUpdateAllowed) {
    await AppUpdate.performImmediateUpdate();
    return;
  }
  if (info.flexibleUpdateAllowed) {
    await AppUpdate.startFlexibleUpdate();
    await AppUpdate.completeFlexibleUpdate();
    return;
  }
  throw new Error('play-in-app-update-not-allowed');
}
