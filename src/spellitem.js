'use strict';

const { randomId, damagePart } = require('./foundry');
const { activityBase, wrapItem, html } = require('./items');

/*
 * A spell item for dnd5e, built from what parseSpell read.
 *
 * The shape is the one the system's own compendium uses, read off Fireball,
 * Fire Bolt, Magic Missile, Cure Wounds and Bless rather than assumed. Two
 * details are easy to get wrong and were checked:
 *
 * - The area belongs on the item, not on the activity. Fireball keeps its
 *   20-foot sphere in system.target.template; the activity's own template is
 *   left empty.
 * - A spell stores no save DC. The DC is the caster's, so dnd5e writes
 *   calculation: "spellcasting" and leaves the formula blank. Writing a number
 *   there would freeze the DC of whoever happened to print the stat block.
 */

const SPELL_IMG = 'systems/dnd5e/icons/svg/items/spell.svg';

/** The property list dnd5e keeps, assembled from what the block printed. */
function propertiesOf(spell) {
  const out = [];
  if (spell.components.vocal) out.push('vocal');
  if (spell.components.somatic) out.push('somatic');
  if (spell.components.material) out.push('material');
  if (spell.concentration) out.push('concentration');
  if (spell.ritual) out.push('ritual');
  return out;
}

/** Where the spell reaches, in the two fields dnd5e splits it across. */
function rangeOf(spell) {
  const range = { units: spell.range.units || 'self', special: spell.range.special || '' };
  if (spell.range.value !== null) range.value = String(spell.range.value);
  return range;
}

/** The target: an area if the spell shapes one, otherwise a creature count. */
function targetOf(spell) {
  const template = { contiguous: false, stationary: false, units: 'ft' };
  const affects = { choice: false };

  if (spell.area) {
    template.type = spell.area.type;
    template.size = String(spell.area.size);
  } else if (spell.attack || spell.healing) {
    affects.type = 'creature';
    affects.count = '1';
    affects.special = '';
  }
  return { template, affects };
}

function damageParts(spell) {
  return spell.damage.map(damagePart).filter(Boolean);
}

/**
 * The one activity a spell gets, chosen by what the spell actually does.
 *
 * Order matters: a spell that both rolls to hit and deals damage is an attack,
 * not a damage activity, and one that calls for a save is a save activity even
 * when it also names dice.
 */
function activityFor(spell) {
  const base = activityBase(randomId(), spell.activation.type || 'action');
  base.activation.value = spell.activation.value || 1;
  if (spell.activation.condition) base.activation.condition = spell.activation.condition;
  base.duration.concentration = spell.concentration;

  const parts = damageParts(spell);

  if (spell.attack) {
    base.type = 'attack';
    base.attack = {
      ability: '',
      bonus: '',
      critical: { threshold: null },
      flat: false,
      type: { value: spell.attack.kind, classification: 'spell' },
    };
    base.damage = { critical: { bonus: '' }, includeBase: true, parts };
    return base;
  }

  if (spell.save) {
    base.type = 'save';
    base.save = {
      ability: [spell.save.ability],
      dc: { calculation: 'spellcasting', formula: '' },
    };
    base.damage = { onSave: spell.onSave || 'none', parts };
    return base;
  }

  if (spell.healing) {
    base.type = 'heal';
    const part = damagePart({ formula: spell.healing.formula, type: 'healing' });
    base.healing = Object.assign(
      { number: 1, denomination: 8, types: ['healing'], custom: { enabled: false },
        scaling: { mode: 'whole', number: 1 } },
      part || {}
    );
    base.healing.types = ['healing'];
    return base;
  }

  if (parts.length) {
    base.type = 'damage';
    base.damage = { critical: { allow: false }, parts };
    return base;
  }

  base.type = 'utility';
  return base;
}

/** The description, with the higher-level paragraph kept as its own block. */
function descriptionHtml(spell) {
  let text = html(spell.description);
  if (spell.higherLevels) {
    text += '<p><strong>Auf höheren Graden.</strong> '
      + html(spell.higherLevels).replace(/^<p>|<\/p>$/g, '') + '</p>';
  }
  return text;
}

function buildSpell(spell) {
  const activity = activityFor(spell);
  const system = {
    description: { value: descriptionHtml(spell), chat: '' },
    level: spell.level === null ? 1 : spell.level,
    school: spell.school || '',
    properties: propertiesOf(spell),
    materials: {
      value: spell.components.materials || '',
      consumed: false,
      cost: 0,
      supply: 0,
    },
    preparation: { mode: 'prepared', prepared: false },
    activation: {
      type: spell.activation.type || 'action',
      value: spell.activation.value || 1,
      condition: spell.activation.condition || '',
    },
    duration: {
      value: spell.duration.value === null ? '' : String(spell.duration.value),
      units: spell.duration.units || 'inst',
    },
    range: rangeOf(spell),
    target: targetOf(spell),
    activities: { [activity._id]: activity },
    identifier: '',
    sourceClass: '',
    method: 'spell',
  };
  return wrapItem(spell.name || 'Unbenannter Zauber', 'spell', system, SPELL_IMG);
}

module.exports = { buildSpell };
