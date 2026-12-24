import assert from 'node:assert/strict'
import { test } from 'node:test'
import { practiceQuery, readPractice } from '../src/ear-training/practiceLinks.ts'
import { describeSetup } from '../src/ear-training/results/setups.ts'
import { queueChange } from '../practice-queue.mjs'

test('tonic references and grouping survive links and remain separate from assessment', () => {
  const quizId = 'chromatic-solfege'
  const keys = new Set()
  for (const extra of ['', '&grouped=1', '&cadence=1', '&cadence=1&grouped=1']) {
    const query = 'practice=b2,b3&randomKey=1' + extra
    const setup = readPractice(quizId, query)
    const settings = setup.settings
    const link = practiceQuery({ quizId, data: { settings } })
    assert.deepEqual(readPractice(quizId, link), setup)
    keys.add(describeSetup(setup).key)
    assert.ok(queueChange.safeParse({ action: 'append',
      items: [{ title: 'Ra vs Me', href: '#quizzes/ear-training/' + quizId + link }] }).success)
  }
  assert.equal(keys.size, 4)
  for (const extra of ['grouped=1', 'cadence=no', 'grouped=3', 'cadence=1&cadence=0']) {
    assert.equal(readPractice(quizId, 'practice=1,3,5&' + extra), undefined)
  }
})
