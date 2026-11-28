import test from 'node:test'
import assert from 'node:assert/strict'
import { createWindowModeSwitch, waitForFold } from '../src/utils/windowModeSwitch.js'

function gate() {
  let release
  const promise = new Promise(resolve => { release = resolve })
  return { promise, release }
}

test('a delayed native resize retains the last visible surface and coalesces later destinations', async () => {
  const entered = gate(), resized = gate(), sizes = [], visible = ['ball']
  const modes = createWindowModeSwitch({
    initial: 'ball', prepare() {},
    async resize(next) {
      sizes.push(next)
      if (next === 'compass') { entered.release(); await resized.promise }
    },
    present: next => visible.push(next), failed: assert.fail
  })
  const first = modes.request('compass')
  await entered.promise
  modes.request('ball')
  modes.request('settings')
  assert.deepEqual(visible, ['ball'])
  resized.release()
  await first
  assert.deepEqual(sizes, ['compass', 'settings'])
  assert.deepEqual(visible, ['ball', 'settings'])
})

test('reopening during a fold cancels it without shrinking the native window', async () => {
  const folding = gate(), sizes = []
  const modes = createWindowModeSwitch({
    initial: 'compass',
    prepare(_shown, _next, signal) { folding.release(); return waitForFold(10000, signal) },
    resize: next => sizes.push(next), present: assert.fail, failed: assert.fail
  })
  const pending = modes.request('ball')
  await folding.promise
  modes.request('compass')
  await pending
  assert.deepEqual(sizes, [])
  assert.equal(modes.desired, 'compass')
})

test('a failed window change leaves the ball selectable and a second tap can succeed', async () => {
  const visible = ['ball'], errors = []
  let first = true
  const modes = createWindowModeSwitch({
    initial: 'ball', prepare() {},
    resize() { if (first) { first = false; throw Error('resize unavailable') } },
    present: next => visible.push(next), failed: error => errors.push(error.message)
  })
  await modes.request('compass')
  assert.deepEqual(visible, ['ball'])
  assert.deepEqual(errors, ['resize unavailable'])
  await modes.request('compass')
  assert.deepEqual(visible, ['ball', 'compass'])
})
