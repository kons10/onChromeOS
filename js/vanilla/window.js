// window.js - ウィンドウのドラッグ＆リサイズ機能
import { Draggable } from 'https://esm.sh/@neodrag/vanilla@2.3.1';
// Drag behavior is configured by the window manager through callbacks.
// This module deliberately has no dependency on window-manager.js.

// ドラッグの neodrag オプションを生成（インスタンスの生成・再生成で共通利用）
export function createDragOptions({
    onDragStart = () => {},
    onDragMove = () => {},
    onDragFinish = () => {},
    onDragEnd = () => {},
} = {}) {
    return {
        handle: '.title-bar',
        // ボタン領域（最小化/最大化/閉じる）でのドラッグ開始を除外
        cancel: '.title-bar-right',
        // 既存の .dragging / .dragged クラス名に合わせる
        defaultClassDragging: 'dragging',
        defaultClassDragged: 'dragged',
        onDragStart: ({ rootNode }) => {
            // 最大化状態ではドラッグさせない（念のためのガード）
            if (rootNode.hasAttribute('data-maximized')) return;

            // タイリング先のプレビューを表示開始
            onDragStart(rootNode);

            // neodrag の DragEventData には PointerEvent が含まれないため、
            // ドラッグ中だけ document の pointermove を監視する。
            const previewMoveHandler = (event) => {
                onDragMove(event.clientX, event.clientY);
            };
            rootNode._tilePreviewMoveHandler = previewMoveHandler;
            document.addEventListener('pointermove', previewMoveHandler, { passive: true });

            // ドラッグ中は iframe がイベントを奪うのを防ぐ
            const iframe = rootNode.querySelector('iframe');
            if (iframe) iframe.style.pointerEvents = 'none';
        },
        onDragEnd: ({ rootNode }) => {
            // タイリング先プレビュー用の pointermove を解除
            if (rootNode._tilePreviewMoveHandler) {
                document.removeEventListener('pointermove', rootNode._tilePreviewMoveHandler);
                rootNode._tilePreviewMoveHandler = null;
            }

            // ドラッグ終了時に iframe のポインター操作を元に戻す
            const iframe = rootNode.querySelector('iframe');
            if (iframe) iframe.style.pointerEvents = '';

            // プレビューを消してから、エッジへのドロップ処理へ渡す
            onDragFinish();

            // エッジへのドロップなら最大化/スナップ、通常ドロップは位置を確定
            onDragEnd(rootNode);
        },
    };
}

export function initWindowDrag(createOptions = createDragOptions) {
    document.querySelectorAll('.window').forEach(windowEl => {
        // 初期位置を絶対座標に固定（CSS の translateX(-50%) 中央寄せから切り替え）
        const rect = windowEl.getBoundingClientRect();
        windowEl.style.left = `${rect.left}px`;
        windowEl.style.top = `${rect.top}px`;
        windowEl.style.transform = 'none';

        // neodrag インスタンスを生成して保持（window-manager.js から操作可能にする）
        windowEl._dragInstance = new Draggable(windowEl, createOptions());
    });
}
