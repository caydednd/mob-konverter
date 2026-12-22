'use strict';

const { parseTypeLine } = require('./header');
const { normalise } = require('./parser');

/*
 * Cutting a page full of stat blocks into single creatures.
 *
 * The obvious separator, a blank line, is useless here: stat blocks are full
 * of them. What reliably marks a new creature is the line right under its
 * name - "Large celestial, lawful good" - because that line appears exactly
 * once per block and nowhere else. The same function the parser uses to read
 * it decides here where one creature ends and the next begins, so the two can
 * never drift apart.
 *
 * An explicit separator wins when there is one. Someone who writes "---"
 * between two creatures has said where the cut goes, and guessing against
 * that would be rude.
 */

/** A line of three or more dashes, on its own: an explicit cut. */
const SEPARATOR = /^\s*-{3,}\s*$/;

/** True when this line is the "Large celestial, lawful good" of a stat block. */
function isTypeLine(line) {
  return parseTypeLine(line.trim(), {});
}

/**
 * Finds the line each creature starts on.
 *
 * A creature starts at its name, which is the non-empty line directly above
 * the type line. A block whose type line is the very first line has no name
 * above it and starts there.
 */
function startsOf(lines) {
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isTypeLine(lines[i])) continue;
    let name = i - 1;
    while (name >= 0 && !lines[name].trim()) name--;
    const start = name >= 0 ? name : i;
    // Two type lines in a row would otherwise cut the same creature twice.
    if (starts.length && starts[starts.length - 1] >= start) continue;
    starts.push(start);
  }
  return starts;
}

/**
 * Splits text into one piece per creature, in the order they were written.
 *
 * A single stat block comes back as a list of one, so callers need no special
 * case. Text that holds no recognisable block at all comes back whole: better
 * to hand the parser something it may still manage than to drop it.
 */
function splitStatblocks(text) {
  const lines = normalise(text).split('\n');

  if (lines.some((l) => SEPARATOR.test(l))) {
    return lines
      .reduce((acc, line) => {
        if (SEPARATOR.test(line)) acc.push([]);
        else acc[acc.length - 1].push(line);
        return acc;
      }, [[]])
      .map((block) => block.join('\n').trim())
      .filter(Boolean);
  }

  const starts = startsOf(lines);
  if (starts.length < 2) return [normalise(text).trim()].filter(Boolean);

  return starts
    .map((start, i) => lines.slice(start, starts[i + 1] ?? lines.length).join('\n').trim())
    .filter(Boolean);
}

module.exports = { splitStatblocks };
