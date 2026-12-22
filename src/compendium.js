'use strict';

/**
 * Foundry's 2024 spell compendium builds each document id from the spell name:
 * the prefix "phbspl", then the name with everything but letters and digits
 * removed, keeping its original capitalisation, padded with zeroes or cut to
 * exactly sixteen characters.
 *
 * Derived from test/reference/lich-spellcaster.json and checked against all
 * twenty-one compendium spells in it. A test keeps it honest.
 */
const PREFIX = 'phbspl';
const ID_LENGTH = 16;
const PACK = 'dnd5e.spells24';

/**
 * Words that stay lowercase inside a spell name. The compendium follows the
 * usual title-case convention: "Ray of Sickness" becomes RayofSickn, with a
 * small "o", which is why this list has to be right.
 */
const MINOR_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into',
  'nor', 'of', 'on', 'onto', 'or', 'over', 'the', 'to', 'upon', 'with',
]);

/**
 * Puts a spell name into the spelling the compendium uses. Stat blocks write
 * spell names in lowercase ("fire bolt"), and the ids are case sensitive, so
 * skipping this step produces links that point nowhere.
 */
function titleCase(name) {
  const words = String(name).trim().split(/\s+/);
  return words.map((word, index) => {
    const lower = word.toLowerCase();
    if (index > 0 && MINOR_WORDS.has(lower)) return lower;
    // The rest of the word is forced lowercase so that a name shouted in
    // capitals, the way printed books set headings, still reaches the id.
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(' ');
}

function spellId(name) {
  const bare = titleCase(String(name).replace(/[\u2018\u2019]/g, "'"))
    .replace(/[^A-Za-z0-9]/g, '');
  return (PREFIX + bare).padEnd(ID_LENGTH, '0').slice(0, ID_LENGTH);
}

function spellUuid(name, pack) {
  return `Compendium.${pack || PACK}.Item.${spellId(name)}`;
}

/**
 * A content link Foundry renders as a clickable, draggable chip.
 * Dragging it onto the sheet pulls in the real spell, with school, components
 * and damage, instead of a hollow copy that rolls nothing.
 */
function spellLink(name, pack) {
  const label = titleCase(name);
  return `@UUID[${spellUuid(name, pack)}]{${label}}`;
}

module.exports = {
  spellId, spellUuid, spellLink, titleCase, PACK, PREFIX, ID_LENGTH,
};
