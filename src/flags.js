'use strict';

/**
 * Sheet switches that live under flags.dnd5e. The names were taken from a real
 * export in which every option was turned on by hand:
 * test/reference/orc-all-options.json. Do not rename them from memory.
 *
 * Each entry matches the name of a stat block trait. The trait still becomes an
 * item, so the wording stays readable on the sheet; the flag only makes the
 * rule take effect.
 */
const TRAIT_FLAGS = [
  [/^diamond\s+soul/i,              'diamondSoul'],
  [/^enhanced\s+dual\s+wielding/i,  'enhancedDualWielding'],
  [/^alert\b/i,                     'initiativeAlert'],
  [/^jack\s+of\s+all\s+trades/i,    'jackOfAllTrades'],
  [/^observant/i,                   'observantFeat'],
  [/^tavern\s+brawler/i,            'tavernBrawlerFeat'],
  [/^reliable\s+talent/i,           'reliableTalent'],
  [/^remarkable\s+athlete/i,        'remarkableAthlete'],
  [/^tool\s+expertise/i,            'toolExpertise'],
  [/^elven\s+accuracy/i,            'elvenAccuracy'],
  [/^(?:halfling\s+)?lucky/i,       'halflingLucky'],
  [/^(?:halfling\s+)?nimbleness/i,  'halflingNimbleness'],
  [/^powerful\s+build/i,            'powerfulBuild'],
];

/**
 * "scores a critical hit on a roll of 19 or 20" -> 19
 * Also reads the "18-20" form that magic weapons and homebrew use.
 */
function criticalThreshold(text) {
  if (!/critical\s+hit/i.test(text)) return null;

  const range = /roll\s+of\s+(?:a\s+)?(\d{2})\s*(?:or|-|–|to)\s*(?:a\s+)?(\d{2})/i.exec(text);
  if (range) {
    const low = Math.min(Number(range[1]), Number(range[2]));
    return low >= 2 && low <= 20 ? low : null;
  }

  const single = /roll\s+of\s+(?:a\s+)?(\d{2})\s+or\s+higher/i.exec(text);
  if (single) {
    const n = Number(single[1]);
    return n >= 2 && n <= 20 ? n : null;
  }
  return null;
}

/** Collects every flag a stat block implies. Returns {} when there is none. */
function buildFlags(sb) {
  const dnd5e = {};

  const entries = []
    .concat(sb.traits || [], sb.actions || [], sb.bonusActions || [],
      sb.reactions || [], sb.legendaryActions || []);

  for (const entry of entries) {
    const name = entry.rawName || entry.name || '';

    for (const [pattern, flag] of TRAIT_FLAGS) {
      if (pattern.test(name)) dnd5e[flag] = true;
    }

    const crit = criticalThreshold(entry.text || '');
    if (crit !== null) {
      // A lower threshold wins: the most generous rule on the sheet applies.
      const isSpell = /spell/i.test(entry.text);
      const key = isSpell ? 'spellCriticalThreshold' : 'weaponCriticalThreshold';
      if (dnd5e[key] === undefined || crit < dnd5e[key]) dnd5e[key] = crit;
    }
  }

  return Object.keys(dnd5e).length ? { dnd5e } : {};
}

module.exports = { buildFlags, criticalThreshold, TRAIT_FLAGS };
