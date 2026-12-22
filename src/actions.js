'use strict';

const { DAMAGE_TYPES } = require('./constants');
const { parseArea, parseSaveOutcome } = require('./area');
const { toFeet, UNIT } = require('./units');
const V = require('./vocab');

const { alt, DAMAGE_WORDS, ABILITY_WORDS, WORDS } = V;

/*
 * Entries, attacks and damage, in German as well as English.
 *
 * German writes the damage type and the word damage as one: "Stichschaden",
 * "Wuchtschaden". It also uses one word, "Reichweite", for both the reach of
 * a melee attack and the range of a ranged one, so which of the two is meant
 * follows from the attack line above it rather than from the word itself.
 */

/** {key: [words]} -> {word: key} */
function lookup(table) {
  const map = {};
  for (const [key, words] of Object.entries(table)) {
    for (const w of words) map[w.toLowerCase()] = key;
  }
  return map;
}

const DAMAGE_BY_WORD = lookup(DAMAGE_WORDS);
const ABILITY_BY_WORD = lookup(ABILITY_WORDS);

/** Every damage word of both languages, longest first. */
const DMG = alt(Object.values(DAMAGE_WORDS).reduce((a, b) => a.concat(b), []));

/** The word "damage", where German has already glued it to the type. */
const DMG_TAIL = `(?:\\s*(?:${alt(WORDS.damage)}))?`;

/** A number as a stat block writes it: "1,5" or "1.5". */
const NUM = '\\d+(?:[.,]\\d+)?';

/** Resolves a matched damage word to the key Foundry stores. */
function damageKey(word) {
  const w = word.toLowerCase();
  return DAMAGE_BY_WORD[w]
    ?? DAMAGE_BY_WORD[w.replace(/schaden$/, '')]
    ?? (DAMAGE_TYPES.includes(w) ? w : null);
}
/** Pulls every "N (XdY + Z) <type> damage" chunk out of an attack line. */
function parseDamage(text) {
  const parts = [];
  // "5 (1d6 + 2) slashing damage" and "4 (1d4 + 2) Stichschaden"
  const re = new RegExp(
    String.raw`(?:(\d+)\s*)?\(\s*([\dd\s+\-*]+?)\s*\)\s*`
    + String.raw`(?:\(\s*[^)]*\)\s*)?(${DMG})${DMG_TAIL}`,
    'gi'
  );
  let m;
  while ((m = re.exec(text)) !== null) {
    parts.push({
      formula: m[2].replace(/\s+/g, ''),
      average: m[1] ? Number(m[1]) : null,
      type: damageKey(m[3]),
    });
  }
  /*
   * Dice without the average in front, e.g. "Hit: 3d8 + 5 slashing and 2d8
   * necrotic damage." Printed books always give the average, homebrew often
   * does not, and without this the weapon ends up dealing nothing at all.
   * Only the sentence after "Hit:" is read, so dice in the prose that follows
   * are not mistaken for the weapon's damage.
   */
  if (!parts.length) {
    const hit = new RegExp(`(?:${alt(WORDS.hit)})\\s*:\\s*([^.]*)`, 'i').exec(text);
    if (hit) {
      const bare = new RegExp(
        String.raw`(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+(${DMG})`, 'gi'
      );
      let b;
      while ((b = bare.exec(hit[1])) !== null) {
        parts.push({
          formula: b[1].replace(/\s+/g, ''),
          average: null,
          type: damageKey(b[2]),
        });
      }
    }
  }

  // Flat damage with no dice, e.g. "Hit: 4 piercing damage."
  if (!parts.length) {
    const flat = new RegExp(
      String.raw`(?:${alt(WORDS.hit)})\s*:\s*(\d+)\s*(${DMG})${DMG_TAIL}`, 'i'
    ).exec(text);
    if (flat) {
      parts.push({ formula: flat[1], average: Number(flat[1]), type: damageKey(flat[2]) });
    }
  }
  return parts;
}

/** "(2d6) slashing damage ... or 8 (1d10) ... if used with two hands" */
function parseVersatile(text) {
  const m = new RegExp(
    String.raw`(?:or|oder)\s+(?:\d+\s*)?\(\s*([\dd\s+\-]+?)\s*\)\s*`
    + String.raw`(?:${DMG})?${DMG_TAIL}[^.]*(?:${alt(WORDS.twoHands)})`,
    'i'
  ).exec(text);
  return m ? m[1].replace(/\s+/g, '') : null;
}

/*
 * Reach and range.
 *
 * English says which of the two it means; German uses one word, "Reichweite",
 * for both, so there the attack decides. A distance followed by a slash is
 * always a throwing or shooting range - that is what stops the longbow's
 * "Reichweite 45/180 m" from also being read as a 45 m reach.
 */
const ANY_REACH = alt(WORDS.reach);
const ANY_RANGE = alt(WORDS.range);
const ANY_DISTANCE = alt(WORDS.reach.concat(WORDS.range));

function parseRange(text, kind, metric) {
  const range = { value: null, long: null, reach: null, units: 'ft' };

  // "range 30/120 ft." / "Reichweite 6/18 m"
  const long = new RegExp(
    `(?:${ANY_DISTANCE})\\s+(${NUM})\\s*\\/\\s*(${NUM})\\s*(${UNIT})?`, 'i'
  ).exec(text);
  if (long) {
    range.value = toFeet(long[1], long[3], metric);
    range.long = toFeet(long[2], long[3], metric);
  }

  /*
   * Every single distance, with the word that introduced it. There can be
   * two: the 2024 books write "reach 5 ft. or range 120 ft." on one weapon
   * that does both, and reading only the first threw the 120 away.
   */
  const einzeln = new RegExp(
    `(${ANY_DISTANCE})\\s+(${NUM})(?!\\s*\\/)\\s*(${UNIT})?`, 'gi'
  );
  for (const one of text.matchAll(einzeln)) {
    const word = one[1].toLowerCase();
    const distance = toFeet(one[2], one[3], metric);
    const saysReach = new RegExp(`^(?:${ANY_REACH})$`, 'i').test(word);
    const saysRange = new RegExp(`^(?:${ANY_RANGE})$`, 'i').test(word);

    if (saysReach && !saysRange) { if (range.reach === null) range.reach = distance; }
    else if (saysRange && !saysReach) { if (range.value === null) range.value = distance; }
    else if (kind === 'ranged') { if (range.value === null) range.value = distance; }
    else if (range.reach === null) range.reach = distance;
  }

  /*
   * Homebrew often drops the keyword: "+17 to hit, 5 ft., one target" or
   * "+17 to hit, 60/120 ft.". What follows the attack bonus is read as the
   * reach of a melee attack and the range of a ranged one.
   */
  if (range.reach === null && range.value === null) {
    const bare = new RegExp(
      `(?:${alt(WORDS.toHit)}),\\s*(${NUM})(?:\\s*\\/\\s*(${NUM}))?\\s*(${UNIT})?`, 'i'
    ).exec(text);
    if (bare) {
      const near = toFeet(bare[1], bare[3], metric);
      if (bare[2]) { range.value = near; range.long = toFeet(bare[2], bare[3], metric); }
      else if (kind === 'ranged') range.value = near;
      else range.reach = near;
    }
  }
  return range;
}

function parseTarget(text) {
  const words = {
    one: 1, 'a single': 1, two: 2, three: 3, four: 4, five: 5,
    ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5,
  };
  const m = new RegExp(
    `,\\s*(${alt(Object.keys(words).concat(['each', 'jede', 'jeder']))})\\s+`
    + '([a-zA-ZäöüÄÖÜß\\s]+?)(?:\\.|$)', 'i'
  ).exec(text);
  if (!m) return null;
  return { count: words[m[1].toLowerCase()] ?? null, what: m[2].trim() };
}

/*
 * The attack line.
 *
 * 2014:  "Melee Weapon Attack: +4 to hit"
 * 2024:  "Melee Attack Roll: +4"
 * German: "Nahkampf-Waffenangriff: +4 zum Treffen"
 *         "Nahkampfangriff: +9 zum Treffen"
 *         "Nah- oder Fernkampf-Waffenangriff: +4 zum Treffen"
 */
const MELEE = alt(['melee', 'nahkampf']);
const RANGED = alt(['ranged', 'fernkampf']);
const EITHER = 'nah-?\\s*(?:oder|und)\\s*fernkampf|melee\\s+or\\s+ranged';
const WEAPON = alt(['weapon', 'waffen']);
const SPELL = alt(['spell', 'zauber']);

/**
 * Detects an attack in an entry's text and returns its mechanics,
 * or null if the entry is not an attack.
 */
function parseAttack(text, metric) {
  const kindPattern = `(${EITHER}|${MELEE}|${RANGED})`;

  // English, both editions.
  let m = new RegExp(
    `${kindPattern}\\s+(${WEAPON}|${SPELL})?\\s*attack(?:\\s+roll)?:\\s*([+-]\\s*\\d+)`, 'i'
  ).exec(text);

  // German glues the words together: "Nahkampf-Waffenangriff".
  if (!m) {
    m = new RegExp(
      `${kindPattern}[-\\s]*(${WEAPON}|${SPELL})?[-\\s]*angriff(?:swurf)?:\\s*([+-]\\s*\\d+)`, 'i'
    ).exec(text);
  }
  if (!m) return null;

  const kindWord = m[1].toLowerCase();
  const either = new RegExp(`^(?:${EITHER})$`, 'i').test(kindWord);
  const isRanged = !either && new RegExp(`^(?:${RANGED})$`, 'i').test(kindWord);
  const isSpell = !!m[2] && new RegExp(`^(?:${SPELL})$`, 'i').test(m[2]);

  /*
   * The versatile alternative is not extra damage: it replaces the base
   * roll when the weapon is held in two hands. Read as a second damage
   * part it was added on top, so every versatile weapon - spear, longsword,
   * warhammer - dealt its two-handed damage twice. None of the stat blocks
   * we had carried one, which is why it went unseen for so long.
   */
  const damage = parseDamage(text);
  const versatile = parseVersatile(text);
  if (versatile && damage.length > 1) {
    const extra = damage.findIndex((d) => d.formula === versatile);
    // Never the first part: that one is the weapon's own damage.
    if (extra > 0) damage.splice(extra, 1);
  }

  return {
    // Foundry dnd5e action type codes
    actionType: (isRanged ? 'r' : 'm') + (isSpell ? 'sak' : 'wak'),
    attackKind: isRanged ? 'ranged' : 'melee',
    classification: isSpell ? 'spell' : 'weapon',
    orRanged: either,
    toHit: Number(m[3].replace(/\s+/g, '')),
    range: parseRange(text, isRanged ? 'ranged' : 'melee', metric),
    target: parseTarget(text),
    damage,
    versatile,
  };
}

/*
 * "DC 13 Dexterity saving throw"
 * "SG 14 Rettungswurf auf Konstitution"
 * "Rettungswurf auf Konstitution mit SG 14"
 */
const ANY_ABILITY_WORD = alt(
  Object.values(ABILITY_WORDS).reduce((a, b) => a.concat(b), [])
    .filter((w) => w.length > 3)
);
const ANY_DC = alt(WORDS.dc);
const ANY_SAVE = alt(WORDS.save);

function parseSave(text) {
  // Difficulty first, then the ability.
  let m = new RegExp(
    `(?:${ANY_DC})\\s*(\\d+)[^.]{0,40}?(?:${ANY_SAVE})?[^.]{0,20}?\\b(${ANY_ABILITY_WORD})\\b`, 'i'
  ).exec(text);
  if (m) return { dc: Number(m[1]), ability: ABILITY_BY_WORD[m[2].toLowerCase()] };

  // Ability first: "Rettungswurf auf Konstitution mit SG 14".
  m = new RegExp(
    `(?:${ANY_SAVE})\\s*(?:auf|on)?\\s*(${ANY_ABILITY_WORD})\\b[^.]{0,20}?(?:${ANY_DC})\\s*(\\d+)`, 'i'
  ).exec(text);
  if (m) return { dc: Number(m[2]), ability: ABILITY_BY_WORD[m[1].toLowerCase()] };

  return null;
}

/** "Recharge 5-6" / "Aufladung 5-6" / "3/Day" / "3/Tag" / "1/Day each" */
function parseUses(name) {
  const rech = new RegExp(`\\((?:${alt(WORDS.recharge)})\\s+(\\d)(?:\\s*[-–]\\s*(\\d))?`, 'i')
    .exec(name);
  if (rech) {
    return { type: 'recharge', min: Number(rech[1]), max: rech[2] ? Number(rech[2]) : 6 };
  }

  const periods = {
    day: 'day', tag: 'day', rest: 'rest', rast: 'rest',
    hour: 'hour', stunde: 'hour', minute: 'minute', turn: 'turn', zug: 'turn',
  };
  const per = new RegExp(`\\((\\d+)\\s*\\/\\s*(${alt(Object.keys(periods))})`, 'i').exec(name);
  if (per) {
    return { type: 'per', count: Number(per[1]), period: periods[per[2].toLowerCase()] };
  }

  if (/\(recharges?\s+after\s+a\s+(short|long)|\(l[äa]dt\s+nach\s+einer\s+(kurzen|langen)/i
    .test(name)) {
    return { type: 'rest', period: 'sr' };
  }
  return null;
}

/** "Tail Attack (Costs 2 Actions)" / "Psychische Auszehrung (Kostet 2 Aktionen)" */
function parseCost(name) {
  // "Costs" is optional: homebrew writes plain "(2 Actions)" just as often.
  const m = new RegExp(
    `\\((?:(?:${alt(WORDS.costs)})\\s+)?(\\d+)\\s+(?:${alt(WORDS.action)})\\)`, 'i'
  ).exec(name);
  return m ? Number(m[1]) : 1;
}

/**
 * Splits a block of body text into named entries.
 * An entry starts with "Name." or "Name (Recharge 5-6)." at the start of a line.
 */
function parseEntries(lines, metric) {
  const entries = [];
  let current = null;
  let previous = null;

  // Umlauts belong in a name: "Wüten." was read as an entry without a
  // heading and quietly dropped, taking the whole trait with it.
  const START = /^([A-ZÄÖÜ][A-Za-zÄÖÜäöüß0-9'’\-\u2013 ]{0,58}?(?:\s*\([^)]*\))?)\s*\.\s+(.*)$/;

  /*
   * A heading on a line of its own.
   *
   * The books print "Biss. Nahkampf-Waffenangriff: ...", but web sources
   * put the name on its own line and the text beneath it. Telling the two
   * apart from a sentence of prose needs care, so a line only counts as a
   * heading when all of this holds: it is short, it carries no sentence
   * punctuation, it starts with a capital, something follows it, and the
   * line before it finished a sentence or was the section heading.
   */
  const looksLikeHeading = (line, previous) => {
    if (!line || /[.,:;!?]$/.test(line)) return false;
    if (!/^[A-ZÄÖÜ]/.test(line)) return false;
    // "(3/Tag)" and "(Kostet 2 Aktionen)" may trail a heading; nothing else.
    const bare = line.replace(/\s*\([^)]*\)\s*$/, '').trim();
    if (!bare || bare.split(/\s+/).length > 6) return false;
    if (/[:;]/.test(bare)) return false;
    if (/\d/.test(bare)) return false;
    return previous === null || /[.!?]$/.test(previous);
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const m = line.match(START);
    /*
     * The name must also begin a sentence, not continue one. A wrapped
     * entry can leave an ordinary word at the start of a line with a full
     * stop right after it, and that looks exactly like an entry heading:
     * "...Reichweite 1,5 m, ein" / "Ziel. Treffer: 5 (1W6 + 2)..." gave the
     * creature a weapon called "Ziel". So a new entry may only start where
     * the line before it finished a sentence, or where none came before.
     *
     * German feels this more than English, because its nouns are capitalised
     * - but "Target." at the head of a line would do the same.
     *
     * The rule binds only while an entry is open. A line that fits nowhere
     * leaves none open, and the entry after it must still be read: an orc
     * whose stat block holds one unreadable line keeps its Aggressive.
     */
    const satzAnfang = !current
      || /[.!?:]$/.test(previous || '')
      || /^(?:[A-ZÄÖÜ][a-zäöüß]*\s*)+$/.test(previous || '');
    if (m && m[1].split(/\s+/).length <= 7 && satzAnfang) {
      if (current) entries.push(current);
      const fullName = m[1].trim();
      current = {
        name: fullName.replace(/\s*\([^)]*\)\s*$/, '').trim() || fullName,
        rawName: fullName,
        text: m[2].trim(),
        // The original lines are kept as well: spell lists are read line by
        // line, and joining them into one paragraph destroys their structure.
        lines: [m[2].trim()],
        uses: parseUses(fullName),
        cost: parseCost(fullName),
      };
      previous = line;
      continue;
    }

    const next = (lines[lines.indexOf(raw) + 1] ?? '').trim();
    if (next && looksLikeHeading(line, previous)) {
      if (current) entries.push(current);
      const fullName = line;
      current = {
        name: fullName.replace(/\s*\([^)]*\)\s*$/, '').trim() || fullName,
        rawName: fullName,
        text: '',
        lines: [],
        uses: parseUses(fullName),
        cost: parseCost(fullName),
      };
      previous = line;
      continue;
    }

    if (current) {
      current.text += (current.text ? ' ' : '') + line;
      current.lines.push(line);
    } else {
      entries.push({
        name: '', rawName: '', text: line, lines: [line], uses: null, cost: 1,
      });
    }
    previous = line;
  }
  if (current) entries.push(current);

  for (const e of entries) {
    /*
     * With the heading on its own line the cost lands at the start of the
     * text instead of beside the name: "Psychische Auszehrung" and then
     * "(Kostet 2 Aktionen). Eine Kreatur ...". Only the opening bracket is
     * looked at, so a cost mentioned later in the prose is not mistaken
     * for this entry's own.
     */
    if (e.cost === 1) {
      const lead = /^\s*(\([^)]*\))/.exec(e.text);
      if (lead) e.cost = parseCost(lead[1]);
    }
    if (!e.uses) {
      const lead = /^\s*(\([^)]*\))/.exec(e.text);
      if (lead) e.uses = parseUses(lead[1]);
    }
    e.text = e.text.replace(/\s+/g, ' ').trim();
    e.attack = parseAttack(e.text, metric);
    e.save = parseSave(e.text);
    e.area = parseArea(e.text);
    // Damage that is not tied to an attack roll (breath weapons, auras, spells)
    e.damage = e.attack ? [] : parseDamage(e.text);
    e.onSave = e.save ? parseSaveOutcome(e.text) : null;
  }
  return entries;
}

module.exports = { parseEntries, parseAttack, parseDamage, parseSave, parseUses, damageKey };
