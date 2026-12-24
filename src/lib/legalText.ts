export interface LegalBlock { kind: 'text' | 'list'; lines: string[] }
export interface LegalSection { number: number; title: string; blocks: LegalBlock[] }
export interface LegalText { title: string; intro: LegalBlock[]; sections: LegalSection[] }

/** Reads the small format the API publishes: "# " title, "## 1. " sections, "- " lists and paragraphs. */
export function parseLegalText(content: string): LegalText {
  const result: LegalText = { title: '', intro: [], sections: [] }
  for (const part of content.split(/\n{2,}/).map((text) => text.trim()).filter(Boolean)) {
    const heading = /^## (\d+)\. (.+)$/.exec(part)
    if (heading) {
      result.sections.push({ number: Number(heading[1]), title: heading[2]!, blocks: [] })
    } else if (part.startsWith('# ')) {
      result.title = part.slice(2)
    } else {
      const lines = part.split('\n')
      const isList = lines.every((line) => line.startsWith('- '))
      const block: LegalBlock = isList
        ? { kind: 'list', lines: lines.map((line) => line.slice(2)) }
        : { kind: 'text', lines: [lines.join(' ')] }
      const section = result.sections.at(-1)
      if (section) section.blocks.push(block)
      else result.intro.push(block)
    }
  }
  return result
}
