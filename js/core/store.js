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

        if (Object.keys(nextState).every(key => Object.is(state[key], nextState[key])) &&
            Object.keys(state).length === Object.keys(nextState).length) {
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
