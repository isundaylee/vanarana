import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { readPractice } from './src/ear-training/practiceLinks.ts'

const tracks = new Set(['my-mistakes', 'dominant-colors', 'chord-quality', 'bass-inversions', 'voice-separation', 'chromatic-solfege', 'chord-progressions', 'dictation'])
const queueId = z.string().regex(/^[a-f0-9]{32}$/)
const exercise = z.strictObject({
  title: z.string().trim().min(1).max(200).refine(title => !/\p{Cc}/u.test(title)),
  href: z.string().max(2048).refine(href => {
    const match = /^#quizzes\/ear-training\/([a-z-]+)\?([^#?\s]+)$/.exec(href)
    if (!match || !tracks.has(match[1])) return false
    const setup = readPractice(match[1], match[2])
    if (setup?.quizId === 'my-mistakes') return setup.settings.mode === 'Transfer' && !!setup.settings.sources?.length
    return !!setup && !setup.explore
  }),
})
export const queueChange = z.union([
  z.strictObject({ action: z.literal('append'), items: exercise.array().min(1) }),
  z.strictObject({ action: z.enum(['complete', 'remove']), id: queueId }),
])
export const queueSchema = z.object({ items: exercise.extend({ id: queueId }).array() })

export function updateQueue(items, change) {
  if (change.action === 'append') {
    return items.concat(change.items.map(item => ({ id: randomUUID().replaceAll('-', ''), ...item })))
  }
  return items.filter(item => item.id !== change.id)
}
