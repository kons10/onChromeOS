// window.js - interactjs を使ったウィンドウの移動・8方向寸法変更
// 操作の振る舞いは window-manager.js から渡されるコールバックへ委譲する。

import interact from 'https://esm.sh/interactjs@1.10.29';

const MIN_WIDTH = 300;
const MIN_HEIGHT = 200;

function setIframesPointerEvents(enabled) {
    document.querySelectorAll('.window iframe').forEach(iframe => {
        iframe.style.pointerEvents = enabled ? '' : 'none';
    });
}

function syncInlineRect(windowEl) {
    const rect = windowEl.getBoundingClientRect();
    windowEl.style.left = `${rect.left}px`;
    windowEl.style.top = `${rect.top}px`;
    windowEl.style.width = `${rect.width}px`;
    windowEl.style.height = `${rect.height}px`;
    windowEl.style.transform = 'none';
}

/**
 * ウィンドウに interactjs による移動と8方向寸法変更を登録する。
 * @param {HTMLElement} windowEl
 * @param {{
 *   onDragStart?: (el: HTMLElement) => void,
 *   onDragMove?: (clientX: number, clientY: number) => void,
 *   onDragFinish?: () => void,
 *   onDragEnd?: (el: HTMLElement) => void,
 * }} callbacks
 * @returns {() => void} 後始末関数
 */
export function initWindowInteraction(windowEl, {
    onDragStart = () => {},
    onDragMove = () => {},
    onDragFinish = () => {},
    onDragEnd = () => {},
} = {}) {
    if (!windowEl) throw new TypeError('A window element is required.');
    if (windowEl._interactionDisposer) return windowEl._interactionDisposer;

    let dragging = false;
    let resizing = false;

    const interactable = interact(windowEl)
        .draggable({
            allowFrom: '.title-bar',
            ignoreFrom: '.title-bar-right, .resize-handle',
            listeners: {
                start() {
                    if (windowEl.hasAttribute('data-maximized')) return;
                    dragging = true;
                    syncInlineRect(windowEl);
                    windowEl.classList.add('dragging');
                    setIframesPointerEvents(false);
                    onDragStart(windowEl);
                },
                move(event) {
                    if (!dragging || windowEl.hasAttribute('data-maximized')) return;
                    const nextLeft = (parseFloat(windowEl.style.left) || 0) + event.dx;
                    const nextTop = Math.max(0, (parseFloat(windowEl.style.top) || 0) + event.dy);
                    windowEl.style.left = `${nextLeft}px`;
                    windowEl.style.top = `${nextTop}px`;
                    onDragMove(event.clientX, event.clientY);
                },
                end() {
                    if (!dragging) return;
                    dragging = false;
                    windowEl.classList.remove('dragging');
                    setIframesPointerEvents(true);
                    onDragFinish();
                    onDragEnd(windowEl);
                },
            },
        })
        .resizable({
            edges: {
                top: '.handle-t, .handle-tl, .handle-tr',
                bottom: '.handle-b, .handle-bl, .handle-br',
                left: '.handle-l, .handle-tl, .handle-bl',
                right: '.handle-r, .handle-tr, .handle-br',
            },
            modifiers: [
                interact.modifiers.restrictSize({
                    min: { width: MIN_WIDTH, height: MIN_HEIGHT },
                }),
            ],
            listeners: {
                start() {
                    if (windowEl.hasAttribute('data-maximized')) return;
                    resizing = true;
                    syncInlineRect(windowEl);
                    windowEl.classList.add('resizing');
                    setIframesPointerEvents(false);
                },
                move(event) {
                    if (!resizing || windowEl.hasAttribute('data-maximized')) return;
                    const nextLeft = (parseFloat(windowEl.style.left) || 0) + event.deltaRect.left;
                    const nextTop = Math.max(0, (parseFloat(windowEl.style.top) || 0) + event.deltaRect.top);
                    windowEl.style.width = `${event.rect.width}px`;
                    windowEl.style.height = `${event.rect.height}px`;
                    windowEl.style.left = `${nextLeft}px`;
                    windowEl.style.top = `${nextTop}px`;
                },
                end() {
                    if (!resizing) return;
                    resizing = false;
                    windowEl.classList.remove('resizing');
                    setIframesPointerEvents(true);
                },
            },
        });

    const dispose = () => {
        if (dragging || resizing) {
            dragging = false;
            resizing = false;
            setIframesPointerEvents(true);
            onDragFinish();
        }
        windowEl.classList.remove('dragging', 'resizing');
        interactable.unset();
        if (windowEl._interactionDisposer === dispose) {
            delete windowEl._interactionDisposer;
        }
    };

    windowEl._interactionDisposer = dispose;
    return dispose;
}
