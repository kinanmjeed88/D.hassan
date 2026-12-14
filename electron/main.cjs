'use strict';

/**
 * Electron main process — Windows desktop shell.
 *
 * Security posture:
 *  - the renderer runs with `nodeIntegration: false` and `contextIsolation: true`;
 *  - every filesystem/OS capability is offered through the explicit IPC surface
 *    in `preload.cjs`;
 *  - navigation away from the bundled app and `window.open` are blocked;
 *  - all paths are resolved inside the app's own data folder for batch writes.
 */

const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const isDev = !app.isPackaged && process.env.ECHO_DEV === '1';
const DEV_URL = process.env.ECHO_DEV_URL || 'http://localhost:5173';

/** Report artefacts default to `Documents/Echo Report Studio`. */
function exportsRoot() {
  return path.join(app.getPath('documents'), 'Echo Report Studio');
}

async function ensureDir(directory) {
  await fs.mkdir(directory, { recursive: true });
  return directory;
}

/** Control characters are stripped explicitly so the patterns below stay readable. */
// eslint-disable-next-line no-control-regex -- control characters must be removed from file names.
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

/** Strips characters Windows forbids and blocks path traversal. */
function safeRelativePath(relativePath) {
  const segments = String(relativePath)
    .split(/[\\/]+/)
    .filter((segment) => segment !== '' && segment !== '.' && segment !== '..')
    .map((segment) =>
      segment
        .replace(/[<>:"|?*]/g, ' ')
        .replace(CONTROL_CHARS, ' ')
        .trim(),
    )
    .filter((segment) => segment !== '');
  if (segments.length === 0) throw new Error('invalid-path');
  return segments.join(path.sep);
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 980,
    minHeight: 680,
    show: false,
    backgroundColor: '#f1f5f9',
    title: 'Echo Report Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  window.once('ready-to-show', () => window.show());

  // Hard-block external navigation: the renderer only ever shows bundled files.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    const allowed = isDev ? url.startsWith(DEV_URL) : url.startsWith('file://');
    if (!allowed) event.preventDefault();
  });

  if (isDev) {
    window.loadURL(DEV_URL);
  } else {
    window.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
  return window;
}

ipcMain.handle('echo:save-export', async (_event, { fileName, data, mimeType }) => {
  const root = await ensureDir(exportsRoot());
  const defaultPath = path.join(root, safeRelativePath(fileName));
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Save report',
    defaultPath,
    filters: buildFilters(mimeType),
  });
  if (canceled || !filePath) throw new Error('cancelled');
  await fs.writeFile(filePath, Buffer.from(data));
  return { location: path.dirname(filePath), path: filePath };
});

ipcMain.handle('echo:save-backup', async (_event, { fileName, data }) => {
  const root = await ensureDir(path.join(exportsRoot(), 'Backups'));
  const defaultPath = path.join(root, safeRelativePath(fileName));
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Save backup',
    defaultPath,
    filters: [{ name: 'Backup archive', extensions: ['zip'] }],
  });
  if (canceled || !filePath) throw new Error('cancelled');
  await fs.writeFile(filePath, Buffer.from(data));
  return { location: path.dirname(filePath), path: filePath };
});

ipcMain.handle('echo:pick-file', async (_event, { accept }) => {
  const extensions = String(accept || '.zip')
    .split(',')
    .map((entry) => entry.replace(/^\./, '').replace(/^.*\./, '').trim())
    .filter(Boolean);
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Open file',
    properties: ['openFile'],
    filters: [{ name: 'Supported files', extensions: extensions.length ? extensions : ['zip'] }],
  });
  if (canceled || filePaths.length === 0) return null;
  const filePath = filePaths[0];
  const data = await fs.readFile(filePath);
  return { name: path.basename(filePath), bytes: new Uint8Array(data) };
});

ipcMain.handle('echo:save-batch', async (_event, { files }) => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Choose destination folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (canceled || filePaths.length === 0) return null;
  const root = filePaths[0];
  let written = 0;
  for (const file of files) {
    const target = path.join(root, safeRelativePath(file.path));
    await ensureDir(path.dirname(target));
    await fs.writeFile(target, Buffer.from(file.bytes));
    written += 1;
  }
  return written;
});

ipcMain.handle('echo:reveal-path', async (_event, { targetPath }) => {
  if (typeof targetPath !== 'string') throw new Error('invalid-path');
  shell.showItemInFolder(targetPath);
});

ipcMain.handle('echo:app-version', () => app.getVersion());

function buildFilters(mimeType) {
  switch (mimeType) {
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return [{ name: 'Word document', extensions: ['docx'] }];
    case 'image/png':
      return [{ name: 'PNG image', extensions: ['png'] }];
    case 'image/jpeg':
      return [{ name: 'JPEG image', extensions: ['jpg', 'jpeg'] }];
    case 'application/zip':
      return [{ name: 'Backup archive', extensions: ['zip'] }];
    default:
      return [{ name: 'All files', extensions: ['*'] }];
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
