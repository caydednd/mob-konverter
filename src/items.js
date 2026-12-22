'use strict';

const {
  randomId, splitFormula, damagePart, stats, source,
} = require('./foundry');
const { spellLink } = require('./compendium');
const { effectsFor } = require('./effects');

/** Escapes stat block prose for the item description, which is HTML. */
function html(text) {
  const escaped = String(text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<p>${escaped}</p>`;
}

/** Shared scaffolding every activity carries. */
function activityBase(id, activation) {
  return {
    _id: id,
    img: null,
    sort: 0,
    activation: { type: activation, value: 1, override: false },
    consumption: { scaling: { allowed: false }, spellSlot: true, targets: [] },
    description: {},
    duration: { units: 'inst', concentration: false, override: false },
    effects: [],
    flags: {},
    range: { units: 'self', override: false },
    target: {
      template: { contiguous: false, stationary: false, units: 'ft' },
      affects: { choice: false },
      override: false,
      prompt: true,
    },
    uses: { spent: 0, recovery: [] },
    visibility: {
      level: {}, requireAttunement: false,
      requireIdentification: false, requireMagic: false,
    },
  };
}

/** Turns "Recharge 5-6" or "3/Day" into Foundry's uses/recovery pair. */
function usesFrom(uses) {
  if (!uses) return { spent: 0, recovery: [] };
  if (uses.type === 'recharge') {
    return {
      max: '1',
      spent: 0,
      recovery: [{ period: 'recharge', type: 'recoverAll', formula: String(uses.min) }],
    };
  }
  if (uses.type === 'per') {
    return {
      max: String(uses.count),
      spent: 0,
      recovery: [{ period: uses.period === 'day' ? 'day' : uses.period, type: 'recoverAll' }],
    };
  }
  if (uses.type === 'rest') {
    return { max: '1', spent: 0, recovery: [{ period: 'sr', type: 'recoverAll' }] };
  }
  return { spent: 0, recovery: [] };
}

/** The area a breath weapon or aura covers. */
function templateFor(area) {
  if (!area) return { contiguous: false, stationary: false, units: 'ft' };
  const t = {
    size: String(area.size),
    type: area.shape,
    units: 'ft',
    contiguous: false,
    stationary: false,
  };
  if (area.width) t.width = String(area.width);
  return t;
}

/** A save activity: breath weapons, auras, "must succeed on a DC X save". */
function saveActivity(entry, activation) {
  const act = activityBase(randomId(), activation);
  act.type = 'save';
  act.save = {
    ability: [entry.save.ability],
    dc: { formula: String(entry.save.dc), calculation: 'initial' },
  };
  act.damage = {
    onSave: entry.onSave === 'half' ? 'half' : 'none',
    parts: (entry.damage || []).map(damagePart).filter(Boolean),
  };
  if (entry.area) act.target.template = templateFor(entry.area);
  return act;
}

/** An attack activity. The to-hit is pinned flat so it matches the print. */
function attackActivity(attack, activation) {
  const act = activityBase(randomId(), activation);
  act.type = 'attack';
  act.attack = {
    type: { value: attack.attackKind },
    critical: {},
    flat: true,
    bonus: String(attack.toHit),
    /*
     * No ability on the damage. Every weapon here is stored as 'natural',
     * and on those Foundry otherwise adds max(STR, DEX) to the base damage
     * on its own - so the printed bonus had to be written as the difference,
     * which showed up as "3d10 + -2" and, before that, gave the gnoll's
     * longbow a point too many. 'none' switches that off (measured against
     * a probe item: '' gives +2, 'int' gives +3, 'none' gives none), and
     * the printed damage can simply be written as it stands.
     */
    ability: 'none',
  };
  // The weapon's own base damage is used; extra damage riders go in parts.
  act.damage = {
    parts: attack.damage.slice(1).map(damagePart).filter(Boolean),
    critical: {},
    includeBase: true,
  };
  return act;
}

function itemStats() {
  return Object.assign({}, stats(), {
    createdTime: Date.now(), modifiedTime: Date.now(),
  });
}

function wrapItem(name, type, system, img, effects) {
  return {
    name,
    type,
    system,
    img: img || 'systems/dnd5e/icons/svg/items/feature.svg',
    _id: randomId(),
    effects: effects || [],
    folder: null,
    sort: 0,
    flags: {},
    _stats: itemStats(),
    ownership: { default: 0 },
  };
}

/** A weapon item, for any entry that carries an attack roll. */

/**
 * Hangs the conditions an entry inflicts onto the item that inflicts them.
 *
 * Every activity gets the same references. Which roll carries the condition
 * is not always written down, and one hung on the wrong activity is simply
 * never applied.
 */
function withEffects(entry, activities) {
  const { effects, refs } = effectsFor(entry);
  if (!effects.length) return [];
  for (const activity of Object.values(activities)) {
    activity.effects = (activity.effects || []).concat(refs);
  }
  return effects;
}

function buildWeapon(entry, activation, mods) {
  const attack = entry.attack;
  const activities = {};
  const atk = attackActivity(attack, activation);
  activities[atk._id] = atk;

  if (entry.save) {
    const sv = saveActivity(entry, activation);
    activities[sv._id] = sv;
  }

  const range = { units: 'ft' };
  if (attack.range.reach !== null) range.reach = attack.range.reach;
  if (attack.range.value !== null) range.value = attack.range.value;
  if (attack.range.long !== null) range.long = attack.range.long;

  // The printed damage, as it stands: the activity's ability is 'none',
  // so Foundry adds nothing of its own on top.
  const first = attack.damage[0];
  const base = {
    types: [], custom: { enabled: false }, scaling: { number: 1 },
  };
  if (first) {
    const split = splitFormula(first.formula);
    if (split) {
      base.number = split.number;
      base.denomination = split.denomination;
      base.types = [first.type];
      if (split.bonus !== 0) base.bonus = String(split.bonus);
    }
  }

  const system = {
    description: { value: html(entry.text), chat: '' },
    identified: true,
    equipped: true,
    attunement: 'required',
    attuned: true,
    proficient: 1,
    quantity: 1,
    type: { value: 'natural', baseItem: '' },
    activities,
    range,
    damage: {
      base,
      versatile: { types: [], custom: { enabled: false }, scaling: { number: 1 } },
    },
    uses: usesFrom(entry.uses),
    identifier: '',
    source: source(),
    unidentified: { description: '' },
    container: null,
    weight: { value: 0, units: 'lb' },
    price: { value: 0, denomination: 'gp' },
    rarity: '',
    crew: { value: [] },
    ammunition: {},
    armor: {},
    properties: [],
  };

  if (attack.versatile) {
    const v = splitFormula(attack.versatile);
    if (v) {
      system.damage.versatile = {
        number: v.number,
        denomination: v.denomination,
        types: first ? [first.type] : [],
        custom: { enabled: false },
        scaling: { number: 1 },
      };
      system.properties.push('ver');
    }
  }

  return wrapItem(entry.name, 'weapon', system, null, withEffects(entry, activities));
}

/** "1st", "2nd", "3rd", "4th" … */
function ordinal(n) {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}

function groupLabel(group) {
  if (group.mode === 'atwill') {
    return group.level ? `${ordinal(group.level)} level (at will)` : 'At will';
  }
  if (group.perDay !== null) {
    return `${group.perDay}/day${group.each ? ' each' : ''}`;
  }
  if (group.level === 0) return 'Cantrips (at will)';
  return group.slots === null
    ? `${ordinal(group.level)} level`
    : `${ordinal(group.level)} level (${group.slots} slot${group.slots === 1 ? '' : 's'})`;
}

/**
 * Renders the spell list as Foundry content links.
 *
 * Deliberately no hollow spell items: a stub carries no school, no components
 * and no damage, so it rolls nothing and quietly states the wrong level. The
 * reference export shows exactly that going wrong for two spells whose names
 * contain an apostrophe. A link instead opens the real compendium entry, and
 * dragging it onto the sheet brings the whole spell with it.
 */
function spellListHtml(sc) {
  const parts = [];
  for (const group of sc.groups) {
    if (!group.spells.length) continue;
    const links = group.spells.map((s) => {
      const link = spellLink(s.name);
      return s.note ? `${link} (${s.note})` : link;
    });
    parts.push(`<p><strong>${groupLabel(group)}:</strong> ${links.join(', ')}</p>`);
  }
  if (!parts.length) return '';

  return '<hr><p><em>Aus dem Statblock gelesen. Die Verweise zeigen auf das '
    + 'Kompendium: anklicken zum Nachschlagen, auf das Blatt ziehen, um den '
    + 'Zauber samt Werten zu übernehmen.</em></p>' + parts.join('');
}

/** A feat item, for traits, utility actions and save-only effects. */
function buildFeat(entry, activation, isTrait, spellcasting) {
  const activities = {};
  if (entry.save) {
    const sv = saveActivity(entry, activation);
    activities[sv._id] = sv;
  } else if (!isTrait) {
    const util = activityBase(randomId(), activation);
    util.type = 'utility';
    util.roll = { prompt: false, visible: false };
    activities[util._id] = util;
  }

  const description = html(entry.text)
    + (spellcasting ? spellListHtml(spellcasting) : '');

  const system = {
    description: { value: description, chat: '' },
    activities,
    uses: usesFrom(entry.uses),
    advancement: {},
    identifier: '',
    source: source(),
    crewed: false,
    enchant: {},
    prerequisites: { items: [], repeatable: false },
    properties: isTrait ? ['trait'] : [],
    requirements: '',
    type: { value: '', subtype: '' },
  };

  return wrapItem(entry.name, 'feat', system, null, withEffects(entry, activities));
}

/**
 * Builds every item of a stat block, in sheet order.
 * `activation` tells Foundry which part of a turn the entry belongs to.
 */
function buildItems(sb) {
  const mods = {};
  for (const [key, a] of Object.entries(sb.abilities)) mods[key] = a.mod;

  const groups = [
    ['traits', 'special', true],
    ['actions', 'action', false],
    ['bonusActions', 'bonus', false],
    ['reactions', 'reaction', false],
    ['legendaryActions', 'legendary', false],
    ['lairActions', 'lair', false],
    ['mythicActions', 'legendary', false],
    ['villainActions', 'legendary', false],
  ];

  // Each spellcasting entry keeps its parsed spell list, so the feat it
  // becomes can show the list as compendium links.
  const casting = new Map();
  for (const sc of sb.spellcasting || []) casting.set(sc.name, sc);

  const items = [];
  for (const [field, activation, isTrait] of groups) {
    for (const entry of sb[field] || []) {
      if (!entry.name) continue;
      items.push(
        entry.attack
          ? buildWeapon(entry, activation, mods)
          : buildFeat(entry, activation, isTrait, casting.get(entry.name))
      );
    }
  }
  return items;
}

module.exports = {
  buildItems, buildWeapon, buildFeat, usesFrom, html,
  activityBase, templateFor, wrapItem, withEffects,
};
