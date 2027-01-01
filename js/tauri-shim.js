/**
 * Tauri 2 橋接層（取代 Electron 的 desktop/preload.cjs）。
 *
 * 在 index.html 的 <script type="module" src="js/app.js"></script> 之前載入：
 *   <script src="js/tauri-shim.js"></script>
 *
 * 只有在 Tauri 環境（存在 window.__TAURI__.core.invoke 且尚未有 window.desktop）下生效，
 * 網頁版與 Electron 版完全不受影響。
 */
(() => {
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return;

  // 所有 Tauri 平台（Windows / macOS / Linux / Android / iOS）皆啟用無 5MB 上限的本機檔案儲存
  if (!window.tauriStorage) {
    window.tauriStorage = {
      get: (key) => invoke('storage_get', { key }),
      set: (key, value) => invoke('storage_set', { key, value }),
      remove: (key) => invoke('storage_remove', { key }),
      stats: () => invoke('storage_list_and_stats'),
    };
  }
  if (!window.tauriAppInfo) {
    window.tauriAppInfo = () => invoke('desktop_info');
  }

  if (window.desktop) return;
  const isMobileDevice =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (isMobileDevice) return;

  window.desktop = {
    info: () => invoke('desktop_info'),
    setConsent: (decision) => invoke('desktop_set_consent', { decision }),
    findSettings: () => invoke('desktop_find'),
    readSettings: (file) => invoke('desktop_read', { file }),
    chooseSettings: (defaultPath) => invoke('desktop_choose', { defaultPath: defaultPath ?? null }),
    saveSettings: (file, text, expectedMtimeMs) =>
      invoke('desktop_save', { file, text, expectedMtimeMs: expectedMtimeMs ?? null }),
    saveSettingsAs: (text, defaultPath) =>
      invoke('desktop_save_as', { text, defaultPath: defaultPath ?? null }),
    findWorkshop: () => invoke('desktop_workshop'),
    chooseWorkshop: () => invoke('desktop_workshop_choose'),
    revealWorkshop: (fileId) => invoke('desktop_workshop_reveal', { fileId }),
    revokeConsent: () => invoke('desktop_revoke'),
    checkUpdate: () => invoke('desktop_check_update'),
    revealSettings: (file) => invoke('desktop_reveal', { file }),
  };
})();
