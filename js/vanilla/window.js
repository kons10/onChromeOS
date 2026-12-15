// window.js - ウィンドウのドラッグ＆リサイズ機能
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

            // ドラッグ開始時の画面上端からの距離を記録する。
            // transform側で上方向への移動量を制限し、ウィンドウが画面外へ逃げないようにする。
            rootNode._dragStartTop = rootNode.getBoundingClientRect().top;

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
        // 上端より上へは移動させない。上端に到達した状態でドロップすれば最大化処理へ進む。
        transform: ({ offsetX, offsetY, rootNode }) => {
            const minOffsetY = -(rootNode._dragStartTop ?? 0);
            const boundedOffsetY = Math.max(offsetY, minOffsetY);
            return `translate3d(${offsetX}px, ${boundedOffsetY}px, 0)`;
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
