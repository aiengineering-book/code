// #book ch10-recursive-chunk
// ch10-ingestion/server/src/lib/chunkers/recursive.ts
import type { TextChunk } from './fixed-size.js';

// Separator priority: paragraph > sentence > word > character
const SEPARATORS = ['\n\n', '\n', '.', '!', '?', ';', ' ', ''];

export function recursiveChunk(
  text: string,
  options: { chunkSize: number; overlap: number } = {
    chunkSize: 1000,
    overlap: 200,
  },
): TextChunk[] {
  const chunks: TextChunk[] = [];
  splitRecursive(
    text,
    0,
    options.chunkSize,
    options.overlap,
    SEPARATORS,
    chunks,
  );
  return chunks;
}

function splitRecursive(
  text: string,
  startOffset: number,
  chunkSize: number,
  overlap: number,
  separators: string[],
  result: TextChunk[],
): void {
  // Text short enough — it's one chunk
  if (text.length <= chunkSize) {
    pushChunk(result, text, startOffset);
    return;
  }

  // Try the current separator
  const [separator, ...remainingSeparators] = separators;

  if (separator === undefined) {
    // Exhausted all separators — force split by size
    for (let i = 0; i < text.length; i += chunkSize - overlap) {
      pushChunk(result, text.slice(i, i + chunkSize), startOffset + i);
    }
    return;
  }

  const parts = separator ? text.split(separator) : [text];

  let currentChunk = '';
  let currentStart = startOffset;
  let partStart = startOffset; // where the current part begins in the original text

  for (const part of parts) {
    const candidate = currentChunk ? currentChunk + separator + part : part;

    if (candidate.length <= chunkSize) {
      if (!currentChunk) currentStart = partStart;
      currentChunk = candidate;
    } else {
      // Current chunk is full — save and start a new one
      if (currentChunk.trim()) {
        if (currentChunk.length > chunkSize) {
          // Too large — recurse with a finer separator
          splitRecursive(
            currentChunk,
            currentStart,
            chunkSize,
            overlap,
            remainingSeparators,
            result,
          );
        } else {
          pushChunk(result, currentChunk, currentStart);
        }
      }

      // New chunk starts with the overlap from the previous chunk.
      // The overlap, the separator and the part are contiguous in the
      // original text, so the new chunk starts `overlap` characters
      // before the end of the previous one.
      const overlapText = overlap > 0 ? currentChunk.slice(-overlap) : '';
      currentStart = overlapText
        ? currentStart + currentChunk.length - overlapText.length
        : partStart;
      currentChunk = overlapText ? overlapText + separator + part : part;
    }
    partStart += part.length + separator.length;
  }

  // Handle the final chunk, which can also be too large once the overlap
  // is added
  if (currentChunk.length > chunkSize) {
    splitRecursive(
      currentChunk,
      currentStart,
      chunkSize,
      overlap,
      remainingSeparators,
      result,
    );
  } else {
    pushChunk(result, currentChunk, currentStart);
  }
}

// Trims the chunk and moves its offsets to match, so that
// text.slice(startChar, endChar) === content
function pushChunk(result: TextChunk[], raw: string, start: number): void {
  const content = raw.trim();
  if (!content) return;
  const lead = raw.length - raw.trimStart().length;
  result.push({
    content,
    index: result.length,
    startChar: start + lead,
    endChar: start + lead + content.length,
  });
}
// #endbook
