/**
 * Shared window resize controller.
 *
 * Every window uses the same implementation. The returned disposer releases
 * handle listeners, document listeners, the temporary overlay and pending RAF.
 */

const MIN_WIDTH = 300;
const MIN_HEIGHT = 200;

export function initWindowResize(windowEl) {
    if (!windowEl) throw new TypeError('A window element is required.');
    if (windowEl._resizeDisposer) return windowEl._resizeDisposer;

    const controller = new AbortController();
    const { signal } = controller;
    let overlay = null;
    let activeHandle = null;
    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;
    let startLeft = 0;
    let startTop = 0;
    let latestX = 0;
    let latestY = 0;
    let rafId = null;
    let resizing = false;

    function applyResize() {
        rafId = null;
        if (!resizing || !activeHandle || !windowEl.isConnected) return;

        const deltaX = latestX - startX;
        const deltaY = latestY - startY;
        const classes = activeHandle.classList;
        const isRight = classes.contains('handle-r') || classes.contains('handle-tr') || classes.contains('handle-br');
        const isLeft = classes.contains('handle-l') || classes.contains('handle-tl') || classes.contains('handle-bl');
        const isBottom = classes.contains('handle-b') || classes.contains('handle-bl') || classes.contains('handle-br');
        const isTop = classes.contains('handle-t') || classes.contains('handle-tl') || classes.contains('handle-tr');

        let width = startWidth;
        let height = startHeight;
        let left = startLeft;
        let top = startTop;

        if (isRight) {
            width = Math.max(MIN_WIDTH, startWidth + deltaX);
        } else if (isLeft) {
            width = Math.max(MIN_WIDTH, startWidth - deltaX);
            left = startLeft + startWidth - width;
        }

        if (isBottom) {
            height = Math.max(MIN_HEIGHT, startHeight + deltaY);
        } else if (isTop) {
            height = Math.max(MIN_HEIGHT, startHeight - deltaY);
            top = startTop + startHeight - height;
        }

        windowEl.style.width = `${width}px`;
        windowEl.style.height = `${height}px`;
        windowEl.style.left = `${left}px`;
        windowEl.style.top = `${top}px`;
    }

    function scheduleResize(clientX, clientY) {
        latestX = clientX;
        latestY = clientY;
        if (rafId === null) rafId = requestAnimationFrame(applyResize);
    }

    function finishResize() {
        if (!resizing) return;
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
            applyResize();
        }
        resizing = false;
        windowEl.classList.remove('resizing');
        activeHandle = null;

        overlay?.remove();
        overlay = null;
    }

    function getPoint(event) {
        const point = event.touches?.[0] ?? event.changedTouches?.[0] ?? event;
        return { x: point.clientX, y: point.clientY };
    }

    function onMouseMove(event) {
        if (!resizing) return;
        scheduleResize(event.clientX, event.clientY);
    }

    function onTouchMove(event) {
        if (!resizing || !event.touches?.length) return;
        event.preventDefault();
        const { x, y } = getPoint(event);
        scheduleResize(x, y);
    }

    function startResize(event, handle) {
        if (windowEl.hasAttribute('data-maximized') || (event.type === 'mousedown' && event.button > 0)) return;

        event.preventDefault();
        resizing = true;
        activeHandle = handle;
        windowEl.classList.add('resizing');

        const rect = windowEl.getBoundingClientRect();
        const { x, y } = getPoint(event);
        startX = latestX = x;
        startY = latestY = y;
        startWidth = rect.width;
        startHeight = rect.height;
        startLeft = rect.left;
        startTop = rect.top;

        overlay = document.createElement('div');
        overlay.style.position = 'fixed';
        overlay.style.inset = '0';
        overlay.style.zIndex = '9999';
        overlay.style.backgroundColor = 'transparent';
        overlay.style.cursor = getComputedStyle(handle).cursor;
        document.body.appendChild(overlay);
    }

    windowEl.querySelectorAll('.resize-handle').forEach(handle => {
        handle.addEventListener('mousedown', event => startResize(event, handle), { signal });
        handle.addEventListener('touchstart', event => startResize(event, handle), {
            signal,
            passive: false
        });
    });

    document.addEventListener('mousemove', onMouseMove, { signal });
    document.addEventListener('mouseup', finishResize, { signal });
    document.addEventListener('touchmove', onTouchMove, { signal, passive: false });
    document.addEventListener('touchend', finishResize, { signal });
    document.addEventListener('touchcancel', finishResize, { signal });

    const dispose = () => {
        finishResize();
        controller.abort();
        if (rafId !== null) cancelAnimationFrame(rafId);
        windowEl.classList.remove('resizing');
        if (windowEl._resizeDisposer === dispose) delete windowEl._resizeDisposer;
    };

    windowEl._resizeDisposer = dispose;
    return dispose;
}
