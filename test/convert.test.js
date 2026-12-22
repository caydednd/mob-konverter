'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { convert } = require('../src/convert');

const fixture = (f) =>
  fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const reference = (f) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, 'reference', f), 'utf8'));

/** Collects the shape of an object: every key path, ignoring values. */
function shape(obj, prefix = '', depth = 0) {
  if (depth > 4 || obj === null || typeof obj !== 'object') return [];
  if (Array.isArray(obj)) return [];
  const keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    keys.push(p);
    keys.push(...shape(v, p, depth + 1));
  }
  return keys;
}

test('actor carries the same system fields Foundry exports', () => {
  const { actor } = convert(fixture('goblin-boss.txt'));
  const ref = reference('giant-owl.json');

  const ours = new Set(shape(actor.system));
  const missing = shape(ref.system).filter((k) => !ours.has(k));

  assert.deepEqual(missing, [], `fehlende Felder: ${missing.join(', ')}`);
  assert.equal(actor.type, 'npc');
  assert.equal(actor.ownership.default, 0);
  assert.equal(actor._stats.systemVersion, '5.3.3');
  assert.equal(actor.system.source.rules, '2024');
});

test('Goblin Boss maps to the right actor values', () => {
  const { actor } = convert(fixture('goblin-boss.txt'));
  const s = actor.system;

  assert.equal(actor.name, 'Goblin Boss');
  assert.equal(s.traits.size, 'sm');
  assert.equal(actor.prototypeToken.width, 1);
  assert.equal(s.details.type.value, 'humanoid');
  assert.equal(s.details.type.subtype, 'goblinoid');
  assert.equal(s.details.cr, 1);
  assert.equal(s.attributes.ac.calc, 'flat');
  assert.equal(s.attributes.ac.flat, 17);
  assert.equal(s.attributes.hp.max, 21);
  assert.equal(s.attributes.hp.formula, '6d6');
  assert.equal(s.attributes.movement.walk, '30');
  assert.equal(s.attributes.senses.ranges.darkvision, 60);
  assert.equal(s.abilities.dex.value, 14);
  assert.deepEqual(s.traits.languages.value, ['common', 'goblin']);

  // Stealth +6 with DEX +2 and PB 2 is expertise, not plain proficiency.
  assert.equal(s.skills.ste.value, 2);
  assert.equal(s.skills.ste.bonuses.check, '');
  assert.equal(s.skills.prc.value, 0);
});

test('attacks become weapon items with a pinned to-hit', () => {
  const { actor } = convert(fixture('goblin-boss.txt'));
  const scimitar = actor.items.find((i) => i.name === 'Scimitar');

  assert.equal(scimitar.type, 'weapon');
  assert.equal(scimitar.system.range.reach, 5);
  assert.equal(scimitar.system.damage.base.number, 1);
  assert.equal(scimitar.system.damage.base.denomination, 6);
  assert.deepEqual(scimitar.system.damage.base.types, ['slashing']);
  // The printed +2 is stored as it stands: the activity's ability is 'none',
  // so Foundry adds nothing on top of it.
  assert.equal(scimitar.system.damage.base.bonus, '2');

  const activities = Object.values(scimitar.system.activities);
  assert.equal(activities.length, 1);
  assert.equal(activities[0].type, 'attack');
  assert.equal(activities[0].attack.flat, true);
  assert.equal(activities[0].attack.bonus, '4');
  assert.equal(activities[0].attack.type.value, 'melee');
  assert.equal(activities[0].attack.ability, 'none');
  assert.equal(activities[0].activation.type, 'action');
});

test('traits, reactions and multiattack become feat items', () => {
  const { actor } = convert(fixture('goblin-boss.txt'));

  const nimble = actor.items.find((i) => i.name === 'Nimble Escape');
  assert.equal(nimble.type, 'feat');
  assert.deepEqual(nimble.system.properties, ['trait']);
  assert.deepEqual(nimble.system.activities, {});

  const multi = actor.items.find((i) => i.name === 'Multiattack');
  assert.equal(multi.type, 'feat');
  assert.equal(Object.values(multi.system.activities)[0].type, 'utility');

  const redirect = actor.items.find((i) => i.name === 'Redirect Attack');
  assert.equal(
    Object.values(redirect.system.activities)[0].activation.type, 'reaction'
  );
});

test('breath weapon becomes a save activity with area and recharge', () => {
  const { actor } = convert(fixture('young-dragon.txt'));
  const breath = actor.items.find((i) => i.name === 'Fire Breath');

  assert.equal(breath.type, 'feat');
  const act = Object.values(breath.system.activities)[0];
  assert.equal(act.type, 'save');
  assert.deepEqual(act.save.ability, ['dex']);
  assert.equal(act.save.dc.formula, '17');
  assert.equal(act.save.dc.calculation, 'initial');
  assert.equal(act.damage.onSave, 'half');
  assert.equal(act.damage.parts.length, 1);
  assert.equal(act.damage.parts[0].number, 16);
  assert.equal(act.damage.parts[0].denomination, 6);
  assert.deepEqual(act.damage.parts[0].types, ['fire']);
  assert.equal(act.target.template.type, 'cone');
  assert.equal(act.target.template.size, '30');

  assert.equal(breath.system.uses.max, '1');
  assert.equal(breath.system.uses.recovery[0].period, 'recharge');
  assert.equal(breath.system.uses.recovery[0].formula, '5');
});

test('extra damage riders land in the activity parts', () => {
  const { actor } = convert(fixture('young-dragon.txt'));
  const bite = actor.items.find((i) => i.name === 'Bite');

  // 2d10 + 6 piercing, written exactly as printed.
  assert.equal(bite.system.damage.base.number, 2);
  assert.equal(bite.system.damage.base.denomination, 10);
  assert.equal(bite.system.damage.base.bonus, '6');

  const act = Object.values(bite.system.activities)[0];
  assert.equal(act.damage.includeBase, true);
  assert.equal(act.damage.parts.length, 1);
  assert.deepEqual(act.damage.parts[0].types, ['fire']);
  assert.equal(act.damage.parts[0].number, 1);
  assert.equal(act.damage.parts[0].denomination, 6);
});

test('saving throws become proficiency flags', () => {
  const { actor } = convert(fixture('young-dragon.txt'));
  const s = actor.system;

  // CON +9 with CON 21 (+5) and PB 4 is exactly proficient.
  assert.equal(s.abilities.con.proficient, 1);
  assert.equal(s.abilities.con.bonuses.save, '');
  // STR has no listed save.
  assert.equal(s.abilities.str.proficient, 0);
  assert.equal(s.resources.legres.max, 0);
});

test('every document id looks like a Foundry id', () => {
  const { actor } = convert(fixture('young-dragon.txt'));
  for (const item of actor.items) {
    assert.match(item._id, /^[A-Za-z0-9]{16}$/);
    for (const id of Object.keys(item.system.activities)) {
      assert.match(id, /^[A-Za-z0-9]{16}$/);
    }
  }
});

test('the printed damage bonus is written as it stands, whatever the abilities', () => {
  /*
   * This used to be the hardest part of the whole converter. Every weapon is
   * stored as 'natural', and on those Foundry adds max(STR, DEX) to the base
   * damage by itself, so the printed bonus had to be written as a difference.
   * One probe could not tell the rules apart (STR +0 / DEX +5 gives 5 either
   * way), and the gnoll's longbow was a point too high for a while.
   *
   * Setting the activity's ability to 'none' ends that: nothing is added, and
   * the two creatures below, with opposite abilities, now simply carry what
   * their stat block prints.
   */
  const { convert } = require('../src/convert');

  // A nimble creature: DEX is the higher value.
  const nimble = convert(
    'Nimble Thing\nMedium beast, unaligned\nAC 12\nHP 10 (2d8)\nSpeed 30 ft.\n' +
    'STR DEX CON INT WIS CHA\n10 (+0) 18 (+4) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\n' +
    'Challenge 1 (200 XP)\nActions\n' +
    'Blade. Melee Weapon Attack: +6 to hit, reach 5 ft., one target. Hit: 7 (1d8 + 4) slashing damage.\n'
  ).actor;
  const blade = nimble.items.find((i) => i.name === 'Blade');
  assert.equal(blade.system.damage.base.bonus, '4');

  // A brute whose printed damage exceeds what either ability explains.
  const brute = convert(
    'Odd Brute\nLarge giant, unaligned\nAC 15\nHP 40 (5d10)\nSpeed 30 ft.\n' +
    'STR DEX CON INT WIS CHA\n16 (+3) 10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\n' +
    'Challenge 3 (700 XP)\nActions\n' +
    'Club. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 12 (2d8 + 5) bludgeoning damage.\n'
  ).actor;
  const club = brute.items.find((i) => i.name === 'Club');
  assert.equal(club.system.damage.base.bonus, '5');
});

test('every global bonus field Foundry offers is present and empty', () => {
  const { actor } = convert(fixture('goblin-boss.txt'));
  const b = actor.system.bonuses;

  for (const key of ['mwak', 'rwak', 'msak', 'rsak']) {
    assert.equal(b[key].attack, '', `${key}.attack`);
    assert.equal(b[key].damage, '', `${key}.damage`);
  }
  assert.equal(b.abilities.check, '');
  assert.equal(b.abilities.save, '');
  assert.equal(b.abilities.skill, '');
  assert.equal(b.spell.dc, '');
});

test('the actor carries no stray dnd5e flags, like real exports', () => {
  const { actor } = convert(fixture('goblin-boss.txt'));
  assert.deepEqual(actor.flags, {});

  for (const name of ['tarrasque-full', 'giant-owl', 'campestri', 'amidor']) {
    const ref = reference(`${name}.json`);
    assert.equal(ref.flags.dnd5e, undefined, `${name} führt dnd5e-Flags`);
  }
});

test('named traits set the matching sheet flags and stay readable as items', () => {
  const { actor } = convert(
    'Veteran Champion\nMedium humanoid (human), lawful neutral\n' +
    'Armor Class 18 (plate)\nHit Points 58 (9d8 + 18)\nSpeed 30 ft.\n' +
    'STR DEX CON INT WIS CHA\n16 (+3) 13 (+1) 14 (+2) 10 (+0) 11 (+0) 10 (+0)\n' +
    'Challenge 3 (700 XP)\n' +
    'Improved Critical. The champion scores a critical hit on a roll of 19 or 20.\n' +
    'Remarkable Athlete. The champion adds half its proficiency bonus.\n' +
    'Alert. The champion is proficient in Initiative rolls.\n' +
    'Actions\n' +
    'Longsword. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 7 (1d8 + 3) slashing damage.\n'
  );

  assert.deepEqual(actor.flags.dnd5e, {
    weaponCriticalThreshold: 19,
    remarkableAthlete: true,
    initiativeAlert: true,
  });

  // The wording must survive as an item, not be replaced by the flag.
  const names = actor.items.map((i) => i.name);
  assert.ok(names.includes('Improved Critical'));
  assert.ok(names.includes('Remarkable Athlete'));
  assert.ok(names.includes('Alert'));
});

test('flag names match the export in which every option was switched on', () => {
  const ref = reference('orc-all-options.json');
  const { TRAIT_FLAGS } = require('../src/flags');

  const known = Object.keys(ref.flags.dnd5e);
  for (const [, flag] of TRAIT_FLAGS) {
    assert.ok(known.includes(flag), `${flag} gibt es im Blatt nicht`);
  }
  for (const key of ['weaponCriticalThreshold', 'spellCriticalThreshold']) {
    assert.ok(known.includes(key), `${key} gibt es im Blatt nicht`);
  }
});

test('a boss with legendary actions counts as an important NPC', () => {
  const boss = convert(
    'Dread Lich\nMedium undead, neutral evil\nArmor Class 17\n' +
    'Hit Points 135 (18d8 + 54)\nSpeed 30 ft.\n' +
    'STR DEX CON INT WIS CHA\n11 (+0) 16 (+3) 16 (+3) 20 (+5) 14 (+2) 16 (+3)\n' +
    'Challenge 12 (8,400 XP)\n' +
    'Legendary Resistance (3/Day). If the lich fails a saving throw, it can choose to succeed instead.\n' +
    'Actions\n' +
    'Paralyzing Touch. Melee Spell Attack: +12 to hit, reach 5 ft., one target. Hit: 10 (3d6) cold damage.\n' +
    'Legendary Actions\n' +
    'The lich can take 3 legendary actions.\n' +
    'Cantrip. The lich casts a cantrip.\n'
  ).actor;

  assert.equal(boss.system.traits.important, true);
  assert.equal(boss.system.resources.legres.max, 3);
  assert.equal(boss.system.resources.legact.max, 3);

  const cantrip = boss.items.find((i) => i.name === 'Cantrip');
  assert.equal(
    Object.values(cantrip.system.activities)[0].activation.type, 'legendary'
  );

  // An ordinary creature stays unimportant.
  const plain = convert(fixture('goblin-boss.txt')).actor;
  assert.equal(plain.system.traits.important, false);
  assert.deepEqual(plain.flags, {});
});

test('a weapon that does both keeps its reach and its range', () => {
  /*
   * The 2024 books put both on one line: "Melee or Ranged Attack Roll: +6,
   * reach 5 ft. or range 120 ft." Only the first distance used to be read,
   * so the mage's Arcane Burst lost its 120 feet. Found by holding the
   * converted mage against dnd5e's own Mage, field by field.
   */
  const { actor } = convert(
    'Probe Mage\nMedium humanoid, neutral\nAC 12\nHP 40 (9d8)\nSpeed 30 ft.\n'
    + 'STR DEX CON INT WIS CHA\n9 (-1) 14 (+2) 11 (+0) 17 (+3) 12 (+1) 11 (+0)\n'
    + 'Challenge 6 (2,300 XP)\nActions\n'
    + 'Arcane Burst. Melee or Ranged Attack Roll: +6, reach 5 ft. or range '
    + '120 ft. Hit: 16 (3d10) Force damage.\n'
  );

  const burst = actor.items.find((i) => i.name === 'Arcane Burst');
  assert.equal(burst.system.range.reach, 5);
  assert.equal(burst.system.range.value, 120);
});

test('one distance alone still lands in the right field', () => {
  // The change above reads every distance, so check it did not start
  // filling both fields from a single one.
  const nur = convert(
    'Probe Beast\nMedium beast, unaligned\nAC 12\nHP 10 (2d8)\nSpeed 30 ft.\n'
    + 'STR DEX CON INT WIS CHA\n10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\n'
    + 'Challenge 1 (200 XP)\nActions\n'
    + 'Bite. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. '
    + 'Hit: 4 (1d6 + 1) piercing damage.\n'
  ).actor;
  const bite = nur.items.find((i) => i.name === 'Bite');
  assert.equal(bite.system.range.reach, 5);
  assert.ok(!bite.system.range.value, String(bite.system.range.value));
});
