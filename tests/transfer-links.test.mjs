import { test } from 'node:test'
import assert from 'node:assert/strict'
import { queueChange } from '../practice-queue.mjs'
import { practiceQuery, readPractice } from '../src/ear-training/practiceLinks.ts'
import { describeSetup } from '../src/ear-training/results/setups.ts'

test('recording transfer is scoped to selected charts and keeps unseen and review distinct', () => {
  const quizId = 'my-mistakes'
  const canQueue = query => queueChange.safeParse({ action: 'append',
    items: [{ title: 'Transfer', href: '#quizzes/ear-training/my-mistakes?' + query }] }).success
  assert.ok(readPractice(quizId, 'practice=Transfer'))
  assert.equal(canQueue('practice=Transfer'), false)
  const keys = new Set()
  for (const reviewSeen of [true, false]) for (const group of ['Different bass', 'Root pairs']) {
    const settings = { mode: 'Transfer', group, sources: ['a_b', 'c-d'], reviewSeen, focus: '',
      padding: { leadIn: 2, release: 1 } }
    const query = practiceQuery({ quizId, data: { settings } })
    const parsed = readPractice(quizId, query)
    assert.deepEqual(parsed, { quizId, settings })
    assert.ok(canQueue(query.slice(1)))
    keys.add(describeSetup(parsed).key)
  }
  assert.equal(keys.size, 4)
  for (const query of ['practice=Transfer&sources=..', 'practice=Transfer&group=Same+bass',
    'practice=Transfer&focus=a', 'practice=Recordings&sources=x', 'practice=Transfer&sources=x,x',
    'practice=Transfer&reviewSeen=yes']) {
    assert.equal(readPractice(quizId, query), undefined, query)
    assert.equal(canQueue(query), false)
  }
})
