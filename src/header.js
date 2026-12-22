'use strict';

const { ABILITIES, MOVEMENT, pbForCr } = require('./constants');
const { toFeet, number, UNIT } = require('./units');
const V = require('./vocab');

const { alt, LABELS, SPEED_LINES, MOVE_WORDS, ABILITY_WORDS, SKILL_WORDS,
  DAMAGE_WORDS, SENSE_WORDS, SIZE_WORDS, TYPE_WORDS, WORDS } = V;

/*
 * Everything above the first trait or action.
 *
 * The patterns are built from the word lists in vocab.js rather than written
 * out, so German and English are the same code path. A stat block that mixes
 * the two - and the official German Gnoll does, with "STR GES KON INT WEI
 * CHA" on one line - reads correctly without a special case.
 */

/** Turns {key: [words]} into {word: key} for looking a match back up. */
function lookup(table) {
  const map = {};
  for (const [key, words] of Object.entries(table)) {
    for (const w of words) map[w.toLowerCase()] = key;
  }
  return map;
}

/** Every word of a table, as one regex alternation. */
function anyOf(table) {
  return alt(Object.values(table).reduce((a, b) => a.concat(b), []));
}

const ABILITY_BY_WORD = lookup(ABILITY_WORDS);
const SKILL_BY_WORD = lookup(SKILL_WORDS);
const DAMAGE_BY_WORD = lookup(DAMAGE_WORDS);
const SENSE_BY_WORD = lookup(SENSE_WORDS);
const SIZE_BY_WORD = lookup(SIZE_WORDS);
const TYPE_BY_WORD = lookup(TYPE_WORDS);

const ANY_ABILITY = anyOf(ABILITY_WORDS);
const ANY_SIZE = anyOf(SIZE_WORDS);
const ANY_TYPE = anyOf(TYPE_WORDS);
const ANY_SENSE = anyOf(SENSE_WORDS);

// German inflects: "Mittelgroßer", "Große", "Humanoider". The stem is in the
// word list and the ending is whatever letters follow it.
const END = '[a-zäöüßA-ZÄÖÜ]*';

/** A number as a stat block writes it: "1,5" or "1.5". */
const NUM = '\\d+(?:[.,]\\d+)?';

/** "1/2" | "0.5" | "3" -> number */
function parseCr(raw) {
  const s = String(raw).trim();
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return number(s);
}

/**
 * Decides whether this stat block is written in German.
 *
 * It matters for distances: mythical.ink prints "Geschwindigkeit: 3" with no
 * unit, and in a German block that is three metres. Read as feet the Aboleth
 * would crawl at a third of its proper pace. The whole text is looked at
 * before parsing starts, because the speed line may come before any other
 * German word that would give it away.
 */
/*
 * Is this text German?
 *
 * Decided for the whole text before any reading starts, because a bare
 * number is a distance in metres in a German block and a distance in feet in
 * an English one, and the line that carries it can come before any other
 * German word.
 *
 * Spell blocks need their own words here. A spell carries no armour class and
 * no actions, so with stat block words alone a German spell that writes "9 m"
 * rather than "9 Metern" was read as nine feet - its cone came out a third of
 * its size, and nothing said so. The labels below are a spell's own.
 */
const GERMAN_MARKERS = new RegExp(
  '(?:^|\\n)\\s*(?:' + alt([
    'rüstungsklasse', 'ruestungsklasse', 'trefferpunkte', 'bewegungsrate',
    'geschwindigkeit', 'herausforderungsgrad', 'rettungswürfe', 'rettungswuerfe',
    'fertigkeiten', 'sinne', 'sprachen', 'eigenschaften', 'aktionen',
    'zeitaufwand', 'komponenten', 'wirkungsdauer', 'reichweite',
  ]) + ')\\b', 'i'
);

/** Words that mark a German spell wherever they stand in the text. */
const GERMAN_SPELL_WORDS =
  /\bzaubertrick\b|\bgrades?\b|\bhervorrufung\b|\bbannmagie\b|\bbeschwörung\b|\berkenntnismagie\b|\bverzauberung\b|\bnekromantie\b|\bverwandlung\b/i;

function looksGerman(text) {
  return GERMAN_MARKERS.test(text)
    || GERMAN_SPELL_WORDS.test(text)
    || /\bzum\s+treffen\b|\btreffer:/i.test(text);
}


/** "Small humanoid (goblinoid), neutral evil" / "Große Aberration, rechtschaffen böse" */
function parseTypeLine(line, out) {
  const m = line.match(new RegExp(
    `^(${ANY_SIZE})${END}\\s+`
    + `(?:(${alt(WORDS.swarm)})${END}\\s+(?:of|von|aus)\\s+(${ANY_SIZE})${END}\\s+)?`
    + `(${ANY_TYPE})${END}\\b\\s*(?:\\(([^)]*)\\))?\\s*(?:,\\s*(.+))?$`, 'i'
  ));
  if (!m) return false;
  out.size = SIZE_BY_WORD[m[1].toLowerCase()];
  out.type = TYPE_BY_WORD[m[4].toLowerCase()];
  out.subtype = m[5] ? m[5].trim() : '';
  out.alignment = m[6] ? m[6].trim() : '';
  if (m[2]) out.swarm = SIZE_BY_WORD[m[3].toLowerCase()];
  return true;
}

/*
 * The words a stat block uses for a movement mode, mapped to Foundry's keys.
 * Both the bare key and the -ing form appear in the wild, in both languages.
 */
const ANY_MODE = alt(Object.keys(MOVE_WORDS));

/**
 * Puts a speed entry written back to front the right way round.
 *
 * "Speed 150 ft., 300 ft., flying" names the mode after the distance, and the
 * comma even splits the two apart. Read literally that is a bare 300 ft. and a
 * stray word, which left the flying speed sitting in a note where nothing uses
 * it. Each distance that has no mode of its own takes the mode from the part
 * right after it, when that part is nothing but a mode word.
 */
function joinReversed(parts) {
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const here = parts[i].replace(/\.$/, '').trim();
    const next = (parts[i + 1] ?? '').replace(/\.$/, '').trim().toLowerCase();

    const bareDistance = new RegExp(`^${NUM}\\s*(?:${UNIT})?$`, 'i').test(here);
    if (bareDistance && MOVE_WORDS[next]) {
      out.push(`${MOVE_WORDS[next]} ${here}`);
      i++;   // the mode word belongs to this distance, not to the next one
      continue;
    }

    // The same thing without the comma: "300 ft. flying".
    const together = here.match(new RegExp(`^(${NUM}\\s*(?:${UNIT})?)\\s+(\\w+)$`, 'i'));
    if (together && MOVE_WORDS[together[2].toLowerCase()]) {
      out.push(`${MOVE_WORDS[together[2].toLowerCase()]} ${together[1]}`);
      continue;
    }

    out.push(parts[i]);
  }
  return out;
}

function parseSpeed(text, out, metric) {
  const extra = [];
  let walkSeen = false;

  const HOVER = /\(\s*(?:hover|schwebt|schwebend)\s*\)/i;
  const ONE = new RegExp(`^(?:(${ANY_MODE})\\s+)?(${NUM})\\s*(${UNIT})?$`, 'i');

  for (const raw of joinReversed(text.split(/[,;]/))) {
    const part = raw.trim();
    if (!part) continue;

    const hover = HOVER.test(part);
    const bare = part.replace(HOVER, '').trim().replace(/\.$/, '');

    const m = bare.match(ONE);
    if (!m) { extra.push(part); continue; }

    const mode = m[1] ? MOVE_WORDS[m[1].toLowerCase()] : 'walk';
    if (!mode || !MOVEMENT.includes(mode)) { extra.push(part); continue; }
    // A second bare distance is a note, not another walking speed.
    if (mode === 'walk' && !m[1]) {
      if (walkSeen) { extra.push(part); continue; }
      walkSeen = true;
    }

    out.speed[mode] = toFeet(m[2], m[3], metric);
    if (hover) out.speed.hover = true;
  }

  if (extra.length) out.speed.special = extra.join('; ');
}

/** "darkvision 60 ft., passive Perception 9" / "Dunkelsicht 36 m, Passive Wahrnehmung 20" */
function parseSenses(text, out, metric) {
  const extra = [];
  const PASSIVE = new RegExp(`(?:${alt(WORDS.passivePerception)})\\s*:?\\s*(\\d+)`, 'i');
  const ONE = new RegExp(`^(${ANY_SENSE})\\s+(${NUM})\\s*(${UNIT})?`, 'i');

  for (const part of text.split(/[,;]/)) {
    const p = part.trim();
    if (!p) continue;
    const passive = p.match(PASSIVE);
    if (passive) { out.senses.passivePerception = Number(passive[1]); continue; }
    const m = p.match(ONE);
    if (m) {
      out.senses[SENSE_BY_WORD[m[1].toLowerCase()]] = toFeet(m[2], m[3], metric);
      continue;
    }
    extra.push(p);
  }
  if (extra.length) out.senses.special = extra.join('; ');
}

/**
 * "Dex +4, Con +3" -> {dex: 4, con: 3}
 *
 * The sign is optional: mythical.ink writes "Rettungswürfe: KO: 6, IN: 8"
 * with no plus at all, and demanding one dropped every saving throw it has.
 */
function parseBonusList(text, keyFor) {
  const out = {};
  for (const chunk of text.split(/[,;]/)) {
    const m = chunk.trim().match(/^([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß\s']*?)\s*:?\s*([+-]?\s*\d+)\s*$/);
    if (!m) continue;
    const key = keyFor(m[1].trim().toLowerCase());
    if (key) out[key] = Number(m[2].replace(/\s+/g, ''));
  }
  return out;
}

const abilityKeyFor = (name) => ABILITY_BY_WORD[name]
  ?? (ABILITIES.includes(name.slice(0, 3)) ? name.slice(0, 3) : null);
const skillKeyFor = (name) => SKILL_BY_WORD[name] ?? null;

/** The three physical damage types a "nonmagical attacks" clause covers. */
const PHYSICAL = ['bludgeoning', 'piercing', 'slashing'];

/**
 * Damage types, with the "from nonmagical attacks" clause turned into what
 * Foundry calls a bypass.
 *
 * Read off a real export: a lich resistant to "bludgeoning, piercing and
 * slashing from nonmagical attacks" is stored as those three types with
 * `bypasses: ["mgc"]`. Listing them plainly instead would also make the
 * creature shrug off magical weapons, which is a quiet and serious change to
 * a fight. Leaving part of the phrase in `custom` is no better: Foundry shows
 * the text but applies nothing.
 */
function parseTypeList(text) {
  const custom = [];
  const value = [];
  const bypasses = [];

  const NONMAGICAL = new RegExp(alt(WORDS.nonmagical), 'i');
  // German glues the type to the word: "nichtmagischer Wuchtschaden".
  const physicalWords = PHYSICAL
    .reduce((a, t) => a.concat(DAMAGE_WORDS[t]), []);

  const nonmagical = NONMAGICAL.test(text);

  let rest = text;
  if (nonmagical) {
    const covered = PHYSICAL.filter((t) =>
      DAMAGE_WORDS[t].some((w) => new RegExp(V.esc(w), 'i').test(text)));
    if (covered.length) {
      bypasses.push('mgc');
      value.push(...covered);
      // Take the whole clause out so its words are not read a second time.
      rest = rest
        .replace(new RegExp(`(?:from\\s+|von\\s+|gegen\\s+)?(?:${alt(WORDS.nonmagical)})${END}`
          + '\\s*(?:attacks|weapons|angriffen|angriffe|waffen)?', 'gi'), '')
        .replace(new RegExp(`\\b(?:${alt(physicalWords)})(?:${alt(WORDS.damage)})?${END}\\b`, 'gi'), '')
        .replace(new RegExp(`\\b(?:${alt(WORDS.damage)})\\b`, 'gi'), '');
    }
  }

  for (let part of rest.split(/,|;/)) {
    part = part.replace(new RegExp(`^\\s*(?:${alt(WORDS.and)})\\s+`, 'i'), '')
      .trim().toLowerCase();
    if (!part || WORDS.and.includes(part)) continue;

    // "Wuchtschaden" and "bludgeoning" both have to reach the same key.
    const known = DAMAGE_BY_WORD[part]
      ?? DAMAGE_BY_WORD[part.replace(new RegExp(`(?:${alt(WORDS.damage)})$`, 'i'), '')];
    if (known) {
      if (!value.includes(known)) value.push(known);
    } else if (/^[a-zäöüß]+$/.test(part)) {
      if (!value.includes(part)) value.push(part);
    } else {
      custom.push(part);
    }
  }

  return { value, custom: custom.join('; '), bypasses };
}

/** A label pattern: the words, an optional colon, then the rest of the line. */
function label(words, tail) {
  return new RegExp(`^(?:${alt(words)})\\s*:?\\s*${tail}`, 'i');
}

/**
 * Parses everything above the first action/trait entry.
 * Returns the index of the first line that is no longer header material.
 */
function parseHeader(lines, out) {
  let i = 0;
  let seenAbilities = false;
  const metric = looksGerman(lines.join('\n'));
  out.metric = metric;

  const handlers = [
    [label(LABELS.ac, '(\\d+)\\s*(?:\\(([^)]*)\\))?'), (m) => {
      out.ac.value = Number(m[1]);
      out.ac.source = m[2] ? m[2].trim() : '';
    }],
    [label(LABELS.hp, '(\\d+)\\s*(?:\\(([^)]*)\\))?'), (m) => {
      out.hp.average = Number(m[1]);
      out.hp.formula = m[2] ? m[2].replace(/\s+/g, '') : '';
    }],
    [label(LABELS.speed, '(.+)$'), (m) => parseSpeed(m[1], out, metric)],
    [label(LABELS.saves, '(.+)$'), (m) => {
      out.saves = parseBonusList(m[1], abilityKeyFor);
    }],
    [label(LABELS.skills, '(.+)$'), (m) => {
      out.skills = parseBonusList(m[1], skillKeyFor);
    }],
    [label(LABELS.vulnerabilities, '(.+)$'), (m) => {
      out.damageVulnerabilities = parseTypeList(m[1]);
    }],
    [label(LABELS.resistances, '(.+)$'), (m) => {
      out.damageResistances = parseTypeList(m[1]);
    }],
    [label(LABELS.conditionImmunities, '(.+)$'), (m) => {
      out.conditionImmunities = parseTypeList(m[1]);
    }],
    [label(LABELS.immunities, '(.+)$'), (m) => {
      // 2024 merges damage and condition immunities on one line
      out.damageImmunities = parseTypeList(m[1]);
    }],
    [label(LABELS.senses, '(.+)$'), (m) => parseSenses(m[1], out, metric)],
    [label(LABELS.languages, '(.+)$'), (m) => {
      let v = m[1].trim();
      if (new RegExp(`^(?:—|-|${alt(WORDS.none)})$`, 'i').test(v)) return;

      /*
       * Telepathy has a field of its own in Foundry, so it is lifted out of
       * the list before the rest is read; left in, it would sit in the custom
       * text where the sheet shows it but nothing uses it.
       */
      const TELE = new RegExp(`(?:${alt(WORDS.telepathy)})\\s+(${NUM})\\s*(${UNIT})?`, 'i');
      const tele = TELE.exec(v);
      if (tele) {
        out.telepathy = toFeet(tele[1], tele[2], metric);
        v = v.replace(new RegExp(`[,;]?\\s*(?:${alt(WORDS.telepathy)})\\s+${NUM}`
          + `\\s*(?:${UNIT})?\\.?`, 'i'), '').trim();
      }

      // "understands Abyssal, Celestial and Common" — the verb is not a
      // language, but the words after it are, and they were being lost.
      v = v.replace(new RegExp(`^(?:${alt(WORDS.understands)})\\s+`, 'i'), '');

      out.languages = parseTypeList(v.replace(/^[,;\s]+|[,;\s]+$/g, ''));
    }],
    [label(LABELS.cr, '([\\d/.,]+)\\s*(?:\\(([^)]*)\\))?(.*)$'), (m) => {
      out.cr = parseCr(m[1]);
      /*
       * Whatever follows the rating, in brackets or not. The books write
       * "Challenge 10 (5,900 XP)", mythical.ink writes
       * "Herausforderungsgrad: 10 / XP: 5900", and homebrew likes to put
       * "Proficiency Bonus +3" on the same line.
       */
      const tail = [m[2], m[3]].filter(Boolean).join(' ');
      if (!tail) return;
      const xp = new RegExp(`([\\d,.]+)\\s*(?:${alt(WORDS.xp)})`
        + `|(?:${alt(WORDS.xp)})\\s*:?\\s*([\\d,.]+)`, 'i').exec(tail);
      if (xp) out.xp = Number((xp[1] || xp[2]).replace(/[,.]/g, ''));
      const pb = new RegExp(`(?:pb|${alt(LABELS.pb)})\\s*:?\\s*\\+?(\\d+)`, 'i').exec(tail);
      if (pb) out.pb = Number(pb[1]);
    }],
    [label(LABELS.pb, '\\+?(\\d+)'), (m) => { out.pb = Number(m[1]); }],
    [label(LABELS.initiative, '([+-]\\s*\\d+)'), (m) => {
      out.initiative = Number(m[1].replace(/\s+/g, ''));
    }],
  ];

  // Speeds German stat blocks give a line of their own.
  for (const [mode, words] of Object.entries(SPEED_LINES)) {
    handlers.push([label(words, `(${NUM})\\s*(${UNIT})?`), (m) => {
      out.speed[mode] = toFeet(m[1], m[2], metric);
    }]);
  }

  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // The name is the first non-empty line.
    if (!out.name) { out.name = line; continue; }

    if (!out.size && parseTypeLine(line, out)) continue;

    // Column headings of the 2024 ability table carry no data.
    if (/^(mod|save|mod\s+save)$/i.test(line)) continue;

    /*
     * Labelled lines are read first.
     *
     * "Rettungswürfe: KO: 6, IN: 8, WE: 6" looks exactly like an ability
     * block written one per line, and read as one it overwrote the
     * Aboleth's real Constitution, Intelligence and Wisdom with its saving
     * throws. No label starts with an ability name, so this order is safe.
     */
    let matched = false;
    for (const [re, fn] of handlers) {
      const m = line.match(re);
      if (m) { fn(m); matched = true; break; }
    }
    if (matched) continue;

    const consumed = parseAbilityBlock(lines, i, out);
    if (consumed > 0) { i += consumed - 1; seenAbilities = true; continue; }

    // Anything else after the ability block starts the body.
    if (seenAbilities) break;
    out.unparsed.push(line);
  }

  if (out.pb === null) out.pb = pbForCr(out.cr);
  return i;
}

/** The modifier a score gives, for blocks that print only the score. */
const modFor = (score) => Math.floor((score - 10) / 2);

/**
 * Handles the ability-score layouts, English and German.
 * Returns how many lines were consumed, or 0 if this is not an ability block.
 */
function parseAbilityBlock(lines, start, out) {
  const line = lines[start].trim();

  /*
   * Layout A: a row of six ability names, values on the lines below.
   *
   * The names may be English, German, three letters or two - the Gnoll's own
   * stat block prints "STR GES KON INT WEI CHA", mixing both languages on one
   * line - so the row is read word by word rather than matched as a whole.
   */
  const words = line.split(/[\s\t|]+/).filter(Boolean);
  const keys = words.map((w) => ABILITY_BY_WORD[w.toLowerCase().replace(/[.:]$/, '')]);
  if (words.length === 6 && keys.every(Boolean) && new Set(keys).size === 6
      && !/\d/.test(line)) {
    let consumed = 1;
    const scores = [];
    for (let j = start + 1; j < lines.length && scores.length < 6; j++) {
      // "14 (+2)" gives score and modifier; a bare "+21" is the score alone,
      // because every printed stat block puts the score first and the
      // modifier in brackets. mythical.ink writes the plus anyway.
      const re = new RegExp(`([+-]?\\s*\\d+)\\s*(?:\\(\\s*([+-]\\s*\\d+)\\s*\\))?`, 'g');
      let m;
      while ((m = re.exec(lines[j])) !== null && scores.length < 6) {
        const score = Math.abs(Number(m[1].replace(/\s+/g, '')));
        scores.push({
          score,
          mod: m[2] === undefined ? modFor(score) : Number(m[2].replace(/\s+/g, '')),
        });
      }
      consumed = j - start + 1;
      if (!lines[j].trim()) break;
    }
    if (scores.length === 6) {
      keys.forEach((key, k) => { out.abilities[key] = scores[k]; });
      return consumed;
    }
    return 0;
  }

  // Layout C (2024): "STR 10 +0 +0" — score, modifier, save.
  // Checked before the general case because it carries a saving throw and
  // writes no parentheses.
  const c = line.match(new RegExp(
    `^(${ANY_ABILITY})\\s*:?\\s+(\\d+)\\s+([+-]\\s*\\d+)\\s+([+-]\\s*\\d+)\\s*$`, 'i'));
  if (c) {
    const key = ABILITY_BY_WORD[c[1].toLowerCase()];
    const mod = Number(c[3].replace(/\s+/g, ''));
    const save = Number(c[4].replace(/\s+/g, ''));
    out.abilities[key] = { score: Number(c[2]), mod };
    if (save !== mod) out.saves[key] = save;
    return 1;
  }

  // Layout B: "STR 10 (+0)", either one ability per line or the whole set on
  // a single line. Reading only the first pair would drop the other five
  // without a word, leaving every one of them at ten.
  const re = new RegExp(
    `\\b(${ANY_ABILITY})\\b\\s*:?\\s+(\\d+)\\s*(?:\\(\\s*([+-]\\s*\\d+)\\s*\\))?`, 'gi');
  let found = 0;
  let m;
  while ((m = re.exec(line)) !== null) {
    const score = Number(m[2]);
    out.abilities[ABILITY_BY_WORD[m[1].toLowerCase()]] = {
      score,
      mod: m[3] === undefined ? modFor(score) : Number(m[3].replace(/\s+/g, '')),
    };
    found++;
  }
  if (found) return 1;

  return 0;
}

module.exports = {
  parseHeader, parseCr, parseTypeList, parseTypeLine, looksGerman,
};
