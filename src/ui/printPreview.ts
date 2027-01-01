/**
 * On-demand painting of the hidden print layer.
 *
 * The print canvas used to repaint on every keystroke — a full A4 bitmap on
 * the main thread while the Android keyboard holds a live IME connection.
 * That stall desyncs the keyboard's surrounding-text model and Backspace
 * stops deleting (typing survives because insertions re-open a composition).
 * The preview now paints only when a print is actually requested: the print
 * flow calls `refreshPrintPreview()` right before the system dialog takes its
 * snapshot, and a `beforeprint` listener covers the shells that fire it.
 */

type PrintPreviewPainter = () => void;

let painter: PrintPreviewPainter | null = null;

/** Registers the mounted print preview's painter (or clears it on unmount). */
export function setPrintPreviewPainter(next: PrintPreviewPainter | null): void {
  painter = next;
}

/**
 * Paints the print layer synchronously with the report currently on screen.
 * A no-op when the editor is not mounted (printing is only offered there).
 */
export function refreshPrintPreview(): void {
  painter?.();
}
