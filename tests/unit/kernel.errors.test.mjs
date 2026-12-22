// The log's helper for thrown values (src/core/errors.js, messageOf): it turns any thrown value into text for a log
// line, and never throws itself, whatever was thrown.
// Run: node --test --import ./tools/lib/test-globals.mjs tests/unit/kernel.errors.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messageOf } from '../../src/core/errors.js';

test('messageOf: an Error gives its message, any other value its text', () => {
  assert.equal(messageOf(new Error('boom')), 'boom');
  assert.equal(messageOf(new TypeError('bad type')), 'bad type');
  assert.equal(messageOf('plain'), 'plain');
  assert.equal(messageOf(42), '42');
  assert.equal(messageOf(null), 'null');
  assert.equal(messageOf(undefined), 'undefined');
  assert.equal(messageOf(Symbol('s')), 'Symbol(s)');
  assert.equal(messageOf({ toString: () => 'told' }), 'told');
});

test('messageOf: a value that cannot be turned into text gives a fixed text and does not throw', () => {
  const noPrototype = Object.create(null);
  const badText = {
    toString() {
      throw new Error('no text');
    },
  };
  const badMessage = new Error('hidden');
  Object.defineProperty(badMessage, 'message', {
    get() {
      throw new Error('no message');
    },
  });
  const trap = () => {
    throw new Error('trap');
  };
  const hostile = new Proxy({}, { get: trap, getPrototypeOf: trap, has: trap });
  for (const value of [noPrototype, badText, badMessage, hostile]) {
    assert.doesNotThrow(() => messageOf(value));
    assert.equal(typeof messageOf(value), 'string');
  }
  assert.equal(messageOf(noPrototype), messageOf(hostile), 'one fixed text for every value with no text');
});
