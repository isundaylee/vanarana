import questions from '../../content/quizzes/picardy-thirds/questions.json' with { type: 'json' }

export type Answer = 'minor' | 'picardy'
export type Study = { id: number; type: Answer; key: string; instrument: string; progression: string; third: string; explanation: string }

export const studies: Study[] = questions.map(question => {
  const { type } = question
  if (type !== 'minor' && type !== 'picardy') {
    throw new Error(`Unknown answer for question ${question.id}: ${type}`)
  }
  return { ...question, type }
})
