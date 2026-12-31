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
  if (window.desktop) return;
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
  const invoke = window.__TAURI__?.core?.invoke;
  if (typeof invoke !== 'function') return;

  window.desktop = {
    info: () => invoke('desktop_info'),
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
