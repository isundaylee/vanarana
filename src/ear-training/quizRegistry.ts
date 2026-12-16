import categories from '../../content/quizzes/categories.json' with { type: 'json' }

export type QuizEntry = { id: string; title: string; href: string; detail: string }
export type QuizCategory = { id: string; title: string; quizzes: QuizEntry[] }

export const quizCategories: QuizCategory[] = categories
