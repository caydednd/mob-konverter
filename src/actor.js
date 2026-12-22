'use strict';

const { ABILITIES, SKILLS } = require('./constants');
const {
  TOKEN_SIZE, LANGUAGES, randomId, abilityMod, proficiencyFrom, stats, source,
} = require('./foundry');
const { buildFlags } = require('./flags');
const { titleCase } = require('./compendium');

const SKILL_ABILITY = {
  acr: 'dex', ani: 'wis', arc: 'int', ath: 'str', dec: 'cha', his: 'int',
  ins: 'wis', itm: 'cha', inv: 'int', med: 'wis', nat: 'int', prc: 'wis',
  prf: 'cha', per: 'cha', rel: 'int', slt: 'dex', ste: 'dex', sur: 'wis',
};

const roll = () => ({ min: null, max: null, mode: 0 });

function buildAbilities(sb) {
  const out = {};
  for (const key of ABILITIES) {
    const parsed = sb.abilities[key];
    const score = parsed ? parsed.score : 10;
    const mod = parsed && parsed.mod !== undefined ? parsed.mod : abilityMod(score);

    const entry = {
      value: score,
      proficient: 0,
      max: null,
      bonuses: { check: '', save: '' },
      check: { roll: roll() },
      save: { roll: roll() },
    };

    const saveBonus = sb.saves[key];
    if (saveBonus !== undefined) {
      const { multiplier, remainder } = proficiencyFrom(saveBonus, mod, sb.pb);
      entry.proficient = multiplier > 0 ? 1 : 0;
      // Anything the proficiency bonus does not explain stays as a bonus,
      // so the sheet still shows the number the stat block printed.
      const explained = mod + (entry.proficient ? sb.pb : 0);
      if (saveBonus !== explained) entry.bonuses.save = String(saveBonus - explained);
    }
    out[key] = entry;
  }
  return out;
}

function buildSkills(sb) {
  const out = {};
  for (const key of Object.values(SKILLS)) {
    const ability = SKILL_ABILITY[key];
    const parsed = sb.abilities[ability];
    const mod = parsed ? parsed.mod : 0;

    const entry = {
      ability,
      roll: roll(),
      value: 0,
      bonuses: { check: '', passive: '' },
    };

    const bonus = sb.skills[key];
    if (bonus !== undefined) {
      const { multiplier } = proficiencyFrom(bonus, mod, sb.pb);
      entry.value = multiplier;
      const explained = mod + multiplier * sb.pb;
      if (bonus !== explained) entry.bonuses.check = String(bonus - explained);
    }
    out[key] = entry;
  }
  return out;
}

function buildSenses(sb) {
  const ranges = {};
  for (const key of ['blindsight', 'darkvision', 'tremorsense', 'truesight']) {
    if (sb.senses[key]) ranges[key] = sb.senses[key];
  }
  return { special: sb.senses.special || '', ranges, units: 'ft' };
}

function buildMovement(sb) {
  // Foundry stores movement speeds as strings.
  const out = {
    units: 'ft',
    hover: !!sb.speed.hover,
    bonus: '',
    special: sb.speed.special || '',
    ignoredDifficultTerrain: [],
  };
  // Foundry writes every mode, including the ones that are zero.
  for (const key of ['walk', 'fly', 'swim', 'climb', 'burrow']) {
    out[key] = String(sb.speed[key] || 0);
  }
  return out;
}

function buildLanguages(sb) {
  const value = [];
  const custom = [];
  for (const name of sb.languages.value) {
    const key = LANGUAGES[name.toLowerCase()];
    if (key) value.push(key);
    else custom.push(name);
  }
  if (sb.languages.custom) custom.push(sb.languages.custom);
  return {
    value,
    custom: custom.join('; '),
    communication: { telepathy: { units: 'ft', value: sb.telepathy ?? null } },
  };
}

const typeList = (list, withBypasses) => {
  const out = { value: list.value.slice(), custom: list.custom || '' };
  // "mgc" marks damage that only non-magical sources are stopped by, which is
  // how a stat block's "from nonmagical attacks" has to reach the sheet.
  if (withBypasses) out.bypasses = (list.bypasses || []).slice();
  return out;
};

/**
 * Spell slots. Foundry reads `override` as "this creature simply has this
 * many", which is what a stat block states, and keeps `value` as the count
 * still unspent.
 */
function buildSpells(sb) {
  const out = {};
  for (let n = 1; n <= 9; n++) out[`spell${n}`] = { value: 0 };
  out.pact = { value: 0 };

  for (const sc of sb.spellcasting) {
    for (const group of sc.groups) {
      if (group.slots === null || !group.level) continue;
      if (group.level < 1 || group.level > 9) continue;
      out[`spell${group.level}`] = { value: group.slots, override: group.slots };
    }
  }
  return out;
}

/** The ability a creature casts with, taken from its first spellcasting entry. */
function castingAbility(sb) {
  for (const sc of sb.spellcasting) {
    if (sc.ability) return sc.ability;
  }
  return '';
}

/**
 * The caster level a stat block prints. Foundry scales cantrip damage by it,
 * so leaving it at zero quietly costs a 9th-level mage half its fire bolt.
 */
function casterLevel(sb) {
  for (const sc of sb.spellcasting) {
    if (sc.casterLevel) return sc.casterLevel;
  }
  return 0;
}

/**
 * Foundry works the spell save DC out from ability and proficiency. When the
 * printed DC disagrees, the difference is carried as a bonus rather than left
 * to differ in silence.
 */
function spellDcBonus(sb, mods, pb) {
  const ability = castingAbility(sb);
  if (!ability) return '';

  for (const sc of sb.spellcasting) {
    if (!sc.dc) continue;
    const computed = 8 + (mods[ability] || 0) + pb;
    if (sc.dc !== computed) return String(sc.dc - computed);
    return '';
  }
  return '';
}

/**
 * The parsed spell list, kept on the actor so the companion macro can look the
 * spells up in whatever compendium this world uses. Their ids differ from pack
 * to pack, so the macro searches by name instead of guessing an address.
 */
function spellFlags(sb) {
  if (!sb.spellcasting.length) return undefined;

  return sb.spellcasting.map((sc) => ({
    name: sc.name,
    innate: sc.innate,
    ability: sc.ability,
    dc: sc.dc,
    groups: sc.groups.map((g) => ({
      mode: g.mode,
      level: g.level,
      slots: g.slots,
      perDay: g.perDay,
      spells: g.spells.map((s) => titleCase(s.name)),
    })),
  }));
}

function buildActor(sb, items) {
  const size = sb.size || 'med';
  const pb = sb.pb || 0;
  const mods = {};
  for (const key of ABILITIES) {
    const ability = sb.abilities[key] || {};
    // The printed modifier wins; it is what the rest of the block was built on.
    mods[key] = ability.mod === null || ability.mod === undefined
      ? abilityMod(ability.score)
      : ability.mod;
  }
  const footprint = TOKEN_SIZE[size] || 1;

  return {
    name: sb.name,
    type: 'npc',
    img: 'systems/dnd5e/icons/svg/actors/npc.svg',
    system: {
      abilities: buildAbilities(sb),
      details: {
        cr: sb.cr === null ? 0 : sb.cr,
        alignment: sb.alignment || '',
        type: { value: sb.type || '', subtype: sb.subtype || '' },
        biography: { value: '', public: '' },
        ideal: '', bond: '', flaw: '',
        race: null,
        habitat: { value: [], custom: '' },
        treasure: { value: [] },
      },
      attributes: {
        // "flat" pins the printed armour class instead of recomputing it.
        ac: { calc: 'flat', flat: sb.ac.value === null ? 10 : sb.ac.value },
        hp: {
          value: sb.hp.average, max: sb.hp.average,
          formula: sb.hp.formula || '', temp: null, tempmax: null,
        },
        senses: buildSenses(sb),
        movement: buildMovement(sb),
        init: {
          ability: '',
          roll: roll(),
          bonus: sb.initiative === null ? '' : String(sb.initiative),
        },
        attunement: { max: 3 },
        spellcasting: castingAbility(sb),
        exhaustion: 0,
        concentration: {
          ability: '', roll: roll(), bonuses: { save: '' }, limit: 1,
        },
        loyalty: {},
        hd: { spent: 0 },
        death: {
          roll: roll(), success: 0, failure: 0, bonuses: { save: '' },
        },
        price: { value: null, denomination: 'gp' },
        spell: { level: casterLevel(sb) },
      },
      traits: {
        size,
        di: typeList(sb.damageImmunities, true),
        dr: typeList(sb.damageResistances, true),
        dv: typeList(sb.damageVulnerabilities, true),
        ci: typeList(sb.conditionImmunities, false),
        dm: { amount: {}, bypasses: [] },
        languages: buildLanguages(sb),
        // Foundry tracks hit dice and death saves for important NPCs, which is
        // what you want for a creature the party fights as a set piece.
        important: sb.legendaryActions.length > 0 || sb.legendaryResistances > 0,
      },
      currency: { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 },
      bonuses: {
        mwak: { attack: '', damage: '' },
        rwak: { attack: '', damage: '' },
        msak: { attack: '', damage: '' },
        rsak: { attack: '', damage: '' },
        abilities: { check: '', save: '', skill: '' },
        spell: { dc: spellDcBonus(sb, mods, pb) },
      },
      skills: buildSkills(sb),
      tools: {},
      spells: buildSpells(sb),
      resources: {
        legact: { max: sb.legendaryActions.length ? 3 : 0, spent: 0 },
        legres: { max: sb.legendaryResistances, spent: 0 },
        lair: {
          value: sb.lairActions.length > 0, initiative: null, inside: false,
        },
      },
      source: source(),
    },
    items,
    prototypeToken: {
      name: sb.name,
      displayName: 0,
      actorLink: false,
      width: footprint,
      height: footprint,
      depth: 1,
      texture: {
        src: 'systems/dnd5e/icons/svg/actors/npc.svg',
        anchorX: 0.5, anchorY: 0.5, fit: 'contain',
        scaleX: 1, scaleY: 1, tint: '#ffffff', alphaThreshold: 0.75,
      },
      lockRotation: false,
      rotation: 0,
      alpha: 1,
      disposition: -1,
      displayBars: 0,
      bar1: { attribute: 'attributes.hp' },
      bar2: { attribute: null },
      sight: {
        enabled: false, range: 0, angle: 360, visionMode: 'basic',
        color: null, attenuation: 0.1, brightness: 0, saturation: 0, contrast: 0,
      },
      detectionModes: {},
      occludable: { radius: 0 },
      ring: {
        enabled: false,
        colors: { ring: null, background: null },
        effects: 1,
        subject: { scale: 1, texture: null },
      },
      turnMarker: { mode: 1, animation: null, src: null, disposition: false },
      movementAction: null,
      flags: {},
      randomImg: false,
      appendNumber: false,
      prependAdjective: false,
    },
    effects: [],
    folder: null,
    flags: (() => {
      const flags = buildFlags(sb);
      const spells = spellFlags(sb);
      // Kept under the tool's own key so nothing collides with dnd5e or a module.
      if (spells) flags.statblock2foundry = { spellcasting: spells };
      return flags;
    })(),
    _stats: stats(),
    ownership: { default: 0 },
  };
}

module.exports = { buildActor, buildAbilities, buildSkills, SKILL_ABILITY };
