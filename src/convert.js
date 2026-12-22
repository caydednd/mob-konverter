'use strict';

const { parseStatblock } = require('./parser');
const { buildActor } = require('./actor');
const { buildItems } = require('./items');
const { checkStatblock, checkSpell } = require('./checks');
const { splitStatblocks } = require('./split');
const { parseSpell } = require('./spelltext');
const { buildSpell } = require('./spellitem');
const { splitSpells, looksLikeSpell } = require('./spellsplit');

/** One creature, from text to a Foundry actor. */
function convert(text) {
  const sb = parseStatblock(text);
  const items = buildItems(sb);
  return {
    kind: 'statblock',
    actor: buildActor(sb, items),
    statblock: sb,
    findings: checkStatblock(sb),
  };
}

/** One spell, from text to a Foundry item. */
function convertSpell(text) {
  const spell = parseSpell(text);
  return {
    kind: 'spell',
    item: buildSpell(spell),
    spell,
    findings: checkSpell(spell),
  };
}

/**
 * Everything in a text, whether it holds creatures or spells.
 *
 * Which of the two it is is decided once for the whole text, not per block: a
 * text is a page from a book or a file of homebrew, and those do not mix the
 * two. Deciding per block would let one stat block whose trait quotes a spell
 * come out as a spell.
 */
function convertAll(text) {
  if (looksLikeSpell(text)) return splitSpells(text).map(convertSpell);
  return splitStatblocks(text).map(convert);
}

module.exports = { convert, convertSpell, convertAll, parseStatblock, parseSpell };
