/*
 * Kcalm для Windows (Electron).
 *
 * - Интерфейс тот же, что у сайта: собирается в dist-desktop и открывается по адресу app://kalorii/.
 * - Вход через Google идёт в обычном браузере (Google не пускает во встроенные окна), а код входа
 *   возвращается в приложение по ссылке kalorii://auth?code=…
 * - Иконка в трее: сколько съедено сегодня; закрытие окна прячет его в трей.
 * - Автообновление: новые версии берутся из GitHub Releases. Скачанное обновление ставится
 *   по кнопке «Обновить» в окне, само — когда окно свёрнуто в трей, или при выходе.
 *
 * Проверка без установки (npm run build:desktop, затем запуск из исходников):
 *   KCALM_DEV_USER_DATA=<папка> npx electron .
 * — отдельная папка данных, не трогает установленное приложение и ссылки kalorii://,
 *   а через несколько секунд «скачивается» ненастоящее обновление (перезапуск вместо установки).
 */
const { app, BrowserWindow, Tray, Menu, Notification, shell, ipcMain, protocol, net, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { autoUpdater } = require('electron-updater');

const APP_ID = 'app.kalorii.desktop';
const DEEP_LINK = 'kalorii';
const DIST = path.join(__dirname, '..', 'dist-desktop');
const ASSETS = path.join(__dirname, 'assets');
const START_URL = 'app://kalorii/';
// Данные приложения (дневник, вход, настройки) всегда в %APPDATA%\kalorii — как до переименования в Kcalm.
// Иначе Electron взял бы папку по новому названию, и после обновления всё бы «пропало».
// Только при запуске из исходников можно указать отдельную папку для проверки (см. выше).
const DEV_TEST_DIR = !app.isPackaged ? process.env.KCALM_DEV_USER_DATA : undefined;
app.setPath('userData', DEV_TEST_DIR || path.join(app.getPath('appData'), 'kalorii'));

const STATE_FILE = () => path.join(app.getPath('userData'), 'desktop-state.json');

/** @type {BrowserWindow | null} */
let win = null;
/** @type {Tray | null} */
let tray = null;
let quitting = false;
let updateReady = null; // версия, которая скачана и ждёт установки
let today = null; // { eaten, goal }
const pendingAuth = []; // ссылки kalorii://, пришедшие до готовности интерфейса

/* ---------------- маленькое хранилище состояния ---------------- */

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8'));
  } catch {
    return {};
  }
}
function writeState(patch) {
  try {
    fs.writeFileSync(STATE_FILE(), JSON.stringify({ ...readState(), ...patch }));
  } catch {
    /* не критично */
  }
}

/* ---------------- один экземпляр и ссылки kalorii:// ---------------- */

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const link = argv.find((a) => a.startsWith(`${DEEP_LINK}://`));
    if (link) handleDeepLink(link);
    showWindow();
  });
  app.whenReady().then(start);
}

if (DEV_TEST_DIR) {
  // проверочный запуск: ссылки kalorii:// остаются за установленным приложением
} else if (process.defaultApp) {
  // запуск из исходников (npm run desktop)
  app.setAsDefaultProtocolClient(DEEP_LINK, process.execPath, [path.resolve(process.argv[1])]);
} else {
  app.setAsDefaultProtocolClient(DEEP_LINK);
}

function handleDeepLink(link) {
  if (!link.startsWith(`${DEEP_LINK}://auth`)) return;
  if (win && !win.webContents.isLoading()) win.webContents.send('auth-callback', link);
  else pendingAuth.push(link);
}

/* ---------------- окно ---------------- */

function createWindow({ hidden }) {
  const saved = readState().bounds;
  win = new BrowserWindow({
    width: saved?.width ?? 1280,
    height: saved?.height ?? 820,
    x: saved?.x,
    y: saved?.y,
    minWidth: 380,
    minHeight: 560,
    title: 'Kcalm',
    backgroundColor: readState().theme === 'dark' ? '#0E1014' : '#F1F3F6',
    icon: path.join(ASSETS, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  if (saved?.maximized) win.maximize();

  win.loadURL(START_URL);
  win.once('ready-to-show', () => {
    if (hidden) return;
    win.show();
    if (win.isMinimized()) win.restore();
  });

  // все внешние ссылки — в обычный браузер, само окно никуда не уходит
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(START_URL)) return;
    e.preventDefault();
    if (/^https:\/\//.test(url)) shell.openExternal(url);
  });

  win.on('close', (e) => {
    const b = win.getNormalBounds();
    writeState({ bounds: { ...b, maximized: win.isMaximized() } });
    if (quitting) return;
    e.preventDefault();
    win.hide();
    const state = readState();
    if (!state.trayHintShown && tray) {
      tray.displayBalloon({
        title: 'Kcalm работает в трее',
        content: 'Окно свёрнуто сюда. Чтобы выйти совсем — правая кнопка по значку → «Выход».',
        iconType: 'info',
      });
      writeState({ trayHintShown: true });
    }
  });
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/* ---------------- трей ---------------- */

const fmt = (n) => Math.round(n).toLocaleString('ru-RU');

function updateTray() {
  if (!tray) return;
  const line = today ? `Сегодня: ${fmt(today.eaten)} из ${fmt(today.goal)} ккал` : 'Kcalm';
  tray.setToolTip(line);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: line, enabled: false },
      { type: 'separator' },
      { label: 'Открыть', click: showWindow },
      ...(updateReady
        ? [{ label: `Перезапустить и обновить до ${updateReady}`, click: () => installUpdate() }]
        : []),
      { type: 'separator' },
      { label: `Версия ${app.getVersion()}`, enabled: false },
      {
        label: 'Выход',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
}

/* ---------------- автообновление ---------------- */

/**
 * Перезапуск с установкой скачанного обновления.
 * silent — установщик без окон; hidden — после перезапуска окно остаётся в трее
 * (так, когда обновление ставится само из трея; по кнопке «Обновить» окно откроется снова).
 */
function installUpdate({ silent = false, hidden = silent } = {}) {
  quitting = true;
  writeState({ startHidden: hidden });
  if (DEV_TEST_DIR) {
    // проверочный запуск: устанавливать нечего, просто перезапускаемся
    app.relaunch();
    app.exit(0);
    return;
  }
  autoUpdater.quitAndInstall(silent, true);
}

/** Обновление скачано: сообщаем окну (там появится кнопка «Обновить») и трею */
function onUpdateDownloaded(version) {
  updateReady = version;
  updateTray();
  if (win && !win.isVisible()) {
    // окно в трее — обновляемся сразу и незаметно
    installUpdate({ silent: true });
    return;
  }
  win?.webContents.send('update-ready', { version });
  new Notification({
    title: 'Kcalm: обновление готово',
    body: `Версия ${version} скачана. Нажмите «Обновить» в окне приложения — или она установится, когда вы свернёте окно в трей.`,
  }).show();
}

function setupUpdates() {
  if (DEV_TEST_DIR) {
    // проверочный запуск: «скачиваем» ненастоящее обновление, если окно открыто
    // (из трея оно поставилось бы и перезапустилось снова — по кругу)
    setTimeout(() => win?.isVisible() && onUpdateDownloaded(`${app.getVersion()}-test`), 4000);
    return;
  }
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', (info) => onUpdateDownloaded(info.version));
  autoUpdater.on('error', (err) => console.error('update error', err?.message ?? err));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 3 * 60 * 60 * 1000);
}

/* ---------------- запуск ---------------- */

function start() {
  app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);

  // файлы интерфейса из dist-desktop по адресу app://kalorii/…
  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    let file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });

  // Поиск Open Food Facts пускает запросы только с адресов http(s)://, а приложение открыто
  // по адресу app://kalorii — разрешаем ему читать ответы именно этого сервиса.
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['https://search.openfoodfacts.org/*'] }, (details, callback) => {
    const headers = { ...details.responseHeaders };
    for (const k of Object.keys(headers)) if (k.toLowerCase() === 'access-control-allow-origin') delete headers[k];
    headers['Access-Control-Allow-Origin'] = ['app://kalorii'];
    callback({ responseHeaders: headers });
  });

  ipcMain.handle('open-external', (_e, url) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) return shell.openExternal(url);
  });
  ipcMain.handle('take-pending-auth', () => pendingAuth.splice(0));
  ipcMain.on('today', (_e, value) => {
    if (value && Number.isFinite(value.eaten) && Number.isFinite(value.goal)) {
      today = value;
      updateTray();
    }
  });
  ipcMain.handle('version', () => app.getVersion());
  // скачанное обновление: версия или null (окно могло загрузиться позже, чем пришло обновление)
  ipcMain.handle('update-state', () => updateReady);
  // кнопка «Обновить» в окне: ставим без окон установщика, после перезапуска окно открыто
  ipcMain.handle('install-update', () => {
    if (updateReady) installUpdate({ silent: true, hidden: false });
  });
  ipcMain.on('theme', (_e, theme) => {
    if (theme !== 'light' && theme !== 'dark') return;
    if (readState().theme !== theme) writeState({ theme });
    win?.setBackgroundColor(theme === 'dark' ? '#0E1014' : '#F1F3F6');
  });

  tray = new Tray(path.join(ASSETS, 'tray.png'));
  tray.on('click', showWindow);
  updateTray();

  const state = readState();
  const startHidden = !!state.startHidden || process.argv.includes('--hidden');
  if (state.startHidden) writeState({ startHidden: false });
  createWindow({ hidden: startHidden });

  // окно спрятали в трей, а обновление уже скачано — ставим без вопросов
  win.on('hide', () => {
    if (updateReady && !quitting) installUpdate({ silent: true });
  });

  // приложение запустили ссылкой kalorii://… (например, после входа в браузере)
  const link = process.argv.find((a) => a.startsWith(`${DEEP_LINK}://`));
  if (link) handleDeepLink(link);

  setupUpdates();
}

app.on('before-quit', () => {
  quitting = true;
});
app.on('window-all-closed', () => {
  /* остаёмся в трее */
});
