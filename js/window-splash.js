// window-splash.js — iframe の表示領域に重ねる、ウィンドウ単位の読み込みスプラッシュ。

const HIDE_DELAY = 120;
const FADE_DURATION = 160;
const CLICK_LIMIT = 3;

const states = new WeakMap();

function createOverlay(iframe) {
    const wrapper = document.createElement('div');
    wrapper.className = 'window-frame';

    iframe.parentNode.insertBefore(wrapper, iframe);
    wrapper.appendChild(iframe);

    const overlay = document.createElement('div');
    overlay.className = 'window-splash';
    overlay.setAttribute('role', 'button');
    overlay.setAttribute('tabindex', '0');
    overlay.setAttribute('aria-label', '読み込み中。3回クリックするとスプラッシュを閉じます');
    overlay.innerHTML = `
        <div class="window-splash-content">
            <div class="window-splash-mark" aria-hidden="true">
                <span></span><span></span><span></span>
            </div>
            <div class="window-splash-label">Loading...</div>
        </div>
    `;

    wrapper.appendChild(overlay);
    return { wrapper, overlay };
}

function initIframeSplash(iframe) {
    if (!(iframe instanceof HTMLIFrameElement) || states.has(iframe)) return;

    const { overlay } = createOverlay(iframe);
    const state = {
        overlay,
        clicks: 0,
        hideTimer: null,
        removeTimer: null,
        dismissed: false,
    };
    states.set(iframe, state);

    const dismiss = () => {
        if (state.dismissed) return;
        state.dismissed = true;

        window.clearTimeout(state.hideTimer);
        overlay.classList.add('window-splash-hidden');

        state.removeTimer = window.setTimeout(() => {
            overlay.remove();
        }, FADE_DURATION);
    };

    const handleClick = () => {
        if (state.dismissed) return;
        state.clicks += 1;

        if (state.clicks >= CLICK_LIMIT) {
            dismiss();
            return;
        }

        overlay.dataset.clicks = String(state.clicks);
    };

    overlay.addEventListener('click', handleClick);
    overlay.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        handleClick();
    });

    const handleLoad = () => {
        if (state.dismissed) return;
        state.hideTimer = window.setTimeout(dismiss, HIDE_DELAY);
    };

    iframe.addEventListener('load', handleLoad, { once: true });

    // main.js の実行前に iframe の load が完了していた場合も取りこぼさない。
    if (iframe.dataset.windowLoaded === 'true') {
        handleLoad();
    }
}

/**
 * DOM に存在する iframe を先行して監視する。
 * main.js の外部コンポーネント読み込み待ちで load を取り逃がさないよう、
 * エントリポイントのできるだけ早い段階から呼び出す。
 */
export function installWindowSplash(root = document) {
    root.querySelectorAll('iframe').forEach(initIframeSplash);
}

/** 後から生成されるウィンドウ用。 */
export function initWindowSplash(windowEl) {
    windowEl?.querySelectorAll('iframe').forEach(initIframeSplash);
}
