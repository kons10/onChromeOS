// shelf.js — ChromeOS Shelf（タスクバー）の初期化・ロジック

import { DESKTOP_EVENTS, emitDesktopEvent } from '../core/events.js';

/**
 * hasLargeWindow の変更を監視してシェルフモードを切り替え。
 * window-manager.js 側で shelf-mode-change カスタムイベントをdispatchする。
 */
function initShelfModeListener() {
    window.addEventListener('shelf-mode-change', (e) => {
        syncShelfMode(e.detail.hasLarge);
    });
}

/**
 * body.shelf-large クラスを切り替え、シェルフの角丸モードを変更。
 * @param {boolean} hasLarge - 最大化ウィンドウが存在するか
 */
function syncShelfMode(hasLarge) {
    if (hasLarge) {
        document.body.classList.add('shelf-large');
    } else {
        document.body.classList.remove('shelf-large');
    }
}

/**
 * ステータスバーの日時をリアルタイムで更新。
 */
function initClock() {
    const dateEl = document.querySelector('#shelf-date');
    const timeEl = document.querySelector('#shelf-time');
    if (!dateEl || !timeEl) return;

    function tick() {
        const now = new Date();
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                         'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        dateEl.textContent = `${months[now.getMonth()]} ${now.getDate()}`;

        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        timeEl.textContent = `${hours}:${minutes}`;
    }

    tick();
    setInterval(tick, 10000); // 10秒ごとに更新
}

/**
 * シェルフのアプリボタンとウィンドウを連携させる。
 * 起動処理（作成/復元/フォーカス）は launcher.js の openApp に集約。
 */
function initAppButtons() {
    const buttons = document.querySelectorAll('.shelf-app-btn');

    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            emitDesktopEvent(DESKTOP_EVENTS.APP_LAUNCH_REQUEST, { appId: btn.dataset.appId });
        });
    });
}

/**
 * アクティブウィンドウに対応するシェルフボタンのインジケーターを更新。
 */
function initActiveAppTracking() {
    const updateActiveApp = () => {
        // focusedウィンドウのapp-idを取得
        const focusedWindow = document.querySelector('.window.window-focused');
        const focusedAppId = focusedWindow?.dataset?.appId || '';

        // シェルフボタンのactive-appクラスを更新
        document.querySelectorAll('.shelf-app-btn').forEach(btn => {
            if (btn.dataset.appId === focusedAppId) {
                btn.classList.add('active-app');
            } else {
                btn.classList.remove('active-app');
            }
        });
    };

    document.addEventListener('mousedown', updateActiveApp);
    document.addEventListener('touchstart', updateActiveApp, { passive: true });
    
    // ウィンドウが閉じられた時の追従
    window.addEventListener('window-closed', (e) => {
        const appId = e.detail.appId;
        const btn = document.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`);
        if (btn) {
            btn.classList.remove('active-app');
        }
        updateActiveApp();
    });
}

/**
 * シェルフシステム全体を初期化。
 */
function initDynamicShelfButtons() {
    window.addEventListener(DESKTOP_EVENTS.SHELF_APP_REGISTER, event => {
        const { appId, title, icon } = event.detail || {};
        if (!appId || !title || !icon) return;
        const shelfCenter = document.querySelector('.shelf-center');
        if (!shelfCenter || shelfCenter.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`)) return;
        const btn = document.createElement('md-icon-button');
        btn.className = 'shelf-app-btn';
        btn.dataset.appId = appId;
        btn.title = title;
        btn.setAttribute('aria-label', title);
        btn.innerHTML = `<md-icon class="shelf-icon">${icon}</md-icon>`;
        btn.addEventListener('click', () => {
            emitDesktopEvent(DESKTOP_EVENTS.APP_LAUNCH_REQUEST, { appId });
        });
        shelfCenter.appendChild(btn);
    });
    window.addEventListener('window-closed', event => {
        const appId = event.detail?.appId;
        if (!appId?.startsWith('app-')) return;
        document.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`)?.remove();
    });
}

export function initShelf() {
    initDynamicShelfButtons();
    initShelfModeListener();
    initClock();
    initAppButtons();
    initActiveAppTracking();
}
