import test from 'node:test'
import assert from 'node:assert/strict'
import { cloneUrl } from '../worker/main.mjs'

test('copy uses a GitHub HTTPS clone URL', () => {
  assert.equal(cloneUrl('a/one'), 'https://github.com/a/one.git')
  assert.throws(() => cloneUrl('../one'))
})
