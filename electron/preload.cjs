// Мост между интерфейсом и Electron: только то, что нужно приложению, без доступа к Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kalorii', {
  desktop: true,
  /** открыть https-ссылку в обычном браузере (вход через Google) */
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  /** ссылки kalorii://auth?code=…, пришедшие, пока интерфейс загружался */
  takePendingAuth: () => ipcRenderer.invoke('take-pending-auth'),
  /** подписка на новые ссылки kalorii://auth?code=… */
  onAuthCallback: (cb) => {
    const listener = (_e, url) => cb(url);
    ipcRenderer.on('auth-callback', listener);
    return () => ipcRenderer.removeListener('auth-callback', listener);
  },
  /** сколько съедено сегодня — для подсказки у значка в трее */
  setToday: (eaten, goal) => ipcRenderer.send('today', { eaten, goal }),
  version: () => ipcRenderer.invoke('version'),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  /** обновление скачано и ждёт установки: { version } */
  onUpdateReady: (cb) => {
    const listener = (_e, info) => cb(info);
    ipcRenderer.on('update-ready', listener);
    return () => ipcRenderer.removeListener('update-ready', listener);
  },
  /** версия скачанного обновления или null */
  getUpdateState: () => ipcRenderer.invoke('update-state'),
  /** перезапустить приложение и установить скачанное обновление */
  installUpdate: () => ipcRenderer.invoke('install-update'),
});
