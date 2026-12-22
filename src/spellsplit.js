'use strict';

const { normalise } = require('./parser');
const { alt, SCHOOL_WORDS, SPELL_LABELS, SPELL_WORDS } = require('./vocab');

/*
 * Telling spells from stat blocks, and one spell from the next.
 *
 * The same trick the stat block splitter uses: find the one line that appears
 * exactly once per block. For a stat block that is the type line ("Large
 * celestial, lawful good"); for a spell it is the line naming its level and
 * school ("3rd-level evocation"). The heading sits on the line above.
 */

const SEPARATOR = /^\s*-{3,}\s*$/;

const ANY_SCHOOL = alt(Object.values(SCHOOL_WORDS).reduce((a, b) => a.concat(b), []));
const ANY_CANTRIP = alt(SPELL_WORDS.cantrip);

/**
 * True for a line that names a spell's level and school, and nothing else.
 *
 * Short on purpose: prose mentioning evocation in passing runs long, while
 * this line is four or five words. Without the length limit, "a wizard versed
 * in evocation hurls..." would start a new spell in the middle of a paragraph.
 */
function isSchoolLine(line) {
  const text = line.trim().replace(/\s*\(ritual\)\s*$/i, '');
  if (!text || text.split(/\s+/).length > 6) return false;
  if (!new RegExp(`\\b(?:${ANY_SCHOOL})\\b`, 'i').test(text)) return false;
  return new RegExp(`\\d|\\b(?:${ANY_CANTRIP})\\b`, 'i').test(text);
}

/** The labelled lines only a spell has: "Casting Time", "Components". */
const SPELL_MARKERS = new RegExp(
  '(?:^|\\n)\\s*(?:' + alt(SPELL_LABELS.castingTime.concat(SPELL_LABELS.components))
  + ')\\s*:', 'i'
);

/**
 * True when this text is spells rather than stat blocks.
 *
 * A stat block never carries a casting time line, and a spell never carries an
 * armour class, so either marker on its own decides it. Both together mean a
 * creature whose description quotes a spell: that is a stat block.
 */
function looksLikeSpell(text) {
  const spell = SPELL_MARKERS.test(text) || isSchoolLine(text.split('\n')[1] || '');
  if (!spell) return false;
  const creature = /(?:^|\n)\s*(?:armor\s*class|armour\s*class|rüstungsklasse|ruestungsklasse|ac)\s*:?\s*\d/i;
  return !creature.test(text);
}

function startsOf(lines) {
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isSchoolLine(lines[i])) continue;
    let name = i - 1;
    while (name >= 0 && !lines[name].trim()) name--;
    const start = name >= 0 ? name : i;
    if (starts.length && starts[starts.length - 1] >= start) continue;
    starts.push(start);
  }
  return starts;
}

/** Cuts a text into one piece per spell. A single spell comes back alone. */
function splitSpells(text) {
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
  if (starts.length < 2) return [text.trim()].filter(Boolean);

  return starts
    .map((start, i) => lines.slice(start, starts[i + 1] ?? lines.length).join('\n').trim())
    .filter(Boolean);
}

module.exports = { splitSpells, looksLikeSpell, isSchoolLine };
