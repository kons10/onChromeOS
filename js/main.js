// main.js — アプリケーションのエントリポイント。
// 起動順序とデスクトップ全体のライフサイクルをここで管理する。

import { splash } from './splash.js';
import { installWindowSplash } from './window-splash.js';
import { createLifecycle } from './core/lifecycle.js';
import { initWindowManager } from './vanilla/window-manager.js';
import { initShelf } from './vanilla/shelf.js';
import { initLauncher } from './vanilla/launcher.js';
import { initQuickSettings } from './vanilla/quick-settings.js';
import { initShortcuts } from './vanilla/shortcuts.js';

// MWC.JS の読み込みを待つ前に iframe の load を監視する。
installWindowSplash();

splash.setStatus('Loading MWC.JS');

// Material Web Components は並列で読み込み、デスクトップ初期化をブロックしない。
const mwcPromise = import('./npmbundle/material.web.mjs')
    .then(() => {
        splash.setStatus('Loading MWC.JS', 'done');
    })
    .catch((err) => {
        console.error('Failed to load MWC.JS:', err);
        splash.setStatus('Loading MWC.JS', 'error');
    });

const desktopLifecycle = createLifecycle();

function initializeDesktop() {
    splash.setStatus('Initializing desktop');

    initWindowManager();
    initShelf(desktopLifecycle);
    initLauncher(desktopLifecycle);
    initQuickSettings(desktopLifecycle);
    initShortcuts(desktopLifecycle);

    splash.setStatus('Initializing desktop', 'done');

    if (splash.mode === 'more') {
        mwcPromise.finally(() => splash.finish());
    } else {
        splash.finish();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeDesktop, { once: true });
} else {
    initializeDesktop();
}
