'use strict';

const ABILITY_NAMES = {
  strength: 'str', dexterity: 'dex', constitution: 'con',
  intelligence: 'int', wisdom: 'wis', charisma: 'cha',
};

const CLASSES = [
  'wizard', 'cleric', 'druid', 'bard', 'sorcerer',
  'warlock', 'paladin', 'ranger', 'artificer',
];

/** "9th-level spellcaster", "spell save DC 14", "+6 to hit with spell attacks" */
function parseHeadline(text, out) {
  const level = /(\d+)(?:st|nd|rd|th)[-\s]level\s+spellcaster/i.exec(text);
  if (level) out.casterLevel = Number(level[1]);

  const ability =
    /spellcasting\s+ability\s+is\s+(\w+)/i.exec(text) ||
    /using\s+(\w+)\s+as\s+(?:the\s+)?spellcasting\s+ability/i.exec(text);
  if (ability) {
    const key = ABILITY_NAMES[ability[1].toLowerCase()];
    if (key) out.ability = key;
  }

  const dc = /spell\s+save\s+DC\s+(\d+)/i.exec(text);
  if (dc) out.dc = Number(dc[1]);

  const atk = /([+-]\s*\d+)\s+to\s+hit\s+with\s+spell\s+attacks/i.exec(text);
  if (atk) out.attack = Number(atk[1].replace(/\s+/g, ''));

  for (const cls of CLASSES) {
    if (new RegExp(`\\b${cls}\\b`, 'i').test(text)) { out.class = cls; break; }
  }
}

/**
 * Recognises the header of a spell group and says what it means.
 * Covers the 2014 wording and the 2024 wording.
 */
function parseGroupHeader(line) {
  var m;

  // "Cantrips (at will):" / "Cantrip (at will):"
  if ((m = /^cantrips?\s*(?:\([^)]*\))?\s*:/i.exec(line))) {
    return { mode: 'prepared', level: 0, rest: line.slice(m[0].length) };
  }

  // "1st level (4 slots):" / "3rd-level (3 slots):"
  if ((m = /^(\d+)(?:st|nd|rd|th)[-\s]*level\s*\((\d+)\s*slots?\)\s*:/i.exec(line))) {
    return {
      mode: 'prepared',
      level: Number(m[1]),
      slots: Number(m[2]),
      rest: line.slice(m[0].length),
    };
  }

  // "1st level (at will):" — innate casting written by level
  if ((m = /^(\d+)(?:st|nd|rd|th)[-\s]*level\s*\(at\s+will\)\s*:/i.exec(line))) {
    return { mode: 'atwill', level: Number(m[1]), rest: line.slice(m[0].length) };
  }

  // "At will:" / "At Will:"
  if ((m = /^at[-\s]?will\s*:/i.exec(line))) {
    return { mode: 'atwill', level: null, rest: line.slice(m[0].length) };
  }

  // "3/day each:" / "1/Day Each:" / "2/day:"
  if ((m = /^(\d+)\s*\/\s*day(\s+each)?\s*:/i.exec(line))) {
    return {
      mode: 'innate',
      level: null,
      perDay: Number(m[1]),
      each: !!m[2],
      rest: line.slice(m[0].length),
    };
  }

  return null;
}

/**
 * "fire bolt, light, mage hand (self only), prestidigitation"
 * Notes in brackets are kept beside the name, not glued onto it.
 */
function parseSpellNames(text) {
  const spells = [];
  for (let part of text.split(',')) {
    part = part.trim().replace(/\.$/, '');
    if (!part) continue;

    const note = /\(([^)]*)\)\s*$/.exec(part);
    const name = part.replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!name) continue;

    spells.push({ name, note: note ? note[1].trim() : '' });
  }
  return spells;
}

/**
 * Reads a Spellcasting or Innate Spellcasting entry.
 * Returns null when the entry holds no spell list at all.
 */
function parseSpellcasting(entry) {
  const lines = entry.lines || [entry.text];
  const out = {
    name: entry.name,
    innate: /innate/i.test(entry.rawName || entry.name),
    ability: null,
    dc: null,
    attack: null,
    casterLevel: null,
    class: null,
    groups: [],
    text: entry.text,
  };

  let current = null;

  for (const line of lines) {
    const header = parseGroupHeader(line.trim());
    if (header) {
      current = {
        mode: header.mode,
        level: header.level,
        slots: header.slots === undefined ? null : header.slots,
        perDay: header.perDay === undefined ? null : header.perDay,
        each: !!header.each,
        spells: parseSpellNames(header.rest),
      };
      out.groups.push(current);
      continue;
    }

    // A line before the first group belongs to the introductory sentence.
    if (!current) parseHeadline(line, out);
    // A wrapped spell list continues the group it belongs to.
    else if (!/^[A-Z][a-z]+\s/.test(line)) {
      current.spells.push(...parseSpellNames(line));
    }
  }

  if (!out.groups.length) return null;

  // Innate casters are usually written without the word "prepared".
  if (out.innate) {
    for (const g of out.groups) {
      if (g.mode === 'prepared') g.mode = 'innate';
    }
  }
  return out;
}

/** Finds every spellcasting entry a stat block carries. */
function findSpellcasting(sb) {
  const pools = []
    .concat(sb.traits || [], sb.actions || [], sb.bonusActions || []);

  const found = [];
  for (const entry of pools) {
    if (!/spellcasting/i.test(entry.rawName || entry.name || '')) continue;
    const parsed = parseSpellcasting(entry);
    if (parsed) found.push(parsed);
  }
  return found;
}

module.exports = {
  findSpellcasting, parseSpellcasting, parseGroupHeader, parseSpellNames,
};
