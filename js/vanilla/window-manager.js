// window-manager.js - ウィンドウのボタン動作・Zインデックス管理
// 最大化/最小化に加えて、エッジへのドラッグ（スナップ）とその復元を管理する。

import { Draggable } from 'https://esm.sh/@neodrag/vanilla@2.3.1';
import { createDragOptions } from './window.js';
import { initWindowResize } from './window-resize.js';
import { initWindowSplash, disposeWindowSplash } from '../window-splash.js';

/** Build drag behavior using callbacks owned by this window manager. */
export function createWindowDragOptions() {
    return createDragOptions({
        onDragStart: startTilePreview,
        onDragMove: updateTilePreviewPosition,
        onDragFinish: endTilePreview,
        onDragEnd: resolveWindowDragEnd,
    });
}

// Zインデックスはこのモジュール内部でのみ管理される単調増加カウンタ。
// かつて window._zIndexCounter でグローバル共有していたが、
// モジュールのカプセル化のため nextZIndex() 経由で外部に公開する。
let zIndexCounter = 100;

/**
 * 次の Zインデックス値を返す（呼び出しのたびに単調増加）。
 * shelf.js など外部からフォーカス時に利用する。
 */
export function nextZIndex() {
    return ++zIndexCounter;
}

/**
 * 最大化ウィンドウの有無を判定し、シェルフモード変更イベントをdispatch。
 */
function notifyShelfModeChange() {
    const hasLarge = document.querySelector('.window[data-maximized]') !== null;
    window.dispatchEvent(new CustomEvent('shelf-mode-change', { detail: { hasLarge } }));
}

// ウィンドウを最前面にする
export function focusWindow(windowEl) {
    // 他のウィンドウからfocusedクラスを削除
    document.querySelectorAll('.window-focused').forEach(el => {
        el.classList.remove('window-focused');
    });

    windowEl.classList.add('window-focused');
    windowEl.style.zIndex = nextZIndex();
}

// ウィンドウを閉じる
export function closeWindow(windowEl) {
    if (!windowEl || windowEl._isClosing || windowEl._isDisposed) return;
    windowEl._isClosing = true;

    const content = windowEl.querySelector('.window-content');
    if (!content) {
        disposeWindow(windowEl);
        windowEl.remove();
        notifyShelfModeChange();
        dispatchWindowClosed(windowEl);
        return;
    }

    content.classList.add('closing');
    let finished = false;

    const finish = () => {
        if (finished) return;
        finished = true;
        content.removeEventListener('transitionend', finish);
        content.classList.remove('closing');
        disposeWindow(windowEl);
        windowEl.remove();
        notifyShelfModeChange();
        dispatchWindowClosed(windowEl);
    };

    content.addEventListener('transitionend', finish, { once: true });
    windowEl._closeTimeout = window.setTimeout(finish, 250);
}

function dispatchWindowClosed(windowEl) {
    window.dispatchEvent(new CustomEvent('window-closed', {
        detail: { appId: windowEl.dataset.appId }
    }));
}

// ---------------------------------------------------------------------------
// タイリング先プレビュー
// ---------------------------------------------------------------------------

let tilePreviewElement = null;
let tilePreviewWindow = null;

function ensureTilePreview() {
    if (tilePreviewElement) return tilePreviewElement;

    tilePreviewElement = document.createElement('div');
    tilePreviewElement.className = 'tile-preview';
    tilePreviewElement.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tilePreviewElement);

    return tilePreviewElement;
}

function setTilePreviewRegion(region) {
    const preview = ensureTilePreview();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const halfWidth = Math.floor(viewportWidth / 2);

    preview.classList.remove('preview-maximize');

    if (region === 'maximize') {
        preview.style.left = '0px';
        preview.style.top = '0px';
        preview.style.width = `${viewportWidth}px`;
        preview.style.height = `${viewportHeight}px`;
        preview.classList.add('preview-maximize');
    } else if (region === 'left') {
        preview.style.left = '0px';
        preview.style.top = '0px';
        preview.style.width = `${halfWidth}px`;
        preview.style.height = `${viewportHeight}px`;
    } else if (region === 'right') {
        preview.style.left = `${halfWidth}px`;
        preview.style.top = '0px';
        preview.style.width = `${viewportWidth - halfWidth}px`;
        preview.style.height = `${viewportHeight}px`;
    }

    preview.classList.add('visible');
}

function hideTilePreview() {
    if (!tilePreviewElement) return;
    tilePreviewElement.classList.remove('visible', 'preview-maximize');
    tilePreviewWindow = null;
}

/**
 * 現在のポインター位置から、実際にドロップ時に適用される領域をプレビューする。
 * エッジ判定は resolveWindowDragEnd() と同じ 8px を基準にしつつ、
 * ドラッグ中に視認しやすいようプレビュー開始範囲は 24px にしている。
 */
function updateTilePreview(clientX, clientY) {
    if (!tilePreviewWindow || tilePreviewWindow.hasAttribute('data-maximized')) {
        hideTilePreview();
        return;
    }

    const previewEdge = 24;
    const viewportWidth = window.innerWidth;

    if (clientY <= previewEdge) {
        setTilePreviewRegion('maximize');
    } else if (clientX <= previewEdge) {
        setTilePreviewRegion('left');
    } else if (viewportWidth - clientX <= previewEdge) {
        setTilePreviewRegion('right');
    } else {
        hideTilePreview();
    }
}

/**
 * ドラッグ開始時にタイリング先プレビューを有効化する。
 * pointermove をここで一度だけ登録するため、通常時のイベント負荷は増やさない。
 */
export function startTilePreview(windowEl) {
    tilePreviewWindow = windowEl;
    ensureTilePreview();
}

export function updateTilePreviewPosition(clientX, clientY) {
    updateTilePreview(clientX, clientY);
}

export function endTilePreview() {
    hideTilePreview();
}

// ---------------------------------------------------------------------------
// ジオメトリ・状態管理ヘルパ
// ---------------------------------------------------------------------------

// neodragインスタンスを破棄し、transformをクリアする
function destroyDrag(windowEl) {
    if (windowEl._dragInstance) {
        windowEl._dragInstance.destroy();
        windowEl._dragInstance = null;
    }
    windowEl.style.transform = 'none';
}

// neodragは位置をtransformで保持するため、style.left/top は初期値のままになっている。
// スナップショットを取る前に、現在の表示位置をinline style（絶対座標）へ書き戻す。
function materializePosition(windowEl) {
    const rect = windowEl.getBoundingClientRect();
    windowEl.style.left = `${rect.left}px`;
    windowEl.style.top = `${rect.top}px`;
    windowEl.style.width = `${rect.width}px`;
    windowEl.style.height = `${rect.height}px`;
    destroyDrag(windowEl);
}

// 現在のジオメトリを復元用データセットへ保存
function snapshotGeometry(windowEl) {
    windowEl.dataset.savedLeft = windowEl.style.left;
    windowEl.dataset.savedTop = windowEl.style.top;
    windowEl.dataset.savedWidth = windowEl.style.width;
    windowEl.dataset.savedHeight = windowEl.style.height;
}

// 保存済みジオメトリを復元してデータセットを削除
function restoreGeometry(windowEl) {
    windowEl.style.left = windowEl.dataset.savedLeft ?? '0px';
    windowEl.style.top = windowEl.dataset.savedTop ?? '0px';
    windowEl.style.width = windowEl.dataset.savedWidth ?? '480px';
    windowEl.style.height = windowEl.dataset.savedHeight ?? '600px';
    delete windowEl.dataset.savedLeft;
    delete windowEl.dataset.savedTop;
    delete windowEl.dataset.savedWidth;
    delete windowEl.dataset.savedHeight;
}

// 遷移クラス（maximizing / snapping）を消す後始末。transitionendと保険の両方から
// 呼ばれても1回しか実行されないようにガードする。
function endStateAnimation(windowEl, onEnd) {
    let done = false;
    const finish = () => {
        if (done) return;
        done = true;
        windowEl.classList.remove('maximizing', 'snapping');
        if (onEnd) onEnd();
    };
    windowEl.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 250);
}

// スナップ表示（クラス・属性・transform）を解除する。保存済みジオメトリは保持する。
function clearSnapVisuals(windowEl) {
    windowEl.removeAttribute('data-snapped');
    delete windowEl.dataset.snapped;
    windowEl.classList.remove('snapped-left', 'snapped-right');
    destroyDrag(windowEl);
}

// ---------------------------------------------------------------------------
// 最大化 / スナップ / 復元
// ---------------------------------------------------------------------------

/**
 * ウィンドウの最大化トグル。
 * 最大化中なら復元、それ以外（浮遊・スナップ中）なら最大化する。
 */
export function maximizeWindow(windowEl) {
    endTilePreview();

    // 最大化中の再クリックは復元
    if (windowEl.hasAttribute('data-maximized')) {
        restoreWindow(windowEl);
        return;
    }

    const wasSnapped = windowEl.dataset.snapped;
    if (wasSnapped) {
        // スナップ中からの最大化: 復元用ジオメトリはスナップ時に保存済み
        clearSnapVisuals(windowEl);
    } else {
        // 浮遊中のドラッグ位置を確定させてから保存（復元位置の正確化）
        materializePosition(windowEl);
        snapshotGeometry(windowEl);
    }

    windowEl.classList.add('maximizing', 'maximized');
    // 最大化は containing block や body の flex レイアウトに依存させず、viewport 基準にする。
    windowEl.style.position = 'fixed';
    windowEl.style.transform = 'none';
    windowEl.style.left = '0';
    windowEl.style.top = '0';
    windowEl.style.width = '100%';
    windowEl.style.height = '100%';
    windowEl.setAttribute('data-maximized', '');

    endStateAnimation(windowEl, () => notifyShelfModeChange());
}

/**
 * 最大化・スナップ状態を解除して保存済みジオメトリへ戻す。
 */
export function restoreWindow(windowEl) {
    const isMaximized = windowEl.hasAttribute('data-maximized');
    const snapRegion = windowEl.dataset.snapped;
    if (!isMaximized && !snapRegion) return;

    endTilePreview();

    // アニメーション用クラス（最大化→復元 / スナップ→復元 で同じ遷移を使う）
    windowEl.classList.add('maximizing');
    // 通常ウィンドウの配置方式へ戻してから保存済み座標を適用する。
    windowEl.style.position = 'absolute';
    restoreGeometry(windowEl);
    windowEl.removeAttribute('data-maximized');
    windowEl.removeAttribute('data-snapped');
    delete windowEl.dataset.snapped;
    windowEl.classList.remove('maximized', 'snapped-left', 'snapped-right');

    let done = false;
    const finish = () => {
        if (done) return;
        done = true;
        windowEl.classList.remove('maximizing', 'snapping');
        // ドラッグを再生成（最大化/スナップ中は破棄されている）
        if (windowEl._dragInstance) {
            windowEl._dragInstance.destroy();
        }
        windowEl.style.transform = 'none';
        windowEl._dragInstance = new Draggable(windowEl, createWindowDragOptions());
        notifyShelfModeChange();
    };
    windowEl.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 250);
}

/**
 * ウィンドウを画面の左/右半分へスナップする。
 * @param {HTMLElement} windowEl
 * @param {'left'|'right'} region
 */
export function snapWindow(windowEl, region) {
    endTilePreview();

    if (region !== 'left' && region !== 'right') return;
    if (windowEl.hasAttribute('data-maximized')) return;

    const wasSnapped = windowEl.dataset.snapped;
    if (wasSnapped) {
        // 反対側への切替: ドラッグ中に残った transform をクリア
        destroyDrag(windowEl);
    } else {
        // 初回スナップ: 浮遊ジオメトリを保存
        materializePosition(windowEl);
        snapshotGeometry(windowEl);
    }

    windowEl.classList.remove('snapped-left', 'snapped-right', 'snapping');
    windowEl.classList.add('snapping', `snapped-${region}`);
    windowEl.setAttribute('data-snapped', region);

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const halfWidth = Math.floor(viewportWidth / 2);
    windowEl.style.top = '0';
    windowEl.style.height = `${viewportHeight}px`;
    windowEl.style.width = `${halfWidth}px`;
    windowEl.style.left = region === 'left' ? '0' : `${halfWidth}px`;

    endStateAnimation(windowEl, null);

    // スナップ中でもドラッグで解除・移動できるようドラッグを有効に保つ
    if (!windowEl._dragInstance) {
        windowEl._dragInstance = new Draggable(windowEl, createWindowDragOptions());
    }
}

/**
 * スナップを解除して、現在のドロップ位置で浮遊ウィンドウに戻す。
 * （スナップ中のウィンドウを中央付近へドラッグした時に呼ばれる）
 */
export function detachWindow(windowEl) {
    if (!windowEl.dataset.snapped) return;

    endTilePreview();

    // ドラッグ先の表示位置を絶対座標として確定
    materializePosition(windowEl);
    clearSnapVisuals(windowEl);

    // スナップ前の保存値は不要になるため削除
    delete windowEl.dataset.savedLeft;
    delete windowEl.dataset.savedTop;
    delete windowEl.dataset.savedWidth;
    delete windowEl.dataset.savedHeight;

    windowEl._dragInstance = new Draggable(windowEl, createWindowDragOptions());
}

/**
 * ドラッグ終了時に呼ばれる共通処理（window.js の onDragEnd から委譲される）。
 * エッジへのドロップで最大化/スナップを適用し、通常ドロップは位置を確定する。
 */
export function resolveWindowDragEnd(windowEl) {
    endTilePreview();

    if (windowEl.hasAttribute('data-maximized')) return;

    const rect = windowEl.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const edge = 8; // エッジ判定の閾値(px)

    const nearTop = rect.top <= edge;
    const nearLeft = rect.left <= edge;
    const nearRight = viewportWidth - rect.right <= edge;

    if (nearTop) {
        // 上端へドロップ → 最大化
        maximizeWindow(windowEl);
        return;
    }
    if (nearLeft && !nearRight) {
        snapWindow(windowEl, 'left');
        return;
    }
    if (nearRight && !nearLeft) {
        snapWindow(windowEl, 'right');
        return;
    }

    // スナップ中ウィンドウを中央付近へドロップ → 解除して浮遊状態へ
    if (windowEl.dataset.snapped) {
        detachWindow(windowEl);
        return;
    }

    // 通常の浮遊ドラッグ: transform位置をinline化して確定（復元位置の正確化）
    materializePosition(windowEl);
    windowEl._dragInstance = new Draggable(windowEl, createWindowDragOptions());
}

// ---------------------------------------------------------------------------
// 最小化 / ボタン・イベント設定
// ---------------------------------------------------------------------------

// ウィンドウの最小化
export function minimizeWindow(windowEl) {
    endTilePreview();

    const content = windowEl.querySelector('.window-content');
    windowEl.classList.add('minimizing');
    content.classList.add('minimizing');

    content.addEventListener('transitionend', () => {
        content.classList.remove('minimizing');
        windowEl.classList.remove('minimizing');
        windowEl.style.display = 'none';
        windowEl.setAttribute('data-minimized', '');
    }, { once: true });

    setTimeout(() => {
        content.classList.remove('minimizing');
        windowEl.classList.remove('minimizing');
        windowEl.style.display = 'none';
        windowEl.setAttribute('data-minimized', '');
    }, 250);
}

// ウィンドウのボタンイベントとフォーカスを設定
export function setupWindowButtons(windowEl) {
    if (windowEl._windowController) return;
    const controller = new AbortController();
    const { signal } = controller;
    windowEl._windowController = controller;

    windowEl.addEventListener('mousedown', () => focusWindow(windowEl), { signal });
    windowEl.addEventListener('touchstart', () => focusWindow(windowEl), { passive: true, signal });

    windowEl.querySelector('[data-close]')?.addEventListener('click', () => closeWindow(windowEl), { signal });
    windowEl.querySelector('[data-maximize]')?.addEventListener('click', () => maximizeWindow(windowEl), { signal });
    windowEl.querySelector('[data-minimize]')?.addEventListener('click', () => minimizeWindow(windowEl), { signal });

    const titleBar = windowEl.querySelector('.title-bar');
    titleBar?.addEventListener('dblclick', event => {
        if (event.target.closest('.title-bar-right')) return;
        if (windowEl.hasAttribute('data-maximized') || windowEl.dataset.snapped) {
            restoreWindow(windowEl);
        } else {
            maximizeWindow(windowEl);
        }
    }, { signal });
}

/** Initialize every behavior owned by a window, both for startup and dynamic creation. */
export function initializeWindow(windowEl) {
    if (!windowEl || windowEl._isDisposed) return windowEl;

    setupWindowButtons(windowEl);
    initWindowSplash(windowEl);

    if (!windowEl._dragInstance) {
        const rect = windowEl.getBoundingClientRect();
        windowEl.style.left = `${rect.left}px`;
        windowEl.style.top = `${rect.top}px`;
        windowEl.style.transform = 'none';
        windowEl._dragInstance = new Draggable(windowEl, createWindowDragOptions());
    }

    initWindowResize(windowEl);
    return windowEl;
}

/** Release all listeners and external resources owned by a window before removal. */
export function disposeWindow(windowEl) {
    if (!windowEl || windowEl._isDisposed) return;
    windowEl._isDisposed = true;

    if (windowEl._closeTimeout !== undefined) {
        clearTimeout(windowEl._closeTimeout);
        delete windowEl._closeTimeout;
    }

    if (windowEl._tilePreviewMoveHandler) {
        document.removeEventListener('pointermove', windowEl._tilePreviewMoveHandler);
        windowEl._tilePreviewMoveHandler = null;
    }

    disposeWindowSplash(windowEl);

    windowEl._resizeDisposer?.();
    windowEl._resizeDisposer = null;

    windowEl._windowController?.abort();
    windowEl._windowController = null;

    if (windowEl._dragInstance) {
        windowEl._dragInstance.destroy();
        windowEl._dragInstance = null;
    }

    if (tilePreviewWindow === windowEl) endTilePreview();
}

// Initialize pre-existing windows through the same path as dynamically created ones.
export function initWindowManager() {
    document.querySelectorAll('.window').forEach(initializeWindow);
}
