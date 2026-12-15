/**
 * Small framework-free state container for core application state.
 * Updates are synchronous and subscribers receive immutable snapshots.
 */

export function createStore(initialState) {
    let state = Object.freeze({ ...initialState });
    const subscribers = new Set();

    function getState() {
        return state;
    }

    function setState(update) {
        const nextState = typeof update === 'function'
            ? update(state)
            : update;

        if (!nextState || typeof nextState !== 'object' || Array.isArray(nextState)) {
            throw new TypeError('Store state must be an object.');
        }

        const nextKeys = Object.keys(nextState);
        const currentKeys = Object.keys(state);
        if (nextKeys.length === currentKeys.length &&
            nextKeys.every(key => Object.hasOwn(state, key) && Object.is(state[key], nextState[key]))) {
            return state;
        }

        state = Object.freeze({ ...nextState });
        subscribers.forEach(listener => listener(state));
        return state;
    }

    function subscribe(listener, { emitCurrent = false } = {}) {
        if (typeof listener !== 'function') {
            throw new TypeError('Store subscriber must be a function.');
        }

        subscribers.add(listener);
        if (emitCurrent) listener(state);

        return () => subscribers.delete(listener);
    }

    return Object.freeze({ getState, setState, subscribe });
}
