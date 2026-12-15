// events.js — デスクトップ各機能間の疎結合イベント定義。
export const DESKTOP_EVENTS = Object.freeze({
    APP_LAUNCH_REQUEST: 'desktop:app-launch-request',
    SHELF_APP_REGISTER: 'desktop:shelf-app-register',
    LAUNCHER_TOGGLE_REQUEST: 'desktop:launcher-toggle-request',
    LAUNCHER_CLOSE_REQUEST: 'desktop:launcher-close-request',
    QUICK_SETTINGS_TOGGLE_REQUEST: 'desktop:quick-settings-toggle-request',
    QUICK_SETTINGS_CLOSE_REQUEST: 'desktop:quick-settings-close-request'
});
export function emitDesktopEvent(type, detail = {}) {
    window.dispatchEvent(new CustomEvent(type, { detail }));
}
