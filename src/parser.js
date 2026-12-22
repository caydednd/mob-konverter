'use strict';

const { SECTIONS } = require('./constants');
const { parseHeader } = require('./header');
const { parseEntries } = require('./actions');
const { findSpellcasting } = require('./spells');

function emptyStatblock() {
  return {
    name: '',
    size: null,
    type: '',
    subtype: '',
    swarm: null,
    alignment: '',
    ac: { value: null, source: '' },
    hp: { average: null, formula: '' },
    speed: {
      walk: 0, fly: 0, swim: 0, climb: 0, burrow: 0,
      hover: false, special: '', units: 'ft',
    },
    abilities: {},
    saves: {},
    skills: {},
    damageVulnerabilities: { value: [], custom: '' },
    damageResistances: { value: [], custom: '' },
    damageImmunities: { value: [], custom: '' },
    conditionImmunities: { value: [], custom: '' },
    senses: {
      darkvision: 0, blindsight: 0, tremorsense: 0, truesight: 0,
      passivePerception: null, special: '',
    },
    languages: { value: [], custom: '' },
    telepathy: null,
    cr: null,
    xp: null,
    pb: null,
    initiative: null,
    traits: [],
    actions: [],
    bonusActions: [],
    reactions: [],
    legendaryActions: [],
    lairActions: [],
    mythicActions: [],
    villainActions: [],
    legendaryResistances: 0,
    spellcasting: [],
    unparsed: [],
  };
}

function sectionFor(line) {
  const t = line.trim().replace(/[:：]$/, '');
  for (const [re, key] of SECTIONS) {
    if (re.test(t)) return key;
  }
  return null;
}

/** Normalises the quirks of text copied out of PDFs and web pages. */
function normalise(text) {
  return String(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u00a0/g, ' ')
    /*
     * German dice are written with a W, for Würfel: "5w8", "18W10". Only a
     * number on both sides counts, so a W inside a word is left alone.
     */
    .replace(/(\d+)\s*[wW](\d+)/g, '$1d$2')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .join('\n');
}

function parseStatblock(text) {
  const lines = normalise(text).split('\n');
  const out = emptyStatblock();

  const bodyStart = parseHeader(lines, out);

  // Everything from here on belongs to a section. Entries that appear before
  // the first explicit header are traits (that is how stat blocks are laid out).
  let section = 'traits';
  const buckets = { traits: [] };

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const next = sectionFor(line);
    if (next) {
      section = next;
      buckets[section] = buckets[section] || [];
      continue;
    }
    buckets[section] = buckets[section] || [];
    buckets[section].push(line);
  }

  for (const [key, group] of Object.entries(buckets)) {
    const entries = parseEntries(group, out.metric);
    // A legendary-action section opens with a prose preamble, not an entry.
    if (key === 'legendaryActions' && entries.length && !entries[0].name) {
      out.legendaryActionsIntro = entries.shift().text;
    }
    // An entry without a name has no heading to hang on, so it would be
    // dropped when items are built. Report it instead of losing it quietly.
    out[key] = entries.filter((e) => {
      if (e.name) return true;
      out.unparsed.push(e.text);
      return false;
    });
  }

  out.spellcasting = findSpellcasting(out);

  // Legendary Resistance is written as a trait; lift the count out of it.
  const lr = out.traits.find((t) => /^legendary resistance/i.test(t.rawName || t.name));
  if (lr) {
    const m = /(\d+)\s*\/\s*day/i.exec(lr.rawName) || /(\d+)\s*\/\s*day/i.exec(lr.text);
    out.legendaryResistances = m ? Number(m[1]) : 3;
  }

  return out;
}

module.exports = { parseStatblock, normalise, emptyStatblock };
