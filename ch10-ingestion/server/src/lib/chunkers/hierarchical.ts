// #book ch10-hierarchical-chunk
// ch10-ingestion/server/src/lib/chunkers/hierarchical.ts
import type { TextChunk } from './fixed-size.js';

export interface HierarchicalChunk extends TextChunk {
  level: 'section' | 'paragraph' | 'sentence';
  parentIndex?: number; // index of the parent chunk
  sectionTitle?: string; // title of the containing section
}

/**
 * Hierarchical chunking: extracts Markdown section structure.
 * Text before the first heading becomes a section with an empty title, so a
 * document without headings falls back to paragraph chunks.
 */
export function hierarchicalChunk(text: string): HierarchicalChunk[] {
  const chunks: HierarchicalChunk[] = [];

  // Every H1–H3 heading line starts a section
  const headings = [...text.matchAll(/^#{1,3}[ \t]+(.+)$/gm)];
  const sections = [
    { title: '', start: 0, bodyStart: 0 },
    ...headings.map((h) => ({
      title: h[1]!.trim(),
      start: h.index,
      bodyStart: h.index + h[0].length,
    })),
  ];

  let chunkIndex = 0;
  for (let i = 0; i < sections.length; i++) {
    const { title, start, bodyStart } = sections[i]!;
    const end = sections[i + 1]?.start ?? text.length;

    // The section chunk: heading plus body
    const section = slice(text, start, end);
    if (!section) continue;
    const sectionIdx = chunkIndex++;
    chunks.push({ ...section, index: sectionIdx, level: 'section', sectionTitle: title });

    // Paragraph chunks: the body after the heading, split on blank lines
    const pushParagraph = (from: number, to: number) => {
      const para = slice(text, from, to);
      if (para) {
        chunks.push({
          ...para,
          index: chunkIndex++,
          level: 'paragraph',
          parentIndex: sectionIdx,
          sectionTitle: title,
        });
      }
    };

    let paraStart = bodyStart;
    for (const gap of text.slice(bodyStart, end).matchAll(/\n\n+/g)) {
      pushParagraph(paraStart, bodyStart + gap.index);
      paraStart = bodyStart + gap.index + gap[0].length;
    }
    pushParagraph(paraStart, end);
  }

  return chunks;
}

// Trimmed text between two offsets, with offsets that point at the trimmed
// text, so that text.slice(startChar, endChar) === content
function slice(text: string, from: number, to: number) {
  const raw = text.slice(from, to);
  const content = raw.trim();
  if (!content) return null;
  const startChar = from + raw.length - raw.trimStart().length;
  return { content, startChar, endChar: startChar + content.length };
}
// #endbook
