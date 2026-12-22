'use strict';

// Foundry dnd5e size keys
const SIZES = {
  tiny: 'tiny', small: 'sm', medium: 'med',
  large: 'lg', huge: 'huge', gargantuan: 'grg',
};

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

// Foundry dnd5e skill keys
const SKILLS = {
  'acrobatics': 'acr', 'animal handling': 'ani', 'arcana': 'arc',
  'athletics': 'ath', 'deception': 'dec', 'history': 'his',
  'insight': 'ins', 'intimidation': 'itm', 'investigation': 'inv',
  'medicine': 'med', 'nature': 'nat', 'perception': 'prc',
  'performance': 'prf', 'persuasion': 'per', 'religion': 'rel',
  'sleight of hand': 'slt', 'stealth': 'ste', 'survival': 'sur',
};

const MOVEMENT = ['walk', 'fly', 'swim', 'climb', 'burrow'];

const SENSES = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];

/*
 * Section headers as they appear in stat blocks, mapped to our field names.
 *
 * Built from the word lists so German and English headings are the same
 * code path. Order matters: the longer, more specific headings are tested
 * first, or "Aktionen" would swallow "Legendäre Aktionen".
 */
const { SECTION_WORDS, alt } = require('./vocab');

const SECTIONS = [
  'legendaryActions', 'mythicActions', 'lairActions', 'villainActions',
  'bonusActions', 'reactions', 'actions', 'traits',
].map((key) => [
  new RegExp(`^(?:${alt(SECTION_WORDS[key])})$`, 'i'),
  key,
]);

// CR -> proficiency bonus (2014 and 2024 agree on this table)
function pbForCr(cr) {
  if (cr === null || cr === undefined) return 2;
  if (cr <= 4) return 2;
  return 2 + Math.floor((cr - 1) / 4);
}

const DAMAGE_TYPES = [
  'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic',
  'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder',
];

module.exports = {
  SIZES, ABILITIES, SKILLS, MOVEMENT, SENSES, SECTIONS, DAMAGE_TYPES, pbForCr,
};
