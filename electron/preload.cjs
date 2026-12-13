'use strict';

/**
 * Preload bridge. Exposes a narrow, explicitly enumerated API to the renderer.
 * No `ipcRenderer` object, no `require`, no filesystem module leaks through.
 */

const { contextBridge, ipcRenderer } = require('electron');

/** Normalises payloads to a plain byte array so structured cloning stays cheap. */
function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return Uint8Array.from(data);
  throw new TypeError('expected binary payload');
}

contextBridge.exposeInMainWorld('echoBridge', {
  platform: 'desktop',

  saveExport: (fileName, data, mimeType) =>
    ipcRenderer.invoke('echo:save-export', {
      fileName: String(fileName),
      data: toBytes(data),
      mimeType: String(mimeType || 'application/octet-stream'),
    }),

  saveBackup: (fileName, data) =>
    ipcRenderer.invoke('echo:save-backup', { fileName: String(fileName), data: toBytes(data) }),

  pickFile: (accept) => ipcRenderer.invoke('echo:pick-file', { accept: String(accept || '.zip') }),

  saveBatch: (files) =>
    ipcRenderer.invoke('echo:save-batch', {
      files: (Array.isArray(files) ? files : []).map((file) => ({
        path: String(file.path),
        bytes: toBytes(file.bytes),
      })),
    }),

  revealPath: (targetPath) => ipcRenderer.invoke('echo:reveal-path', { targetPath: String(targetPath) }),

  appVersion: () => ipcRenderer.invoke('echo:app-version'),
});
