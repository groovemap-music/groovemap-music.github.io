import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

import { repositoryRoot } from './stylesheet.mjs';

// Reads a WOFF 1.0 file into its sfnt tables (each zlib-compressed on its own).
function woffTables(buffer) {
  assert.equal(
    buffer.toString('latin1', 0, 4),
    'wOFF',
    'expected a WOFF 1.0 file',
  );
  const count = buffer.readUInt16BE(12);
  const tables = new Map();
  for (let i = 0; i < count; i += 1) {
    const entry = 44 + i * 20;
    const tag = buffer.toString('latin1', entry, entry + 4);
    const offset = buffer.readUInt32BE(entry + 4);
    const compressed = buffer.readUInt32BE(entry + 8);
    const original = buffer.readUInt32BE(entry + 12);
    const data = buffer.subarray(offset, offset + compressed);
    tables.set(tag, compressed < original ? inflateSync(data) : data);
  }
  return tables;
}

// Unicode code point -> glyph id, from the format 4 (BMP) cmap subtable.
function characterMap(cmap) {
  const count = cmap.readUInt16BE(2);
  for (let i = 0; i < count; i += 1) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const offset = cmap.readUInt32BE(8 + i * 8);
    if (
      cmap.readUInt16BE(offset) !== 4 ||
      !((platform === 3 && encoding === 1) || platform === 0)
    ) {
      continue;
    }
    const segments = cmap.readUInt16BE(offset + 6) / 2;
    const ends = offset + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const rangeOffsets = deltas + segments * 2;
    return (codePoint) => {
      for (let s = 0; s < segments; s += 1) {
        if (codePoint > cmap.readUInt16BE(ends + s * 2)) continue;
        const start = cmap.readUInt16BE(starts + s * 2);
        if (codePoint < start) return 0;
        const delta = cmap.readInt16BE(deltas + s * 2);
        const rangeOffset = cmap.readUInt16BE(rangeOffsets + s * 2);
        if (rangeOffset === 0) return (codePoint + delta) & 0xffff;
        const glyph = cmap.readUInt16BE(
          rangeOffsets + s * 2 + rangeOffset + (codePoint - start) * 2,
        );
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
      }
      return 0;
    };
  }
  assert.fail('font has no Unicode format 4 cmap');
}

// Advance widths of a bundled @fontsource face, in em, without kerning.
export async function loadFontAdvances(fileName) {
  const tables = woffTables(
    await readFile(
      path.join(
        repositoryRoot,
        'node_modules',
        '@fontsource',
        'jura',
        'files',
        fileName,
      ),
    ),
  );
  const unitsPerEm = tables.get('head').readUInt16BE(18);
  const metrics = tables.get('hhea').readUInt16BE(34);
  const hmtx = tables.get('hmtx');
  const glyphFor = characterMap(tables.get('cmap'));
  return (character) => {
    const glyph = glyphFor(character.codePointAt(0));
    assert.notEqual(glyph, 0, `the font has no glyph for "${character}"`);
    const index = Math.min(glyph, metrics - 1);
    return hmtx.readUInt16BE(index * 4) / unitsPerEm;
  };
}

// Number of lines a browser's greedy wrap gives a run of text: words break
// only at spaces, and letter-spacing (in em) follows every character.
export function wrappedLineCount(
  text,
  advance,
  fontSizePx,
  letterSpacingEm,
  widthPx,
) {
  const width = (run) =>
    [...run].reduce(
      (sum, character) =>
        sum + (advance(character) + letterSpacingEm) * fontSizePx,
      0,
    );
  const space = width(' ');
  let lines = 1;
  let used = 0;
  for (const word of text.trim().split(/\s+/u)) {
    const wordWidth = width(word);
    if (used === 0) {
      used = wordWidth;
    } else if (used + space + wordWidth <= widthPx + 0.5) {
      used += space + wordWidth;
    } else {
      lines += 1;
      used = wordWidth;
    }
  }
  return lines;
}
