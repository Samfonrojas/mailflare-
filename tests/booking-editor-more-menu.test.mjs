import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const p = 'src/app/(calendar)/booking/booking-editor.tsx'
const s = fs.readFileSync(p, 'utf8')

test('booking editor no longer renders the More menu', () => {
  assert.ok(!s.includes('booking.editor.more'), 'no More label')
  assert.ok(!s.includes('MoreHorizontal'), 'no More icon import')
  assert.ok(!s.includes('moreOpen'), 'no More state')
  assert.ok(!s.includes('booking-more-menu'), 'no More popover')
  assert.ok(!s.includes('onToggleEnabled()'), 'no toggle action')
  assert.ok(!s.includes('onDelete()'), 'no delete action')
})
