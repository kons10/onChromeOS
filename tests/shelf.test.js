import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizePinnedAppIds, shouldShowOnShelf } from '../js/vanilla/shelf.js';

test('normalizePinnedAppIds keeps unique allowed string ids only', () => {
    assert.deepEqual(
        normalizePinnedAppIds(['browser', 'browser', 'mail', 123, 'calculator', null]),
        ['browser', 'calculator']
    );
    assert.deepEqual(normalizePinnedAppIds('not-an-array'), []);
    assert.deepEqual(normalizePinnedAppIds(null), []);
});

test('shouldShowOnShelf returns true only for running or pinned apps', () => {
    const running = new Set(['calculator', 'app-123']);
    const pinned = new Set(['browser', 'calculator']);

    assert.equal(shouldShowOnShelf('calculator', running, pinned), true);
    assert.equal(shouldShowOnShelf('app-123', running, pinned), true);
    assert.equal(shouldShowOnShelf('browser', running, pinned), true);
    assert.equal(shouldShowOnShelf('calendar', running, pinned), false);
    assert.equal(shouldShowOnShelf('chat', running, pinned), false);
    assert.equal(shouldShowOnShelf('', running, pinned), false);
});
