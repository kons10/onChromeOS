/**
 * Owns event listeners and scheduled work for a UI subsystem.
 * Calling dispose() is safe more than once.
 */

export function createLifecycle() {
    const cleanups = new Set();
    let disposed = false;

    function add(cleanup) {
        if (typeof cleanup !== 'function') {
            throw new TypeError('Lifecycle cleanup must be a function.');
        }

        if (disposed) {
            cleanup();
            return () => {};
        }

        cleanups.add(cleanup);
        return () => {
            if (!cleanups.delete(cleanup)) return;
            cleanup();
        };
    }

    function listen(target, type, listener, options) {
        if (!target?.addEventListener) {
            throw new TypeError('Lifecycle listener target must support addEventListener.');
        }

        target.addEventListener(type, listener, options);
        return add(() => target.removeEventListener(type, listener, options));
    }

    function interval(callback, delay, ...args) {
        const id = globalThis.setInterval(callback, delay, ...args);
        return add(() => globalThis.clearInterval(id));
    }

    function timeout(callback, delay, ...args) {
        const id = globalThis.setTimeout(() => {
            cleanups.delete(cancel);
            if (!disposed) callback();
        }, delay, ...args);

        const cancel = () => globalThis.clearTimeout(id);
        return add(cancel);
    }

    function dispose() {
        if (disposed) return;
        disposed = true;

        for (const cleanup of [...cleanups].reverse()) {
            cleanups.delete(cleanup);
            try {
                cleanup();
            } catch (error) {
                console.error('Lifecycle cleanup failed:', error);
            }
        }
    }

    return Object.freeze({ add, listen, interval, timeout, dispose, get disposed() { return disposed; } });
}
