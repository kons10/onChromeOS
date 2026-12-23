// shelf.js — ChromeOS Shelf（タスクバー）の初期化・ロジック

import { DESKTOP_EVENTS, emitDesktopEvent } from '../core/events.js';
import { readJSON, writeJSON } from '../core/storage.js';
import { APP_DEFS } from './apps.js';

const PINNED_APPS_STORAGE_KEY = 'chromeos-web-dummy.pinned-apps';

let activeLifecycle = null;
let pinnedAppIds = new Set();
let contextMenuEl = null;

/**
 * 永続化されたピン留めアプリID配列を正規化する。
 * 定義済みアプリ（APP_DEFS）に含まれないIDや重複は除外する。
 * @param {unknown} value
 * @param {Iterable<string>} [allowedIds]
 * @returns {string[]}
 */
export function normalizePinnedAppIds(value, allowedIds = Object.keys(APP_DEFS)) {
    if (!Array.isArray(value)) return [];
    const allowed = allowedIds instanceof Set ? allowedIds : new Set(allowedIds);
    const seen = new Set();
    const result = [];
    for (const id of value) {
        if (typeof id !== 'string' || !allowed.has(id) || seen.has(id)) continue;
        seen.add(id);
        result.push(id);
    }
    return result;
}

/**
 * シェルフにアプリを表示すべきか判定する（起動中またはピン留めのみ表示）。
 * @param {string | undefined} appId
 * @param {Iterable<string>} runningAppIds
 * @param {Iterable<string>} pinnedIds
 * @returns {boolean}
 */
export function shouldShowOnShelf(appId, runningAppIds, pinnedIds) {
    if (!appId) return false;
    const running = runningAppIds instanceof Set ? runningAppIds : new Set(runningAppIds);
    const pinned = pinnedIds instanceof Set ? pinnedIds : new Set(pinnedIds);
    return running.has(appId) || pinned.has(appId);
}

function loadPinnedApps() {
    const stored = readJSON(PINNED_APPS_STORAGE_KEY, []);
    pinnedAppIds = new Set(normalizePinnedAppIds(stored));
}

function savePinnedApps() {
    writeJSON(PINNED_APPS_STORAGE_KEY, [...pinnedAppIds]);
}

function getRunningAppIds() {
    const ids = new Set();
    document.querySelectorAll('.window[data-app-id]').forEach(el => {
        const appId = el.dataset.appId;
        if (appId) ids.add(appId);
    });
    return ids;
}

function ensureShelfButton(shelfCenter, { appId, title, icon }) {
    if (!shelfCenter || !appId || !title || !icon) return null;
    const existing = shelfCenter.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`);
    if (existing) {
        existing.dataset.pinned = pinnedAppIds.has(appId) ? 'true' : 'false';
        return existing;
    }

    const btn = document.createElement('md-icon-button');
    btn.className = 'shelf-app-btn';
    btn.dataset.appId = appId;
    btn.dataset.pinned = pinnedAppIds.has(appId) ? 'true' : 'false';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    const mdIcon = document.createElement('md-icon');
    mdIcon.className = 'shelf-icon';
    mdIcon.textContent = icon;
    btn.appendChild(mdIcon);
    shelfCenter.appendChild(btn);
    return btn;
}

/** 起動中またはピン留めのアプリだけがシェルフに残るように同期する。 */
function syncShelfApps() {
    const shelfCenter = document.querySelector('.shelf-center');
    if (!shelfCenter) return;

    const runningAppIds = getRunningAppIds();

    // 起動中でもピン留めでもないボタンを削除
    shelfCenter.querySelectorAll('.shelf-app-btn').forEach(btn => {
        const appId = btn.dataset.appId;
        if (!shouldShowOnShelf(appId, runningAppIds, pinnedAppIds)) {
            btn.remove();
            return;
        }
        btn.dataset.pinned = pinnedAppIds.has(appId) ? 'true' : 'false';
    });

    // ピン留め済みアプリがシェルフに無い場合は追加
    for (const appId of pinnedAppIds) {
        const def = APP_DEFS[appId];
        if (def) ensureShelfButton(shelfCenter, { appId: def.id, title: def.title, icon: def.icon });
    }

    updateActiveApp();
}

function updateActiveApp() {
    const focusedAppId = document.querySelector('.window.window-focused')?.dataset?.appId || '';
    document.querySelectorAll('.shelf-app-btn').forEach(btn => {
        btn.classList.toggle('active-app', btn.dataset.appId === focusedAppId);
    });
}

function closeContextMenu() {
    contextMenuEl?.remove();
    contextMenuEl = null;
}

function showContextMenu(anchorBtn, appId) {
    closeContextMenu();
    if (!APP_DEFS[appId]) return;

    const isPinned = pinnedAppIds.has(appId);
    const menu = document.createElement('div');
    menu.className = 'shelf-context-menu';
    menu.setAttribute('role', 'menu');

    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'shelf-context-menu-item';
    item.setAttribute('role', 'menuitem');
    item.textContent = isPinned ? 'ピン留めを解除' : 'ピン留め';
    item.addEventListener('click', () => {
        if (pinnedAppIds.has(appId)) {
            pinnedAppIds.delete(appId);
        } else {
            pinnedAppIds.add(appId);
        }
        savePinnedApps();
        syncShelfApps();
        closeContextMenu();
    });

    menu.appendChild(item);
    document.body.appendChild(menu);
    contextMenuEl = menu;

    const rect = anchorBtn.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left + (rect.width - menuRect.width) / 2, window.innerWidth - menuRect.width - 8));
    const top = Math.max(8, rect.top - menuRect.height - 8);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;

    item.focus();
}

/**
 * hasLargeWindow の変更を監視してシェルフモードを切り替え。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
function initShelfModeListener(lifecycle) {
    lifecycle.listen(window, 'shelf-mode-change', (e) => {
        syncShelfMode(Boolean(e.detail?.hasLarge));
    });
}

function syncShelfMode(hasLarge) {
    document.body.classList.toggle('shelf-large', hasLarge);
}

/** ステータスバーの日時を更新する。 */
function initClock(lifecycle) {
    const dateEl = document.querySelector('#shelf-date');
    const timeEl = document.querySelector('#shelf-time');
    if (!dateEl || !timeEl) return;

    function tick() {
        const now = new Date();
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
            'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        dateEl.textContent = `${months[now.getMonth()]} ${now.getDate()}`;
        timeEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    }

    tick();
    lifecycle.interval(tick, 10000);
}

/**
 * Network Information API と navigator.onLine から回線状態を表示。
 * connection API は Chromium 系でも環境により未実装の場合がある。
 */
function initNetworkStatus(lifecycle) {
    const icon = document.querySelector('#shelf-network-icon');
    const detail = document.querySelector('#shelf-network-detail');
    if (!icon || !detail) return;

    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;

    function update() {
        const online = navigator.onLine;
        const type = connection?.type;
        const effectiveType = connection?.effectiveType;
        const downlink = connection?.downlink;
        const rtt = connection?.rtt;

        let label = online ? 'オンライン' : 'オフライン';
        if (online && type && type !== 'unknown') {
            label = type === 'wifi' ? 'Wi-Fi' :
                type === 'cellular' ? 'モバイル回線' :
                type === 'ethernet' ? 'イーサネット' : type;
        } else if (online && effectiveType) {
            label = effectiveType.toUpperCase();
        }

        const metrics = [];
        if (online && Number.isFinite(downlink) && downlink > 0) {
            metrics.push(`下り約${downlink} Mbps`);
        }
        if (online && Number.isFinite(rtt) && rtt > 0) {
            metrics.push(`RTT ${rtt} ms`);
        }
        if (online && effectiveType) metrics.push(effectiveType.toUpperCase());

        icon.textContent = !online ? 'wifi_off' :
            type === 'cellular' ? 'signal_cellular_alt' :
            type === 'ethernet' ? 'lan' : 'wifi';
        detail.textContent = label;
        const description = [label, ...metrics];
        if (online && !connection) description.push('詳細な回線情報はこのブラウザでは取得できません');
        const tooltip = description.join(' · ');
        icon.title = tooltip;
        detail.title = tooltip;
        const pill = document.querySelector('.status-pill');
        pill?.classList.toggle('network-offline', !online);
        pill?.setAttribute('data-network-state', online ? 'online' : 'offline');
    }

    lifecycle.listen(window, 'online', update);
    lifecycle.listen(window, 'offline', update);
    if (connection?.addEventListener) {
        lifecycle.listen(connection, 'change', update);
    }
    update();
}

/**
 * Battery Status API から残量・充電状態・推定時間を表示。
 * getBattery() が未対応または拒否された場合は安全に非表示へフォールバック。
 */
function initBatteryStatus(lifecycle) {
    const icon = document.querySelector('#shelf-battery-icon');
    const detail = document.querySelector('#shelf-battery-detail');
    const group = document.querySelector('#shelf-battery');
    if (!icon || !detail || !group) return;

    function formatDuration(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0 || seconds === Infinity) return '';
        const minutes = Math.round(seconds / 60);
        if (minutes < 1) return '1分未満';
        const hours = Math.floor(minutes / 60);
        const remainingMinutes = minutes % 60;
        if (hours === 0) return `約${remainingMinutes}分`;
        return remainingMinutes ? `約${hours}時間${remainingMinutes}分` : `約${hours}時間`;
    }

    function update(battery) {
        const level = Math.round(battery.level * 100);
        const charging = battery.charging;
        const time = formatDuration(charging ? battery.chargingTime : battery.dischargingTime);

        detail.textContent = `${level}%`;
        icon.textContent = charging ? 'battery_charging_full' :
            level <= 15 ? 'battery_alert' :
            level <= 35 ? 'battery_3_bar' :
            level <= 60 ? 'battery_4_bar' :
            level <= 85 ? 'battery_5_bar' : 'battery_full';

        const description = [`バッテリー残量 ${level}%`, charging ? '充電中' : '放電中'];
        if (time) description.push(charging ? `満充電まで${time}` : `残り${time}`);
        const tooltip = description.join(' · ');
        icon.title = tooltip;
        detail.title = tooltip;
        group.setAttribute('aria-label', tooltip);
        group.hidden = false;
    }

    if (typeof navigator.getBattery !== 'function') {
        group.hidden = true;
        return;
    }

    navigator.getBattery().then(battery => {
        if (lifecycle.disposed) return;
        const refresh = () => update(battery);
        ['levelchange', 'chargingchange', 'chargingtimechange', 'dischargingtimechange']
            .forEach(type => lifecycle.listen(battery, type, refresh));
        refresh();
    }).catch(() => {
        group.hidden = true;
    });
}

/**
 * シェルフのアプリボタンのクリックを親コンテナで委譲して受け取る。
 */
function initAppButtons(lifecycle) {
    const shelfCenter = document.querySelector('.shelf-center');
    if (!shelfCenter) return;

    lifecycle.listen(shelfCenter, 'click', (event) => {
        const btn = event.target.closest('.shelf-app-btn');
        if (!btn || !shelfCenter.contains(btn)) return;
        closeContextMenu();
        emitDesktopEvent(DESKTOP_EVENTS.APP_LAUNCH_REQUEST, { appId: btn.dataset.appId });
    });
}

/** シェルフボタンの右クリックでピン留め/解除を行うメニューを管理。 */
function initShelfContextMenu(lifecycle) {
    const shelfCenter = document.querySelector('.shelf-center');
    if (!shelfCenter) return;

    lifecycle.listen(shelfCenter, 'contextmenu', (event) => {
        const btn = event.target.closest('.shelf-app-btn');
        if (!btn || !shelfCenter.contains(btn)) return;
        const appId = btn.dataset.appId;
        if (!appId || !APP_DEFS[appId]) return;
        event.preventDefault();
        showContextMenu(btn, appId);
    });

    lifecycle.listen(document, 'pointerdown', (event) => {
        if (!contextMenuEl) return;
        if (contextMenuEl.contains(event.target)) return;
        closeContextMenu();
    });

    lifecycle.listen(document, 'keydown', (event) => {
        if (event.key === 'Escape' && contextMenuEl) {
            closeContextMenu();
        }
    });

    lifecycle.add(closeContextMenu);
}

/** アクティブウィンドウに対応するシェルフボタンを更新。 */
function initActiveAppTracking(lifecycle) {
    lifecycle.listen(document, 'mousedown', updateActiveApp);
    lifecycle.listen(document, 'touchstart', updateActiveApp, { passive: true });
    lifecycle.listen(window, 'window-closed', (e) => {
        const appId = e.detail?.appId;
        document.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`)?.classList.remove('active-app');
        updateActiveApp();
    });
}

/** 動的に追加・削除されるシェルフボタンを管理。 */
function initDynamicShelfButtons(lifecycle) {
    lifecycle.listen(window, DESKTOP_EVENTS.SHELF_APP_REGISTER, event => {
        const { appId, title, icon } = event.detail || {};
        const shelfCenter = document.querySelector('.shelf-center');
        ensureShelfButton(shelfCenter, { appId, title, icon });
        updateActiveApp();
    });

    lifecycle.listen(window, 'window-closed', () => {
        syncShelfApps();
    });
}

export function initShelf(lifecycle) {
    if (!lifecycle || lifecycle.disposed || activeLifecycle === lifecycle) return;

    activeLifecycle = lifecycle;
    lifecycle.add(() => {
        if (activeLifecycle === lifecycle) activeLifecycle = null;
    });

    loadPinnedApps();
    initDynamicShelfButtons(lifecycle);
    initShelfContextMenu(lifecycle);
    initShelfModeListener(lifecycle);
    initClock(lifecycle);
    initNetworkStatus(lifecycle);
    initBatteryStatus(lifecycle);
    initAppButtons(lifecycle);
    initActiveAppTracking(lifecycle);
    syncShelfApps();
}
