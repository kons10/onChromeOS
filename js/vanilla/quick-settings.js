// quick-settings.js — クイック設定パネル
// UI と操作感は維持し、状態管理・永続化を core に委譲する。

import { readJSON, writeJSON } from '../core/storage.js';
import { createStore } from '../core/store.js';
import { DESKTOP_EVENTS } from '../core/events.js';

let lifecycle = null;

const STORAGE_KEY = 'chromeos-web-dummy.quick-settings';
const DEFAULT_STATE = { wifi: true, bluetooth: true, dark: false };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const settingsStore = createStore(DEFAULT_STATE);
let state = settingsStore.getState();
let isOpen = false;

let panelEl = null;
let pillEl = null;
let els = { time: null, date: null, wifi: null, bluetooth: null, dark: null };

function loadState() {
    const stored = readJSON(STORAGE_KEY, DEFAULT_STATE);
    const normalized = Object.fromEntries(
        Object.keys(DEFAULT_STATE).map(key => [key, typeof stored?.[key] === 'boolean' ? stored[key] : DEFAULT_STATE[key]])
    );
    state = settingsStore.setState(normalized);
}

function saveState() {
    writeJSON(STORAGE_KEY, state);
}

function updateSetting(key, value) {
    state = settingsStore.setState({ ...state, [key]: Boolean(value) });
    saveState();
    applyState();
}

function formatClock(now) {
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return {
        time: `${hours}:${minutes}`,
        date: `${DAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}`
    };
}

function updatePanelClock() {
    if (!els.time) return;
    const { time, date } = formatClock(new Date());
    els.time.textContent = time;
    els.date.textContent = date;
}

/** 現在の状態をUI（bodyクラス・スイッチ・シェルフアイコン）へ反映 */
function applyState() {
    document.body.classList.toggle('dark-theme', state.dark);

    if (els.wifi) els.wifi.selected = state.wifi;
    if (els.bluetooth) els.bluetooth.selected = state.bluetooth;
    if (els.dark) els.dark.selected = state.dark;

    if (pillEl) {
        pillEl.classList.toggle('wifi-off', !state.wifi);
        pillEl.setAttribute('aria-expanded', String(isOpen));
    }
}

function resetPanel() {
    isOpen = false;
    panelEl?.remove();
    panelEl = null;
    els = { time: null, date: null, wifi: null, bluetooth: null, dark: null };
    if (pillEl) {
        pillEl.setAttribute('aria-expanded', 'false');
    }
}

function buildPanel() {
    if (panelEl) return;

    panelEl = document.createElement('section');
    panelEl.className = 'quick-settings-panel';
    panelEl.setAttribute('role', 'dialog');
    panelEl.setAttribute('aria-label', 'クイック設定');
    panelEl.setAttribute('aria-hidden', 'true');
    panelEl.innerHTML = `
        <div class="qs-clock">
            <div class="qs-time"></div>
            <div class="qs-date"></div>
        </div>
        <div class="qs-rows">
            <div class="qs-row">
                <span class="qs-row-label">Wi-Fi</span>
                <md-switch data-qs="wifi"></md-switch>
            </div>
            <div class="qs-row">
                <span class="qs-row-label">Bluetooth</span>
                <md-switch data-qs="bluetooth"></md-switch>
            </div>
            <div class="qs-row">
                <span class="qs-row-label">ダークテーマ</span>
                <md-switch data-qs="dark"></md-switch>
            </div>
        </div>
    `;
    document.body.appendChild(panelEl);

    els.time = panelEl.querySelector('.qs-time');
    els.date = panelEl.querySelector('.qs-date');
    els.wifi = panelEl.querySelector('[data-qs="wifi"]');
    els.bluetooth = panelEl.querySelector('[data-qs="bluetooth"]');
    els.dark = panelEl.querySelector('[data-qs="dark"]');

    listen(els.wifi, 'change', () => updateSetting('wifi', els.wifi.selected));
    listen(els.bluetooth, 'change', () => updateSetting('bluetooth', els.bluetooth.selected));
    listen(els.dark, 'change', () => updateSetting('dark', els.dark.selected));
}

export function openQuickSettings() {
    if (lifecycle?.disposed) return;
    buildPanel();
    if (isOpen) return;
    isOpen = true;
    updatePanelClock();
    applyState();
    panelEl.classList.add('open');
    panelEl.setAttribute('aria-hidden', 'false');
    els.wifi.focus();
}

export function closeQuickSettings() {
    if (!isOpen || !panelEl) return;
    isOpen = false;
    panelEl.classList.remove('open');
    panelEl.setAttribute('aria-hidden', 'true');
    applyState();
}

export function toggleQuickSettings() {
    if (isOpen) closeQuickSettings();
    else openQuickSettings();
}

/** クイック設定を初期化：状態の読込・シェルフの pill への開閉イベント登録。 */
function listen(target, type, listener, options) {
    if (lifecycle) lifecycle.listen(target, type, listener, options);
    else target.addEventListener(type, listener, options);
}

/**
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle> | null} ownerLifecycle
 */
export function initQuickSettings(ownerLifecycle = null) {
    if (ownerLifecycle?.disposed) return;
    if (ownerLifecycle && lifecycle === ownerLifecycle) return;

    lifecycle = ownerLifecycle;
    if (lifecycle) {
        lifecycle.add(() => {
            if (lifecycle === ownerLifecycle) {
                resetPanel();
                pillEl = null;
                lifecycle = null;
            }
        });
    }

    listen(window, DESKTOP_EVENTS.QUICK_SETTINGS_TOGGLE_REQUEST, toggleQuickSettings);
    listen(window, DESKTOP_EVENTS.QUICK_SETTINGS_CLOSE_REQUEST, closeQuickSettings);
    loadState();

    pillEl = document.querySelector('.status-pill');
    if (!pillEl) {
        console.warn('Status pill (.status-pill) not found');
        return;
    }

    pillEl.setAttribute('role', 'button');
    pillEl.setAttribute('tabindex', '0');
    pillEl.setAttribute('aria-haspopup', 'dialog');

    listen(pillEl, 'click', (event) => {
        event.stopPropagation();
        toggleQuickSettings();
    });
    listen(pillEl, 'keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            toggleQuickSettings();
        }
    });

    listen(document, 'pointerdown', (event) => {
        if (!isOpen) return;
        if (panelEl?.contains(event.target) || pillEl?.contains(event.target)) return;
        closeQuickSettings();
    });

    if (lifecycle) {
        lifecycle.interval(() => {
            if (isOpen) updatePanelClock();
        }, 1000);
    } else {
        window.setInterval(() => {
            if (isOpen) updatePanelClock();
        }, 1000);
    }

    applyState();
}
