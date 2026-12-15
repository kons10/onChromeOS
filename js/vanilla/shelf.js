// shelf.js — ChromeOS Shelf（タスクバー）の初期化・ロジック

import { DESKTOP_EVENTS, emitDesktopEvent } from '../core/events.js';

let activeLifecycle = null;

/**
 * hasLargeWindow の変更を監視してシェルフモードを切り替え。
 * window-manager.js 側で shelf-mode-change カスタムイベントをdispatchする。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
function initShelfModeListener(lifecycle) {
    lifecycle.listen(window, 'shelf-mode-change', (e) => {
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
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
function initClock(lifecycle) {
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
    lifecycle.interval(tick, 10000); // 10秒ごとに更新
}

/**
 * シェルフのアプリボタンのクリックを親コンテナで委譲して受け取る。
 * 起動処理（作成/復元/フォーカス）は launcher.js の openApp に集約。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
function initAppButtons(lifecycle) {
    const shelfCenter = document.querySelector('.shelf-center');
    if (!shelfCenter) return;

    lifecycle.listen(shelfCenter, 'click', (event) => {
        const btn = event.target.closest('.shelf-app-btn');
        if (!btn || !shelfCenter.contains(btn)) return;
        emitDesktopEvent(DESKTOP_EVENTS.APP_LAUNCH_REQUEST, { appId: btn.dataset.appId });
    });
}

/**
 * アクティブウィンドウに対応するシェルフボタンのインジケーターを更新。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
function initActiveAppTracking(lifecycle) {
    const updateActiveApp = () => {
        const focusedWindow = document.querySelector('.window.window-focused');
        const focusedAppId = focusedWindow?.dataset?.appId || '';

        document.querySelectorAll('.shelf-app-btn').forEach(btn => {
            if (btn.dataset.appId === focusedAppId) {
                btn.classList.add('active-app');
            } else {
                btn.classList.remove('active-app');
            }
        });
    };

    lifecycle.listen(document, 'mousedown', updateActiveApp);
    lifecycle.listen(document, 'touchstart', updateActiveApp, { passive: true });

    // ウィンドウが閉じられた時の追従
    lifecycle.listen(window, 'window-closed', (e) => {
        const appId = e.detail?.appId;
        const btn = document.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`);
        if (btn) {
            btn.classList.remove('active-app');
        }
        updateActiveApp();
    });
}

/**
 * 動的に追加・削除されるシェルフボタンを管理。
 * クリックイベントは initAppButtons のイベント委譲でまとめて拾う。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
function initDynamicShelfButtons(lifecycle) {
    lifecycle.listen(window, DESKTOP_EVENTS.SHELF_APP_REGISTER, event => {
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
        shelfCenter.appendChild(btn);
    });

    lifecycle.listen(window, 'window-closed', event => {
        const appId = event.detail?.appId;
        if (!appId?.startsWith('app-')) return;
        document.querySelector(`.shelf-app-btn[data-app-id="${appId}"]`)?.remove();
    });
}

/**
 * シェルフシステム全体を初期化。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
export function initShelf(lifecycle) {
    if (!lifecycle || lifecycle.disposed) return;
    if (activeLifecycle === lifecycle) return;

    activeLifecycle = lifecycle;
    lifecycle.add(() => {
        if (activeLifecycle === lifecycle) {
            activeLifecycle = null;
        }
    });

    initDynamicShelfButtons(lifecycle);
    initShelfModeListener(lifecycle);
    initClock(lifecycle);
    initAppButtons(lifecycle);
    initActiveAppTracking(lifecycle);
}
