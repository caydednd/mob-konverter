'use strict';

const { ABILITIES, SKILLS } = require('./constants');

const SYSTEM_VERSION = '5.3.3';
const CORE_VERSION = '14.363';
const RULES = '2024';

const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** Foundry document ids are 16 random alphanumeric characters. */
function randomId() {
  let s = '';
  for (let i = 0; i < 16; i++) {
    s += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  }
  return s;
}

/** Token footprint per creature size, as Foundry sets it. */
const TOKEN_SIZE = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };

/** Language names Foundry knows, mapped to its keys. */
const LANGUAGES = {
  common: 'common', dwarvish: 'dwarvish', elvish: 'elvish', giant: 'giant',
  gnomish: 'gnomish', goblin: 'goblin', halfling: 'halfling', orc: 'orc',
  abyssal: 'abyssal', celestial: 'celestial', draconic: 'draconic',
  'deep speech': 'deep', infernal: 'infernal', primordial: 'primordial',
  sylvan: 'sylvan', undercommon: 'undercommon', druidic: 'druidic',
  aarakocra: 'aarakocra', gith: 'gith', "thieves' cant": 'cant',
};

const abilityMod = (score) => Math.floor((score - 10) / 2);

/**
 * Foundry stores skills and saves as proficiency multipliers, not as the
 * printed bonus. Turn "Perception +8" back into "proficient" or "expertise",
 * and keep whatever is left over as an explicit bonus so the total still
 * matches the stat block.
 */
function proficiencyFrom(bonus, mod, pb) {
  const over = bonus - mod;
  if (over <= 0) return { multiplier: 0, remainder: over };
  const multiplier = Math.min(2, Math.max(0, Math.round(over / pb)));
  return { multiplier, remainder: over - multiplier * pb };
}

/** "1d6+2" -> {number: 1, denomination: 6, bonus: 2} */
function splitFormula(formula) {
  const m = /^(\d+)d(\d+)\s*([+-]\s*\d+)?$/i.exec(String(formula).trim());
  if (!m) {
    const flat = /^\d+$/.test(String(formula).trim());
    return flat ? { number: null, denomination: null, bonus: Number(formula) } : null;
  }
  return {
    number: Number(m[1]),
    denomination: Number(m[2]),
    bonus: m[3] ? Number(m[3].replace(/\s+/g, '')) : 0,
  };
}

/**
 * The modifier Foundry adds to a weapon's damage by itself.
 * Measured in a real import (Foundry v14.363, dnd5e 5.3.3) with tools/probe.js:
 * an NPC with STR +0 and DEX +5 whose weapons store a bare 1d4 displays
 * "1d4 + 5" for both melee and ranged. Melee therefore takes the better of
 * strength and dexterity, the way finesse weapons work, and ranged takes
 * dexterity. Do not change this without rerunning the probe.
 */

function damagePart(dmg) {
  const split = splitFormula(dmg.formula);
  if (!split) return null;
  const part = {
    number: split.number,
    denomination: split.denomination,
    types: [dmg.type],
    custom: { enabled: false },
    scaling: { number: 1 },
  };
  if (split.bonus) part.bonus = String(split.bonus);
  return part;
}

function stats() {
  return {
    coreVersion: CORE_VERSION,
    systemId: 'dnd5e',
    systemVersion: SYSTEM_VERSION,
    compendiumSource: null,
    duplicateSource: null,
    exportSource: null,
  };
}

const source = () => ({ revision: 1, rules: RULES });

module.exports = {
  SYSTEM_VERSION, CORE_VERSION, RULES, TOKEN_SIZE, LANGUAGES,
  randomId, abilityMod, proficiencyFrom, splitFormula,
  damagePart, stats, source,
};
