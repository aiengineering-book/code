// #book ch10-semantic-chunk
// ch10-ingestion/server/src/lib/chunkers/semantic.ts
import { embedBatch } from '../embedding.js';
import { cosineSimilarity } from '../similarity.js';
import type { TextChunk } from './fixed-size.js';

/**
 * Semantic chunking: group similar sentences, split on topic transitions
 * @param breakpointThreshold Split when adjacent sentence similarity drops below this
 */
export async function semanticChunk(
  text: string,
  options: {
    maxChunkSize?: number;
    breakpointThreshold?: number;
  } = {},
): Promise<TextChunk[]> {
  const { maxChunkSize = 1500, breakpointThreshold = 0.7 } = options;

  // 1. Split into sentences. A sentence ends at . ! or ? followed by
  //    whitespace, or at a line break, so "3.5" stays one token.
  //    Each sentence keeps its position, so chunks can be cut from the
  //    original text instead of being rebuilt from pieces.
  const sentences: { text: string; start: number; end: number }[] = [];
  let sentenceStart = 0;
  for (const boundary of [...text.matchAll(/(?<=[.!?])\s+|\n+/g), null]) {
    const sentenceEnd = boundary ? boundary.index : text.length;
    const raw = text.slice(sentenceStart, sentenceEnd);
    if (raw.trim()) {
      const start = sentenceStart + raw.length - raw.trimStart().length;
      sentences.push({ text: raw.trim(), start, end: start + raw.trim().length });
    }
    if (boundary) sentenceStart = boundary.index + boundary[0].length;
  }

  if (sentences.length === 0) return [];
  if (sentences.length === 1) {
    const only = sentences[0]!;
    return [{ content: only.text, index: 0, startChar: only.start, endChar: only.end }];
  }

  // 2. Generate embeddings for all sentences
  console.log(
    `Semantic chunking: generating embeddings for ${sentences.length} sentences...`,
  );
  const embeddings = await embedBatch(sentences.map((s) => s.text));

  // 3. Find breakpoints (adjacent sentences with low similarity)
  const breakpoints = new Set<number>();

  for (let i = 0; i < sentences.length - 1; i++) {
    const sim = cosineSimilarity(
      embeddings[i]!.embedding,
      embeddings[i + 1]!.embedding,
    );

    // Similarity below threshold = topic jump = breakpoint
    if (sim < breakpointThreshold) {
      breakpoints.add(i + 1);
    }
  }

  // 4. Group sentences into chunks at breakpoints, and before a chunk would
  //    exceed maxChunkSize. Each chunk is the original text from its first
  //    sentence to its last.
  const chunks: TextChunk[] = [];
  let groupStart = 0; // index of the first sentence in the current chunk

  for (let i = 1; i <= sentences.length; i++) {
    const isEnd = i === sentences.length;
    const wouldBeTooLarge =
      !isEnd && sentences[i]!.end - sentences[groupStart]!.start > maxChunkSize;

    if (isEnd || breakpoints.has(i) || wouldBeTooLarge) {
      const startChar = sentences[groupStart]!.start;
      const endChar = sentences[i - 1]!.end;
      chunks.push({
        content: text.slice(startChar, endChar),
        index: chunks.length,
        startChar,
        endChar,
      });
      groupStart = i;
    }
  }

  return chunks;
}
// #endbook
