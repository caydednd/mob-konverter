'use strict';

const { damageKey } = require('./actions');
const { parseArea } = require('./area');
const { normalise } = require('./parser');
const { looksGerman } = require('./header');
const { toFeet, number, UNIT } = require('./units');
const V = require('./vocab');

const { alt, SCHOOL_WORDS, COMPONENT_WORDS, SPELL_LABELS, ACTIVATION_WORDS,
  DURATION_WORDS, RANGE_WORDS, SHAPE_WORDS, SPELL_WORDS, WORDS } = V;

/*
 * A spell's own block, in German or English.
 *
 * Nothing like a stat block: a heading, a line naming level and school, four
 * labelled lines, then prose. The mechanics - damage, saving throw, area -
 * are buried in that prose, and the same readers the stat block parser uses
 * find them there, because stat blocks and spell descriptions word them the
 * same way.
 *
 * The field names and values are the ones dnd5e stores, read off its own
 * compendium rather than assumed.
 */

function lookup(table) {
  const map = {};
  for (const [key, words] of Object.entries(table)) {
    for (const w of words) map[w.toLowerCase()] = key;
  }
  return map;
}
const anyOf = (table) => alt(Object.values(table).reduce((a, b) => a.concat(b), []));

const SCHOOL_BY_WORD = lookup(SCHOOL_WORDS);
const ACTIVATION_BY_WORD = lookup(ACTIVATION_WORDS);
const DURATION_BY_WORD = lookup(DURATION_WORDS);
const RANGE_BY_WORD = lookup(RANGE_WORDS);
const SHAPE_BY_WORD = lookup(SHAPE_WORDS);
const COMPONENT_BY_LETTER = lookup(COMPONENT_WORDS);

const ANY_SCHOOL = anyOf(SCHOOL_WORDS);
const ANY_SHAPE = anyOf(SHAPE_WORDS);
const ANY_ABILITY = alt(Object.values(V.ABILITY_WORDS)
  .reduce((a, b) => a.concat(b), []).filter((w) => w.length > 3));
const ABILITY_BY_WORD = lookup(V.ABILITY_WORDS);
const ANY_DAMAGE = alt(Object.values(V.DAMAGE_WORDS)
  .reduce((a, b) => a.concat(b), []));
const ANY_SAVE_WORD = alt(V.LABELS.saves.concat(['saving throw', 'rettungswurf']));

/*
 * A spell names its damage without the average in front and without a
 * "Hit:" before it - "takes 8d6 fire damage" - so the stat block reader,
 * which needs one or the other, finds nothing. And a spell prints no save DC
 * at all: the DC is the caster's, which is why dnd5e stores
 * calculation: "spellcasting" rather than a number.
 */

/** "8d6 fire damage" / "3d8 Feuerschaden" / "1d4 + 1 force damage" */
function parseSpellDamage(text) {
  const parts = [];
  const seen = new Set();
  const re = new RegExp(
    String.raw`(\d+d\d+(?:\s*[+-]\s*\d+)?)\s*`
    + `(?:\\([^)]*\\)\\s*)?(${ANY_DAMAGE})`,
    'gi'
  );
  let m;
  while ((m = re.exec(text)) !== null) {
    const formula = m[1].replace(/\s+/g, '');
    const type = damageKey(m[2]);
    const key = formula + type;
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push({ formula, average: null, type });
  }
  return parts;
}

/** "must make a Dexterity saving throw" / "Rettungswurf auf Geschicklichkeit" */
function parseSpellSave(text) {
  const after = new RegExp(
    `\\b(${ANY_ABILITY})\\b[^.]{0,30}?(?:${ANY_SAVE_WORD})`, 'i'
  ).exec(text);
  if (after) return { ability: ABILITY_BY_WORD[after[1].toLowerCase()] };

  const before = new RegExp(
    `(?:${ANY_SAVE_WORD})[^.]{0,30}?\\b(${ANY_ABILITY})\\b`, 'i'
  ).exec(text);
  if (before) return { ability: ABILITY_BY_WORD[before[1].toLowerCase()] };

  return null;
}

/**
 * Healing, in either order: "regains 2d8 + 2 hit points" puts the dice
 * first, "regains a number of hit points equal to 1d8" puts them last. The
 * sentence is found by its two halves - a word for healing and a word for
 * hit points - and the dice are then taken from it wherever they stand.
 */
const HEAL_WORD = /\b(?:regains?|heals?|healing|heilt|geheilt|erh\u00e4lt|erhaelt|stellt)\b/i;
const HP_WORD = /\b(?:hit\s*points|trefferpunkte|lebenspunkte)\b/i;

function parseHealing(text) {
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (!HEAL_WORD.test(sentence) || !HP_WORD.test(sentence)) continue;
    const dice = /(\d+d\d+(?:\s*[+-]\s*\d+)?)/.exec(sentence);
    if (dice) return { formula: dice[1].replace(/\s+/g, '') };
    // A flat number of hit points, e.g. "regains 10 hit points".
    const flat = new RegExp(
      String.raw`(\d+)\s*(?:hit\s*points|trefferpunkte|lebenspunkte)`, 'i'
    ).exec(sentence);
    if (flat) return { formula: flat[1] };
  }
  return null;
}

const NUM = '\\d+(?:[.,]\\d+)?';

/**
 * An area as German writes it: "eine Kugel mit 6 Metern Radius", "ein 9 m
 * langer Kegel", "ein Würfel mit 3 m Kantenlänge".
 *
 * The number and the shape word can stand on either side of each other, so
 * the shape is found first and the nearest measurement around it is taken.
 * Where two shape words meet - "Kugel ... Radius" - the specific one wins,
 * because "radius" in Foundry means an emanation around the caster while
 * "sphere" means a ball placed at a point.
 */
function parseAreaGerman(text, metric) {
  const re = new RegExp(`\\b(${ANY_SHAPE})\\b`, 'gi');
  let best = null;
  let m;
  while ((m = re.exec(text)) !== null) {
    const type = SHAPE_BY_WORD[m[1].toLowerCase()];
    const around = text.slice(Math.max(0, m.index - 40), m.index + m[1].length + 40);
    const size = new RegExp(`(${NUM})\\s*(?:${UNIT})`, 'i').exec(around);
    if (!size) continue;
    const found = { type, size: toFeet(size[1], size[2], metric) };
    if (!best || best.type === 'radius') best = found;
  }
  return best;
}

function emptySpell() {
  return {
    name: '',
    level: null,
    school: '',
    ritual: false,
    concentration: false,
    activation: { type: '', value: null, condition: '' },
    range: { value: null, units: '', special: '' },
    components: { vocal: false, somatic: false, material: false, materials: '' },
    duration: { value: null, units: '' },
    area: null,
    save: null,
    attack: null,
    damage: [],
    healing: null,
    onSave: null,
    description: '',
    higherLevels: '',
    metric: false,
    unparsed: [],
  };
}

/**
 * "3rd-level evocation" / "Evocation cantrip" / "Hervorrufung des 3. Grades"
 *
 * The line is searched rather than matched: every edition and both languages
 * put the level and the school in a different order, but there is only ever
 * one school word and one number, so finding each on its own is safer than
 * trying to spell out the shapes.
 */
function parseSchoolLine(line, out) {
  const school = new RegExp(`\\b(${ANY_SCHOOL})\\b`, 'i').exec(line);
  if (!school) return false;
  out.school = SCHOOL_BY_WORD[school[1].toLowerCase()];

  if (new RegExp(`\\b(?:${alt(SPELL_WORDS.cantrip)})\\b`, 'i').test(line)) {
    out.level = 0;
  } else {
    const lvl = /\b(\d+)\s*(?:st|nd|rd|th|\.)?\b/i.exec(line);
    out.level = lvl ? Number(lvl[1]) : null;
  }

  if (/\britual\b/i.test(line)) out.ritual = true;
  return true;
}

/** "1 action" / "1 Bonusaktion" / "10 minutes" / "1 Reaktion, die ..." */
function parseActivation(text, out) {
  const m = new RegExp(`^(${NUM})?\\s*(${anyOf(ACTIVATION_WORDS)})\\b(.*)$`, 'i')
    .exec(text.trim());
  if (!m) { out.activation.condition = text.trim(); return; }
  out.activation.type = ACTIVATION_BY_WORD[m[2].toLowerCase()];
  out.activation.value = m[1] ? number(m[1]) : 1;
  const rest = (m[3] || '').replace(/^\s*[,;]\s*/, '').trim();
  if (rest) out.activation.condition = rest;
}

/** "150 feet" / "45 Meter" / "Self (20-foot radius)" / "Touch" */
function parseSpellRange(text, out, metric) {
  const raw = text.trim();

  // An area given beside the range: "Self (20-foot radius)".
  const area = new RegExp(
    `\\((${NUM})[\\s-]*(?:${UNIT})?[\\s-]*(${ANY_SHAPE})\\)`, 'i'
  ).exec(raw);
  if (area) {
    out.area = {
      type: SHAPE_BY_WORD[area[2].toLowerCase()],
      size: toFeet(area[1], null, metric),
    };
  }

  const word = new RegExp(`^(${anyOf(RANGE_WORDS)})\\b`, 'i').exec(raw);
  if (word) { out.range.units = RANGE_BY_WORD[word[1].toLowerCase()]; return; }

  const distance = new RegExp(`^(${NUM})\\s*(${UNIT})?`, 'i').exec(raw);
  if (distance) {
    out.range.units = 'ft';
    out.range.value = toFeet(distance[1], distance[2], metric);
    return;
  }
  out.range.units = 'spec';
  out.range.special = raw;
}

/** "V, S, M (a tiny ball of bat guano and sulfur)" / "V, G, M (...)" */
function parseComponents(text, out) {
  const materials = /\(([^)]*)\)/.exec(text);
  if (materials) out.components.materials = materials[1].trim();

  const letters = text.replace(/\([^)]*\)/g, '');
  for (const part of letters.split(/[,;\s]+/)) {
    const key = COMPONENT_BY_LETTER[part.trim().toLowerCase()];
    if (key) out.components[key] = true;
  }
}

/** "Instantaneous" / "Concentration, up to 1 minute" / "1 Stunde" */
function parseDuration(text, out) {
  const raw = text.trim();
  if (new RegExp(`\\b(?:${alt(SPELL_WORDS.concentration)})\\b`, 'i').test(raw)) {
    out.concentration = true;
  }

  const unit = new RegExp(`(?:(${NUM})\\s*)?\\b(${anyOf(DURATION_WORDS)})\\b`, 'i').exec(raw);
  if (!unit) { out.duration.units = 'spec'; return; }
  out.duration.units = DURATION_BY_WORD[unit[2].toLowerCase()];
  if (unit[1]) out.duration.value = number(unit[1]);
}

/** A labelled line, with or without its colon. */
function labelled(words, line) {
  const m = new RegExp(`^(?:${alt(words)})\\s*:?\\s*(.+)$`, 'i').exec(line);
  return m ? m[1] : null;
}

/**
 * Reads a spell written out as text and returns what Foundry needs.
 *
 * The description is kept whole: a spell is mostly its wording, and no parser
 * should decide which sentence of it matters.
 */
function parseSpell(text) {
  const out = emptySpell();
  const lines = normalise(text).split('\n');
  const metric = looksGerman(text) || /\bmeter|\bmetern\b/i.test(text);
  out.metric = metric;

  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  if (i < lines.length) { out.name = lines[i].trim(); i++; }

  const body = [];
  let headerDone = false;

  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { if (headerDone) body.push(''); continue; }

    if (!headerDone && !out.school && parseSchoolLine(line, out)) continue;

    const time = labelled(SPELL_LABELS.castingTime, line);
    if (time !== null) { parseActivation(time, out); continue; }

    const range = labelled(SPELL_LABELS.range, line);
    if (range !== null) { parseSpellRange(range, out, metric); continue; }

    const comp = labelled(SPELL_LABELS.components, line);
    if (comp !== null) { parseComponents(comp, out); continue; }

    const dur = labelled(SPELL_LABELS.duration, line);
    if (dur !== null) { parseDuration(dur, out); continue; }

    const classes = labelled(SPELL_LABELS.classes, line);
    if (classes !== null) continue;

    headerDone = true;
    body.push(line);
  }

  const prose = body.join('\n').trim();

  // "At Higher Levels" is its own paragraph and belongs in its own field.
  const higher = new RegExp(
    `^(?:${alt(SPELL_WORDS.higherLevels)})\\b[.:]?\\s*`, 'im'
  );
  const split = prose.split(higher);
  out.description = split[0].trim();
  if (split.length > 1) out.higherLevels = split.slice(1).join(' ').trim();

  /*
   * The mechanics live in the prose. Stat blocks and spell descriptions word
   * them the same way, so the readers the stat block parser already has find
   * them here too.
   */
  const flat = out.description.replace(/\n/g, ' ');
  out.save = parseSpellSave(flat);
  out.damage = parseSpellDamage(flat);
  out.healing = parseHealing(flat);
  if (!out.area) {
    const area = parseArea(flat);
    if (area) out.area = { type: area.shape, size: area.size };
    else out.area = parseAreaGerman(flat, metric);
  }

  const attack = /\b(melee|ranged)\s+spell\s+attack\b|\b(nahkampf|fernkampf)[-\s]*zauberangriff\b/i
    .exec(flat);
  if (attack) {
    const word = (attack[1] || attack[2]).toLowerCase();
    out.attack = { kind: /ranged|fernkampf/.test(word) ? 'ranged' : 'melee' };
  }

  if (out.save) {
    out.onSave = /\bhalf\b|hälfte|haelfte|halben/i.test(flat) ? 'half' : 'none';
  }

  if (!out.name) out.unparsed.push('Kein Name erkannt');
  if (out.level === null) out.unparsed.push('Kein Grad erkannt');
  if (!out.school) out.unparsed.push('Keine Schule erkannt');

  return out;
}

module.exports = { parseSpell, emptySpell, parseSpellDamage, parseSpellSave };
