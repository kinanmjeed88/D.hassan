/**
 * Clipboard operations for the narrative editors.
 *
 * The toolbar exposes cut/copy/paste as buttons next to the formatting tools,
 * so each action prefers the editing-context command (works in Electron and the
 * Android WebView without permission prompts) and falls back to the async
 * Clipboard API where that command is unavailable.
 */

/** `true` when the current selection could be copied. */
export async function copySelection(): Promise<boolean> {
  const text = window.getSelection()?.toString() ?? '';
  if (text === '') return false;
  try {
    // Inside `contentEditable` this writes the selection to the system
    // clipboard synchronously, in every shell the app ships on.
    if (document.execCommand?.('copy')) return true;
  } catch {
    // Falls through to the async Clipboard API.
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Cuts the selection. `removeSelection` is the editor's own deletion, used when
 * the legacy command is unavailable and only the clipboard half succeeded.
 */
export async function cutSelection(removeSelection: () => void): Promise<boolean> {
  try {
    if (document.execCommand?.('cut')) return true;
  } catch {
    // Falls through to copy + delete.
  }
  const copied = await copySelection();
  if (!copied) return false;
  removeSelection();
  return true;
}

/**
 * Reads plain text from the clipboard.
 *
 * Returns `null` when the platform refuses the read (permission denied or an
 * unsupported WebView): the caller then falls back to the browser's own paste.
 */
export async function readClipboardText(): Promise<string | null> {
  try {
    const text = await navigator.clipboard.readText();
    return text.replace(/\r\n?/g, '\n');
  } catch {
    return null;
  }
}

/** Asks the focused editor to run the browser's native paste pipeline. */
export function requestNativePaste(): void {
  try {
    document.execCommand?.('paste');
  } catch {
    // Blocked: the clinician can still paste with Ctrl+V / long-press.
  }
}
