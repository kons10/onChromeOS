/**
 * Safe JSON persistence helpers.
 *
 * Storage access is deliberately isolated here so browser storage failures
 * (private mode, quota limits, disabled storage) never break desktop startup.
 */

export function readJSON(key, fallback, storage) {
    try {
        const target = storage ?? globalThis.localStorage;
        const raw = target.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

export function writeJSON(key, value, storage) {
    try {
        const target = storage ?? globalThis.localStorage;
        target.setItem(key, JSON.stringify(value));
        return true;
    } catch {
        return false;
    }
}

export function removeStoredValue(key, storage) {
    try {
        const target = storage ?? globalThis.localStorage;
        target.removeItem(key);
        return true;
    } catch {
        return false;
    }
}
