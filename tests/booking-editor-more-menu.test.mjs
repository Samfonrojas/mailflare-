import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const p = 'src/app/(calendar)/booking/booking-editor.tsx'
const s = fs.readFileSync(p, 'utf8')

test('booking More menu is a real popover outside the scrolling area, not a clipped footer fragment', () => {
  assert.match(s, /setMoreOpen/)
  assert.ok(s.includes('data-testid="booking-more-menu"'), 'menu needs a stable test id')
  // The menu must be rendered in a fixed-position layer so `overflow-hidden` on the
  // editor panel cannot clip it; bottom-full inside the footer gets cut off.
  assert.ok(/fixed\s+[^\"]*bottom-16/.test(s) || /fixed\s+[^\"]*bottom-\d+/.test(s),
    'menu must use fixed positioning')
  assert.ok(/role="menu"/.test(s), 'menu needs role=menu')
  assert.ok(/aria-haspopup="menu"/.test(s), 'trigger needs aria-haspopup')
})
