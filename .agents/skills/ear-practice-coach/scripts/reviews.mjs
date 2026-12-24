// Read-only coach view of the practice plan. Run with Node 24 from the repo.
import { parseArgs } from 'node:util'
import '../../../../tests/register.mjs'

const { values } = parseArgs({ options: {
  origin: { type: 'string', default: process.env.VANARANA_QUEUE_ORIGIN ?? 'http://10.88.10.214:5173' },
  json: { type: 'boolean' },
} })
const { reviewSchedule } = await import('../../../../src/ear-training/reviewSchedule.ts')
const { milestoneState } = await import('../../../../src/ear-training/milestones.ts')
const response = await fetch(new URL('/api/quiz-results', values.origin), {
  signal: AbortSignal.timeout(10000), redirect: 'error',
})
if (!response.ok) throw Error('Unable to load quiz results (HTTP ' + response.status + ')')
const { results, milestones } = await response.json()
const reviews = reviewSchedule(results, milestoneState.parse(milestones)).map(review => ({
  ...review, href: 'https://vanarana.ljh.me/' + review.href,
}))
if (values.json) console.log(JSON.stringify(reviews, null, 2))
else for (const { due, dueOn, title, name, href, maintenance, last, reason, confusion } of reviews) {
  console.log([due ? 'Due ' + dueOn : dueOn ?? 'New', title, maintenance ? 'Maintenance' : 'Active', name,
    last && last.kind + ' ' + last.correct + '/8', reason, confusion].filter(Boolean).join(' · '))
  console.log('  ' + href)
}
