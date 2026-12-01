import { describe, expect, it, vi } from 'vitest';
import { hierarchicalChunk } from './hierarchical.js';
import { recursiveChunk } from './recursive.js';
import { semanticChunk } from './semantic.js';

// Sentences about cats embed as [1, 0], everything else as [0, 1], so the
// semantic chunker splits exactly where the topic changes. No API calls.
vi.mock('../embedding.js', () => ({
  embedBatch: async (texts: string[]) =>
    texts.map((text) => ({
      text,
      embedding: /cat/i.test(text) ? [1, 0] : [0, 1],
      tokens: 0,
    })),
}));

const doc = `# Guide

Intro paragraph before any section. Version 3.5 shipped in 2024.

## Cats

Cats sleep a lot. A cat can sleep 16 hours a day.
Cats also groom themselves.

## Databases

Postgres stores rows in pages. Indexes speed up lookups, e.g. B-trees.

### Vacuum

Vacuum reclaims dead tuples.`;

// Every chunk must point at exactly its own text in the source document
function expectOffsets(chunks: { content: string; startChar: number; endChar: number }[]) {
  expect(chunks.length).toBeGreaterThan(0);
  for (const c of chunks) {
    expect(doc.slice(c.startChar, c.endChar)).toBe(c.content);
  }
}

describe('recursiveChunk', () => {
  it('offsets point at the chunk text, with and without overlap', () => {
    for (const options of [
      { chunkSize: 60, overlap: 20 },
      { chunkSize: 60, overlap: 0 },
      { chunkSize: 25, overlap: 10 },
    ]) {
      expectOffsets(recursiveChunk(doc, options));
    }
  });

  it('keeps chunks within chunkSize', () => {
    for (const c of recursiveChunk(doc, { chunkSize: 60, overlap: 20 })) {
      expect(c.content.length).toBeLessThanOrEqual(60);
    }
  });
});

describe('hierarchicalChunk', () => {
  const chunks = hierarchicalChunk(doc);

  it('offsets point at the chunk text', () => expectOffsets(chunks));

  it('produces sections and paragraphs, without heading lines as paragraphs', () => {
    const sections = chunks.filter((c) => c.level === 'section');
    expect(sections.map((s) => s.sectionTitle)).toEqual(['Guide', 'Cats', 'Databases', 'Vacuum']);
    const paragraphs = chunks.filter((c) => c.level === 'paragraph');
    expect(paragraphs.some((p) => p.content.startsWith('#'))).toBe(false);
    expect(paragraphs.at(-1)?.content).toBe('Vacuum reclaims dead tuples.');
    for (const p of paragraphs) {
      expect(chunks[p.parentIndex!]?.level).toBe('section');
    }
  });

  it('keeps text before the first heading', () => {
    const plain = 'First paragraph.\n\nSecond paragraph.';
    const flat = hierarchicalChunk(plain);
    expect(flat.filter((c) => c.level === 'paragraph').map((c) => c.content)).toEqual([
      'First paragraph.',
      'Second paragraph.',
    ]);
  });
});

describe('semanticChunk', () => {
  it('splits on topic changes and keeps the original text', async () => {
    const chunks = await semanticChunk(doc, { breakpointThreshold: 0.5 });
    expectOffsets(chunks);
    expect(chunks.some((c) => c.content.includes('Version 3.5 shipped'))).toBe(true);
    // The heading mentions cats too, so it opens the cat chunk
    const catChunk = chunks.find((c) => c.content.includes('Cats sleep'));
    expect(catChunk?.content).toBe(
      '## Cats\n\nCats sleep a lot. A cat can sleep 16 hours a day.\nCats also groom themselves.',
    );
  });

  it('never exceeds maxChunkSize when sentences fit', async () => {
    const chunks = await semanticChunk(doc, { breakpointThreshold: 0, maxChunkSize: 80 });
    expectOffsets(chunks);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(80);
  });
});
