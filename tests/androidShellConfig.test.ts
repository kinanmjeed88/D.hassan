import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(process.cwd());
const CAPACITOR_CONFIG = readFileSync(resolve(REPO_ROOT, 'capacitor.config.ts'), 'utf8');

describe('Android WebView shell config', () => {
  it('never captures the keyboard input — the captured connection kills Backspace app-wide', () => {
    // android.captureInput: true makes CapacitorWebView hand the IME a bare
    // BaseInputConnection instead of the WebView's own: no composing model,
    // no bidi model, no deleteSurroundingText — Backspace then deletes
    // nothing in EVERY field of the APK (browsers and other apps never take
    // that path, which is why it only shows inside the app). The option must
    // stay absent entirely so the safe default (off) cannot be flipped back
    // on by accident.
    expect(CAPACITOR_CONFIG).not.toMatch(/captureInput\s*:\s*true/);
    expect(CAPACITOR_CONFIG).not.toMatch(/"captureInput"\s*:\s*true/);
  });

  it('keeps WebView debugging disabled', () => {
    expect(CAPACITOR_CONFIG).toContain('webContentsDebuggingEnabled: false');
  });
});
