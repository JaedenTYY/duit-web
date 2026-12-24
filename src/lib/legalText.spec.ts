import { expect, it } from 'vitest'
import { parseLegalText } from './legalText'

it('reads the title, introduction, numbered sections, lists and paragraphs', () => {
  const text = parseLegalText('# Notice\n\nIntro.\n\n## 1. What we keep\n\nFirst line\ncontinues.\n\n- One\n- Two\n\n## 2. Contact\n\nWrite to us.\n')
  expect(text).toEqual({
    title: 'Notice',
    intro: [{ kind: 'text', lines: ['Intro.'] }],
    sections: [
      { number: 1, title: 'What we keep', blocks: [{ kind: 'text', lines: ['First line continues.'] }, { kind: 'list', lines: ['One', 'Two'] }] },
      { number: 2, title: 'Contact', blocks: [{ kind: 'text', lines: ['Write to us.'] }] },
    ],
  })
})
