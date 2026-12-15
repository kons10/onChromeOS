import test from 'node:test';
import assert from 'node:assert/strict';

import { readJSON, writeJSON, removeStoredValue } from '../js/core/storage.js';
import { createStore } from '../js/core/store.js';
import { createLifecycle } from '../js/core/lifecycle.js';

function createMemoryStorage() {
    const values = new Map();
    return {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key)
    };
}

test('storage helpers round-trip JSON and tolerate malformed data', () => {
    const storage = createMemoryStorage();

    assert.equal(writeJSON('settings', { dark: true }, storage), true);
    assert.deepEqual(readJSON('settings', {}, storage), { dark: true });

    storage.setItem('broken', '{');
    assert.deepEqual(readJSON('broken', { safe: true }, storage), { safe: true });
    assert.equal(removeStoredValue('settings', storage), true);
    assert.deepEqual(readJSON('settings', { fallback: true }, storage), { fallback: true });
});

test('store publishes frozen snapshots and supports unsubscribe', () => {
    const store = createStore({ count: 0 });
    const snapshots = [];
    const unsubscribe = store.subscribe(state => snapshots.push(state));

    store.setState(state => ({ count: state.count + 1 }));
    unsubscribe();
    store.setState({ count: 2 });

    assert.equal(store.getState().count, 2);
    assert.equal(Object.isFrozen(store.getState()), true);
    assert.deepEqual(snapshots.map(state => state.count), [1]);
});

test('lifecycle removes listeners on dispose and is idempotent', () => {
    const lifecycle = createLifecycle();
    const target = new EventTarget();
    let calls = 0;

    lifecycle.listen(target, 'sample', () => calls++);
    target.dispatchEvent(new Event('sample'));
    lifecycle.dispose();
    lifecycle.dispose();
    target.dispatchEvent(new Event('sample'));

    assert.equal(calls, 1);
    assert.equal(lifecycle.disposed, true);
});

test('lifecycle immediately runs resources added after disposal', () => {
    const lifecycle = createLifecycle();
    let cleaned = false;

    lifecycle.dispose();
    lifecycle.add(() => { cleaned = true; });

    assert.equal(cleaned, true);
});

test('lifecycle clears intervals on dispose', () => {
    const lifecycle = createLifecycle();
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    let clearedId = null;

    globalThis.setInterval = () => 42;
    globalThis.clearInterval = (id) => { clearedId = id; };

    try {
        lifecycle.interval(() => {}, 10000);
        lifecycle.dispose();
        assert.equal(clearedId, 42);
    } finally {
        globalThis.setInterval = originalSetInterval;
        globalThis.clearInterval = originalClearInterval;
    }
});
