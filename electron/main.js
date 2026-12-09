// electron/main.js (ESM)
import { app, BrowserWindow, ipcMain } from 'electron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Determine app mode ('local' or 'cloud') from bundled app-mode.json or env
function loadAppMode() {
    const modeFile = path.join(__dirname, '..', 'app-mode.json');
    try {
        if (fs.existsSync(modeFile)) {
            const parsed = JSON.parse(fs.readFileSync(modeFile, 'utf8'));
            if (parsed?.mode === 'cloud' && parsed?.url) {
                return { mode: 'cloud', url: String(parsed.url) };
            }
        }
    } catch (err) {
        console.error('[Electron] Failed to read app-mode.json:', err.message);
    }
    if (process.env.ALLY_APP_URL) {
        return { mode: 'cloud', url: process.env.ALLY_APP_URL };
    }
    return { mode: 'local', url: null };
}

const appConfig = loadAppMode();

// Set up globals for server.js path resolution
global.IS_ELECTRON = true;
process.env.ALLY_USER_DATA_DIR = app.getPath('userData');

if (appConfig.mode === 'local') {
    await import('../server.js');
}

function isAllowedPopupUrl(url) {
    return (
        url.startsWith('http://localhost') ||
        url.startsWith('http://127.0.0.1') ||
        url.startsWith('https://ally.mrddubs.com') ||
        url.startsWith('https://accounts.spotify.com')
    );
}

function createWindow() {
    const win = new BrowserWindow({
        width: 1280,
        height: 900,
        title: appConfig.mode === 'cloud'
            ? "Ally's Stream Studio (Cloud) — Host Control Panel"
            : "Ally's Stream Studio — Host Control Panel",
        frame: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    win.setMenuBarVisibility(false);
    win.setMenu(null);

    // Allow in-app OAuth/local popups; open other external links in default browser
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (isAllowedPopupUrl(url)) {
            return { action: 'allow' };
        }
        import('electron').then(({ shell }) => shell.openExternal(url));
        return { action: 'deny' };
    });

    if (appConfig.mode === 'cloud') {
        win.loadURL(appConfig.url);
    } else {
        // Small delay to ensure local server is ready
        setTimeout(() => {
            const port = process.env.PORT || 4000;
            win.loadURL(`http://localhost:${port}/`);
        }, 1800);
    }
}

// Handle close/reload from UI
ipcMain.on('close-app', () => {
    app.quit();
});

ipcMain.on('reload-app', (event) => {
    const webContents = event.sender;
    const win = BrowserWindow.fromWebContents(webContents);
    if (win) {
        win.reload();
    }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
