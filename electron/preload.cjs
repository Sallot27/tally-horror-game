// Exposes a tiny, read-only bridge to the game. The username stays on this computer:
// the game only shows it on in-game posters and walls, it is never sent anywhere.
const { contextBridge, ipcRenderer } = require('electron');
const os = require('os');
let username = 'E';
try { username = os.userInfo().username || 'E'; } catch (e) { /* keep default */ }
contextBridge.exposeInMainWorld('tallyHost', { username, quit: () => ipcRenderer.send('tally-quit') });
