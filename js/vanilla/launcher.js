// launcher.js — ランチャー（アプリグリッド）とウィンドウ作成
//
// - シェルフ左のランチャーボタンで ChromeOS 風のアプリグリッドを開く
// - グリッドからアプリを起動（openApp: 既存ウィンドウの復元 or 新規作成）
// - 「URL からウィンドウを開く」で従来の URL ダイアログを引き続き利用できる

import { focusWindow, nextZIndex, initializeWindow } from './window-manager.js';
import { APP_DEFS, APP_LIST, GENERIC_APP_ICON } from './apps.js';
import { DESKTOP_EVENTS, emitDesktopEvent } from '../core/events.js';
import { createLifecycle } from '../core/lifecycle.js';

// ---------------------------------------------------------------------------
// URL ダイアログ用のHTMLテンプレート / スタイル
// ---------------------------------------------------------------------------

const DIALOG_HTML = `
<div class="launcher-dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="launcher-dialog-title">
    <div class="launcher-dialog">
        <h2 id="launcher-dialog-title">新しいウィンドウを作成</h2>
        <form class="launcher-form">
            <div class="form-field">
                <label for="launcher-url">何をiframeしますか？ (URL)</label>
                <input type="url" id="launcher-url" name="url" placeholder="https://example.com" required>
            </div>
            <div class="form-field">
                <label for="launcher-title">タイトルを入力</label>
                <input type="text" id="launcher-title" name="title" placeholder="ウィンドウのタイトル" required maxlength="50">
            </div>
            <div class="form-actions">
                <button type="button" class="btn-cancel">キャンセル</button>
                <button type="submit" class="btn-create">作成</button>
            </div>
        </form>
    </div>
</div>
`;

const DIALOG_STYLES = `
.launcher-dialog-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.4);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
    opacity: 0;
    transition: opacity 0.2s ease;
}
.launcher-dialog-overlay.visible {
    opacity: 1;
}
.launcher-dialog {
    background: var(--md-sys-color-surface, #fff);
    border-radius: 16px;
    padding: 24px;
    width: 90%;
    max-width: 400px;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
    transform: scale(0.9) translateY(20px);
    transition: transform 0.2s ease;
}
.launcher-dialog-overlay.visible .launcher-dialog {
    transform: scale(1) translateY(0);
}
.launcher-dialog h2 {
    margin: 0 0 20px;
    font-size: 1.25rem;
    font-weight: 500;
    color: var(--md-sys-color-on-surface, #202124);
}
.launcher-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
.form-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.form-field label {
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--md-sys-color-on-surface, #202124);
}
.form-field input {
    padding: 10px 12px;
    border: 1px solid var(--md-sys-color-outline, #e0e0e0);
    border-radius: 8px;
    font-size: 1rem;
    font-family: inherit;
    background: var(--md-sys-color-surface, #fff);
    color: var(--md-sys-color-on-surface, #202124);
    outline: none;
    transition: border-color 0.2s, box-shadow 0.2s;
}
.form-field input:focus {
    border-color: var(--md-sys-color-primary, #1f6feb);
    box-shadow: 0 0 0 3px rgba(31, 111, 235, 0.15);
}
.form-field input::placeholder {
    color: var(--md-sys-color-on-surface-variant, #9aa0a6);
}
.form-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 8px;
}
.btn-cancel, .btn-create {
    padding: 10px 20px;
    border-radius: 8px;
    font-size: 0.875rem;
    font-weight: 500;
    font-family: inherit;
    cursor: pointer;
    border: none;
    transition: background-color 0.2s, box-shadow 0.2s;
}
.btn-cancel {
    background: transparent;
    color: var(--md-sys-color-on-surface, #202124);
}
.btn-cancel:hover {
    background: var(--md-sys-color-surface-dim, #eee);
}
.btn-create {
    background: var(--md-sys-color-primary, #1f6feb);
    color: white;
}
.btn-create:hover {
    background: #175cd3;
}
.btn-create:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}
`;

// スタイルを一度だけ注入
let stylesInjected = false;
function injectStyles() {
    if (stylesInjected) return;
    const styleEl = document.createElement('style');
    styleEl.textContent = DIALOG_STYLES;
    document.head.appendChild(styleEl);
    stylesInjected = true;
}

// URLの簡易検証
function isValidUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

// カスケード配置のオフセット計算
function getCascadePosition(windowWidth, windowHeight) {
    const existingWindows = document.querySelectorAll('.window:not([data-minimized])');
    const cascadeOffset = 30; // ウィンドウごとのズレ幅
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const shelfHeight = 48;

    // 初期位置：ビューポートの中央
    let baseX = Math.max(40, (viewportWidth - windowWidth) / 2);
    let baseY = Math.max(20, (viewportHeight - shelfHeight - windowHeight) / 2);

    // 既存ウィンドウの数だけオフセットを加算
    const offset = existingWindows.length * cascadeOffset;

    let x = baseX + offset;
    let y = baseY + offset;

    // 画面内に収まるよう制約
    x = Math.min(x, viewportWidth - windowWidth - 40);
    y = Math.min(y, viewportHeight - shelfHeight - windowHeight - 20);

    // 最小位置を保証
    x = Math.max(20, x);
    y = Math.max(10, y);

    return { x, y };
}

// 新しいウィンドウ要素を作成
function createWindowElement(appId, url, title) {
    const windowWidth = 800;
    const windowHeight = 600;
    const { x, y } = getCascadePosition(windowWidth, windowHeight);

    const windowEl = document.createElement('div');
    windowEl.className = 'window';
    windowEl.dataset.appId = appId;
    windowEl.style.left = `${x}px`;
    windowEl.style.top = `${y}px`;
    windowEl.style.width = `${windowWidth}px`;
    windowEl.style.height = `${windowHeight}px`;
    windowEl.style.zIndex = nextZIndex();

    windowEl.innerHTML = `
        <div class="window-content">
            <div class="title-bar">
                <div class="title-bar-left">
                    <div class="title-text">${escapeHtml(title)}</div>
                </div>
                <div class="title-bar-right">
                    <md-icon-button title="Minimize" aria-label="Minimize" data-minimize>
                        <md-icon>\uE931</md-icon>
                    </md-icon-button>
                    <md-icon-button title="Maximize" aria-label="Maximize" data-maximize>
                        <md-icon>\uEB36</md-icon>
                    </md-icon-button>
                    <md-icon-button title="Close" aria-label="Close" data-close>
                        <md-icon>\uE5CD</md-icon>
                    </md-icon-button>
                </div>
            </div>
            <iframe src="${escapeHtml(url)}" title="${escapeHtml(title)}"></iframe>
        </div>
        <!-- Resize Handles -->
        <div class="resize-handle handle-t"></div>
        <div class="resize-handle handle-b"></div>
        <div class="resize-handle handle-l"></div>
        <div class="resize-handle handle-r"></div>
        <div class="resize-handle handle-tl"></div>
        <div class="resize-handle handle-tr"></div>
        <div class="resize-handle handle-bl"></div>
        <div class="resize-handle handle-br"></div>
    `;

    return windowEl;
}

// HTMLエスケープ
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ---------------------------------------------------------------------------
// アプリ起動（シェルフとランチャーグリッドの共通処理）
// ---------------------------------------------------------------------------

/**
 * アプリIDに対応するウィンドウを開く。
 * 存在すれば復元してフォーカス、無ければ定義に基づいて新規作成する。
 * @param {string} appId
 */
export function openApp(appId) {
    if (!appId) return;

    let windowEl = document.querySelector(`.window[data-app-id="${appId}"]`);
    if (!windowEl) {
        const def = APP_DEFS[appId];
        if (def) {
            windowEl = createNewWindow(def.url, def.title, appId);
        }
    }
    if (!windowEl) return;

    // 最小化されていれば復元
    if (windowEl.hasAttribute('data-minimized')) {
        windowEl.removeAttribute('data-minimized');
        windowEl.style.display = '';
    }

    // 非表示なら表示
    if (windowEl.style.display === 'none') {
        windowEl.style.display = '';
    }

    // フォーカス
    focusWindow(windowEl);
}

// ---------------------------------------------------------------------------
// 新しいウィンドウの作成と初期化
// ---------------------------------------------------------------------------

// 新しいウィンドウを作成して初期化
export function createNewWindow(url, title, appId) {
    // ユニークなappIdを生成（指定されていなければ）
    if (!appId) {
        appId = `app-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    }

    const windowEl = createWindowElement(appId, url, title);
    document.querySelector('main').appendChild(windowEl);

    // 初期ウィンドウと同じ共通初期化経路を利用する。
    initializeWindow(windowEl);

    // フォーカス
    focusWindow(windowEl);

    // シェルフ側へ登録を依頼。ボタンDOMの所有権は shelf.js に集約する。
    const def = APP_DEFS[appId];
    emitDesktopEvent(DESKTOP_EVENTS.SHELF_APP_REGISTER, {
        appId, title, icon: def ? def.icon : GENERIC_APP_ICON
    });

    return windowEl;
}


// ---------------------------------------------------------------------------
// ランチャー（アプリグリッド）
// ---------------------------------------------------------------------------

let launcherOverlay = null;
let launcherSearch = null;
let launcherGrid = null;
let launcherOpen = false;
let launcherBtn = null;
let focusRafId = null;
let activeLifecycle = null;
let activeDialogCleanup = null;

function cancelFocusRaf() {
    if (focusRafId === null) return;
    globalThis.cancelAnimationFrame?.(focusRafId);
    focusRafId = null;
}

function closeActiveDialogImmediately() {
    const cleanup = activeDialogCleanup;
    activeDialogCleanup = null;
    cleanup?.();
}

function resetLauncher() {
    cancelFocusRaf();
    const shouldRestoreFocus = Boolean(
        launcherBtn && document.activeElement?.closest?.('.launcher-overlay')
    );
    launcherOpen = false;
    launcherOverlay?.remove();
    launcherOverlay = null;
    launcherSearch = null;
    launcherGrid = null;
    if (shouldRestoreFocus) {
        launcherBtn.focus();
    }
}

// アプリグリッドを現在の lifecycle のもとで構築
function ensureLauncherBuilt(lifecycle) {
    if (launcherOverlay || !lifecycle || lifecycle.disposed) return;

    launcherOverlay = document.createElement('div');
    launcherOverlay.className = 'launcher-overlay';
    launcherOverlay.setAttribute('role', 'dialog');
    launcherOverlay.setAttribute('aria-modal', 'true');
    launcherOverlay.setAttribute('aria-label', 'アプリランチャー');
    launcherOverlay.innerHTML = `
        <div class="launcher-sheet">
            <div class="launcher-search">
                <input type="search" class="launcher-search-input" placeholder="アプリを検索"
                       aria-label="アプリを検索" autocomplete="off" spellcheck="false">
            </div>
            <div class="launcher-grid" role="list"></div>
            <div class="launcher-url-row">
                <button type="button" class="launcher-url-btn">
                    <span aria-hidden="true">+</span>
                    アプリ以外の URL からウィンドウを開く
                </button>
            </div>
        </div>
    `;
    document.body.appendChild(launcherOverlay);

    launcherSearch = launcherOverlay.querySelector('.launcher-search-input');
    launcherGrid = launcherOverlay.querySelector('.launcher-grid');
    const urlBtn = launcherOverlay.querySelector('.launcher-url-btn');

    // アプリタイルを生成（APP_LIST はアルファベット順）
    for (const def of APP_LIST) {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'launcher-app';
        tile.dataset.appId = def.id;
        tile.setAttribute('role', 'listitem');
        tile.title = def.title;
        tile.innerHTML = `
            <span class="launcher-app-icon"><md-icon>${def.icon}</md-icon></span>
            <span class="launcher-app-name">${escapeHtml(def.title)}</span>
        `;
        launcherGrid.appendChild(tile);
    }

    // タイルクリックで起動して閉じる
    lifecycle.listen(launcherGrid, 'click', (e) => {
        const tile = e.target.closest('.launcher-app');
        if (!tile) return;
        openApp(tile.dataset.appId);
        closeLauncher();
    });

    // 検索フィルタ
    lifecycle.listen(launcherSearch, 'input', () => {
        const query = launcherSearch.value.trim().toLowerCase();
        launcherGrid.querySelectorAll('.launcher-app').forEach(tile => {
            const label = `${tile.dataset.appId} ${tile.title || tile.querySelector('.launcher-app-name')?.textContent || ''}`.toLowerCase();
            tile.hidden = query.length > 0 && !label.includes(query);
        });
    });

    // 検索欄で Enter → 先頭の一致タイルを起動
    lifecycle.listen(launcherSearch, 'keydown', (e) => {
        if (e.key !== 'Enter') return;
        const first = launcherGrid.querySelector('.launcher-app:not([hidden])');
        if (first) {
            openApp(first.dataset.appId);
            closeLauncher();
        }
    });

    // URLダイアログを開く
    lifecycle.listen(urlBtn, 'click', () => {
        showUrlDialog();
    });

    // オーバーレイ（シート外）クリックで閉じる
    lifecycle.listen(launcherOverlay, 'pointerdown', (e) => {
        if (e.target === launcherOverlay) {
            closeLauncher();
        }
    });

    // Esc で閉じる（検索欄でのキー入力はそのまま）
    lifecycle.listen(launcherOverlay, 'keydown', (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            closeLauncher();
        }
    });
}

/** ランチャーを開く */
export function openLauncher() {
    if (!activeLifecycle || activeLifecycle.disposed) return;
    ensureLauncherBuilt(activeLifecycle);
    if (launcherOpen) return;

    launcherOpen = true;
    launcherOverlay.classList.add('open');
    launcherOverlay.setAttribute('aria-hidden', 'false');
    launcherSearch.value = '';
    // 前回のフィルタをリセット
    launcherGrid.querySelectorAll('.launcher-app[hidden]').forEach(tile => {
        tile.hidden = false;
    });

    // トランジション開始後にフォーカスを移す（表示を待つため1フレーム遅らせる）
    cancelFocusRaf();
    focusRafId = requestAnimationFrame(() => {
        focusRafId = null;
        if (!launcherOpen || !launcherSearch || activeLifecycle?.disposed) return;
        launcherSearch.focus();
    });
}

/** ランチャーを閉じる */
export function closeLauncher() {
    cancelFocusRaf();
    if (!launcherOpen || !launcherOverlay) return;
    launcherOpen = false;
    launcherOverlay.classList.remove('open');
    launcherOverlay.setAttribute('aria-hidden', 'true');
    // フォーカスをランチャーボタンへ戻す
    if (launcherBtn && document.activeElement && document.activeElement.closest('.launcher-overlay')) {
        launcherBtn.focus();
    }
}

/** ランチャーの開閉を切り替える（ショートカット用） */
export function toggleLauncher() {
    if (activeLifecycle?.disposed) return;
    if (launcherOpen) {
        closeLauncher();
    } else {
        openLauncher();
    }
}

// ---------------------------------------------------------------------------
// URL ダイアログ
// ---------------------------------------------------------------------------

// URL入力ダイアログを表示（ランチャーの「URLから開く」から呼ばれる）
function showUrlDialog() {
    if (activeLifecycle?.disposed) return;
    injectStyles();

    // 既存のダイアログ（フェードアウト待ちを含む）とイベントを即時破棄
    closeActiveDialogImmediately();
    const existing = document.querySelector('.launcher-dialog-overlay');
    if (existing) existing.remove();

    const dialogLifecycle = createLifecycle();

    const overlay = document.createElement('div');
    overlay.innerHTML = DIALOG_HTML;
    const dialogEl = overlay.firstElementChild;
    document.body.appendChild(dialogEl);

    let removeTimer = null;
    let removed = false;
    let openRafId = null;

    const removeDialogEl = () => {
        if (removeTimer !== null) {
            globalThis.clearTimeout(removeTimer);
            removeTimer = null;
        }
        if (removed) return;
        removed = true;
        dialogEl.remove();
        if (activeDialogCleanup === destroyImmediately) {
            activeDialogCleanup = null;
        }
    };

    const destroyImmediately = () => {
        dialogLifecycle.dispose();
        removeDialogEl();
    };

    activeDialogCleanup = destroyImmediately;

    dialogLifecycle.add(() => {
        if (openRafId !== null) {
            globalThis.cancelAnimationFrame?.(openRafId);
            openRafId = null;
        }
    });

    // アニメーション用に微小遅延
    openRafId = requestAnimationFrame(() => {
        openRafId = null;
        if (!dialogLifecycle.disposed) {
            dialogEl.classList.add('visible');
        }
    });

    const form = dialogEl.querySelector('.launcher-form');
    const urlInput = dialogEl.querySelector('#launcher-url');
    const titleInput = dialogEl.querySelector('#launcher-title');
    const cancelBtn = dialogEl.querySelector('.btn-cancel');
    const createBtn = dialogEl.querySelector('.btn-create');

    // フォーカス
    urlInput.focus();

    // バリデーション
    function validate() {
        const urlValid = isValidUrl(urlInput.value.trim());
        const titleValid = titleInput.value.trim().length > 0;
        createBtn.disabled = !(urlValid && titleValid);
    }
    dialogLifecycle.listen(urlInput, 'input', validate);
    dialogLifecycle.listen(titleInput, 'input', validate);
    validate();

    // キャンセル / 破棄（通常操作時はフェードアウト後に要素を除去）
    function closeDialog() {
        if (dialogLifecycle.disposed) return;
        dialogLifecycle.dispose();
        dialogEl.classList.remove('visible');
        removeTimer = globalThis.setTimeout(removeDialogEl, 200);
    }

    dialogLifecycle.listen(cancelBtn, 'click', closeDialog);
    dialogLifecycle.listen(dialogEl, 'click', (e) => {
        if (e.target === dialogEl) closeDialog();
    });

    // ESCキーで閉じる
    dialogLifecycle.listen(document, 'keydown', (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            closeDialog();
        }
    });

    // フォーム送信
    dialogLifecycle.listen(form, 'submit', (e) => {
        e.preventDefault();
        const url = urlInput.value.trim();
        const title = titleInput.value.trim();

        if (!isValidUrl(url) || !title) return;

        closeDialog();

        // 新しいウィンドウを作成
        createNewWindow(url, title);
        closeLauncher();
    });
}

/**
 * ランチャー初期化。
 * @param {ReturnType<import('../core/lifecycle.js').createLifecycle>} lifecycle
 */
export function initLauncher(lifecycle) {
    if (!lifecycle || lifecycle.disposed) return;
    if (activeLifecycle === lifecycle) return;

    activeLifecycle = lifecycle;
    lifecycle.add(() => {
        closeActiveDialogImmediately();
        resetLauncher();
        if (activeLifecycle === lifecycle) {
            activeLifecycle = null;
            launcherBtn = null;
        }
    });

    lifecycle.listen(window, DESKTOP_EVENTS.APP_LAUNCH_REQUEST, event => openApp(event.detail?.appId));
    lifecycle.listen(window, DESKTOP_EVENTS.LAUNCHER_TOGGLE_REQUEST, toggleLauncher);
    lifecycle.listen(window, DESKTOP_EVENTS.LAUNCHER_CLOSE_REQUEST, closeLauncher);

    launcherBtn = document.querySelector('.shelf-left md-icon-button[data-launcher]');
    if (!launcherBtn) {
        console.warn('Launcher button not found');
        return;
    }

    lifecycle.listen(launcherBtn, 'click', () => {
        toggleLauncher();
    });

    // シェルフボタンの削除は shelf.js が window-closed イベントを担当する。
}
