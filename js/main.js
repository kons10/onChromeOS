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

// Material Web Components（副作用のみの外部バンドル）
await import('./npmbundle/material.web.mjs');
splash.setStatus('Loading MWC.JS', 'done');

const desktopLifecycle = createLifecycle();

function initializeDesktop() {
    splash.setStatus('Initializing desktop');

    initWindowManager();
    initShelf(desktopLifecycle);
    initLauncher(desktopLifecycle);
    initQuickSettings(desktopLifecycle);
    initShortcuts(desktopLifecycle);

    splash.setStatus('Initializing desktop', 'done');
    splash.finish();
}

// MWC.JS の読み込み中に DOMContentLoaded が発火している場合があるため、
// readyState を確認してから初期化する。
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeDesktop, { once: true });
} else {
    initializeDesktop();
}
