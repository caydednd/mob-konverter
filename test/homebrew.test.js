'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseStatblock } = require('../src/parser');
const { convert } = require('../src/convert');

const read = (name) =>
  fs.readFileSync(path.join(__dirname, 'fixtures', 'homebrew', name), 'utf8');

test('damage dice without an average are still read', () => {
  // "Hit: 3d8 + 5 slashing and 2d8 necrotic damage." Printed books give the
  // average, homebrew often does not, and the weapon used to end up with no
  // damage at all.
  const sb = parseStatblock(read('death.txt'));
  const scythe = sb.actions.find((a) => a.name === "Death's Scythe");

  assert.deepEqual(scythe.attack.damage, [
    { formula: '3d8+5', average: null, type: 'slashing' },
    { formula: '2d8', average: null, type: 'necrotic' },
  ]);
});

test('dice in the prose after the damage are not mistaken for it', () => {
  const sb = parseStatblock(read('death.txt'));
  const touch = sb.actions.find((a) => a.name === 'Paralyzing Touch');
  // The text goes on about a saving throw and a minute of paralysis.
  assert.equal(touch.attack.damage.length, 1);
  assert.equal(touch.attack.damage[0].formula, '4d6');
});

test('reach written without its keyword is read', () => {
  // "+17 to hit, 5 ft., one target"
  const sb = parseStatblock(read('simikiel.txt'));
  const sword = sb.actions.find((a) => a.name === 'Sword Attack');
  assert.equal(sword.attack.range.reach, 5);
});

test('a range pair written without its keyword is read', () => {
  // "+17 to hit, 60/120 ft., one target"
  const sb = parseStatblock(read('simikiel.txt'));
  const arrow = sb.actions.find((a) => a.name === "Vengeance's Arrow");
  assert.equal(arrow.attack.range.value, 60);
  assert.equal(arrow.attack.range.long, 120);
  assert.equal(arrow.attack.range.reach, null);
});

test('an action cost counts even without the word Costs', () => {
  const simikiel = parseStatblock(read('simikiel.txt'));
  const death = parseStatblock(read('death.txt'));

  // "(2 Actions)" and "(Costs 2 Actions)" mean the same thing.
  assert.equal(
    simikiel.legendaryActions.find((a) => a.name === 'Slaughter of Sinners').cost, 2
  );
  assert.equal(
    death.legendaryActions.find((a) => a.name === 'Sudden Death').cost, 3
  );
});

test('nonmagical physical damage becomes a bypass, not a flat resistance', () => {
  // Listed plainly, the creature would also shrug off magical weapons.
  // The shape is taken from a real export: the three types in value, "mgc"
  // in bypasses, nothing left over in custom.
  const { actor } = convert(read('death.txt'));
  const dr = actor.system.traits.dr;

  for (const type of ['bludgeoning', 'piercing', 'slashing']) {
    assert.ok(dr.value.includes(type), type + ' fehlt');
  }
  assert.deepEqual(dr.bypasses, ['mgc']);
  assert.equal(dr.custom, '', 'nichts darf im Freitext stranden');
});

test('the clause reads the same written the other way round', () => {
  // "nonmagical bludgeoning, piercing, or slashing damage"
  const { actor } = convert(read('simikiel.txt'));
  const di = actor.system.traits.di;

  assert.ok(di.value.includes('radiant'));
  for (const type of ['bludgeoning', 'piercing', 'slashing']) {
    assert.ok(di.value.includes(type), type + ' fehlt');
  }
  assert.deepEqual(di.bypasses, ['mgc']);
  assert.equal(di.custom, '');
});

test('plain damage types gain no bypass', () => {
  const { actor } = convert(read('death.txt'));
  assert.deepEqual(actor.system.traits.di.value, ['necrotic']);
  assert.deepEqual(actor.system.traits.di.bypasses, []);
});

test('telepathy lands in its own field, not in the free text', () => {
  const { actor } = convert(read('simikiel.txt'));
  const languages = actor.system.traits.languages;

  assert.equal(languages.communication.telepathy.value, 120);
  assert.ok(!/telepathy/i.test(languages.custom), languages.custom);
});

test('languages after "understands" are kept', () => {
  // "Languages understands Abyssal, Celestial, Common, and Infernal"
  const { actor } = convert(read('death.txt'));
  assert.deepEqual(actor.system.traits.languages.value,
    ['abyssal', 'celestial', 'common', 'infernal']);
});

test('full ability names and a typo still reach the right saving throws', () => {
  // "Saving Throws Constituion +17, Dexterity +17, Strength +17"
  const sb = parseStatblock(read('simikiel.txt'));
  assert.equal(sb.saves.con, 17);
  assert.equal(sb.saves.dex, 17);
  assert.equal(sb.saves.str, 17);
});

test('a second distance never overwrites the walking speed', () => {
  // "Speed 150 ft., 300 ft., flying" — the mode comes after the distance, and
  // 300 must not be read as a second walking speed on the way to the fly field.
  const sb = parseStatblock(read('simikiel.txt'));
  assert.equal(sb.speed.walk, 150);
  assert.equal(sb.speed.fly, 300);
});

test('hit points without a formula are accepted', () => {
  const sb = parseStatblock(read('death.txt'));
  assert.equal(sb.hp.average, 666);
  assert.equal(sb.hp.formula, '');
});

test('all nine spell levels of an 18th-level caster are read', () => {
  const sb = parseStatblock(read('death.txt'));
  const casting = sb.spellcasting[0];

  assert.equal(casting.casterLevel, 18);
  assert.equal(casting.dc, 21);
  assert.equal(casting.attack, 13);
  for (let level = 1; level <= 9; level++) {
    assert.ok(casting.groups.some((g) => g.level === level), 'Grad ' + level + ' fehlt');
  }
  const ninth = casting.groups.find((g) => g.level === 9);
  assert.deepEqual(ninth.spells.map((s) => s.name), ['Time Ravage']);
});

test('an innate list with "1/day" and "3/day each" is read', () => {
  const sb = parseStatblock(read('avarice-seraph.txt'));
  const casting = sb.spellcasting[0];

  assert.equal(casting.innate, true);
  assert.equal(casting.dc, 18);
  assert.ok(casting.groups.some((g) => g.perDay === 3 && g.each));
  assert.ok(casting.groups.some((g) => g.perDay === 1));
  // A note in brackets stays beside the name instead of inside it.
  const atwill = casting.groups.find((g) => g.mode === 'atwill');
  const invis = atwill.spells.find((s) => /invisibility/i.test(s.name));
  assert.equal(invis.name, 'invisibility');
  assert.equal(invis.note, 'self only');
});

test('all three homebrew blocks leave nothing unexplained', () => {
  for (const name of ['simikiel.txt', 'avarice-seraph.txt', 'death.txt']) {
    const sb = parseStatblock(read(name));
    assert.deepEqual(sb.unparsed, [], name + ': ' + sb.unparsed.join(' | '));
  }
});

test('a spell attack without a printed bonus rolls its dice plain', () => {
  /*
   * "Paralyzing Touch. Melee Spell Attack: +13 to hit ... Hit: 14 (4d6) cold"
   *
   * The printed damage carries no bonus, so the sheet must roll a plain 4d6.
   * This once needed a bonus of -5 to cancel what dnd5e added on its own
   * (Death has DEX 20), which it did whether or not the text said "Spell
   * Attack". With the activity's ability set to 'none' nothing is added and
   * nothing has to be taken off.
   */
  const { actor } = convert(read('death.txt'));
  const touch = actor.items.find((i) => i.name === 'Paralyzing Touch');

  assert.ok(!touch.system.damage.base.bonus, String(touch.system.damage.base.bonus));
});

test('a printed melee bonus reaches the sheet unchanged', () => {
  // "Hit: 3d8 + 5 slashing" - the +5 is written, not worked out.
  const { actor } = convert(read('death.txt'));
  const scythe = actor.items.find((i) => i.name === "Death's Scythe");

  assert.equal(scythe.system.damage.base.bonus, '5');
});

/* --- Bewegung, Modus hinter der Entfernung ------------------------------- */

/** Parses just a header with the given speed line. */
const speedOf = (line) => parseStatblock(
  'Probe\nMedium humanoid, neutral\n\nArmor Class 10\nHit Points 10 (2d8)\n'
  + line + '\n\nChallenge 1 (200 XP)\n'
).speed;

test('a mode named after the distance still reaches its field', () => {
  // "Speed 150 ft., 300 ft., flying" — the comma even splits the two apart,
  // so the flying speed used to sit in the note field where nothing uses it.
  const s = speedOf('Speed 150 ft., 300 ft., flying');
  assert.equal(s.walk, 150);
  assert.equal(s.fly, 300);
  assert.equal(s.special, '');
});

test('the same without a comma is read too', () => {
  const s = speedOf('Speed 40 ft., 60 ft. swimming');
  assert.equal(s.walk, 40);
  assert.equal(s.swim, 60);
  assert.equal(s.special, '');
});

test('two reversed entries do not take each other\'s mode', () => {
  const s = speedOf('Speed 30 ft., 60 ft., flying, 30 ft., swimming');
  assert.equal(s.walk, 30);
  assert.equal(s.fly, 60);
  assert.equal(s.swim, 30);
});

test('a distance with a condition is still only a note', () => {
  // "60 ft. in spider form" names no mode, and guessing one would invent a
  // flying speed the creature does not have.
  const s = speedOf('Speed 25 ft., 60 ft. in spider form');
  assert.equal(s.walk, 25);
  assert.equal(s.fly, 0);
  assert.equal(s.swim, 0);
  assert.match(s.special, /spider form/);
});

test('the ordinary spelling is untouched', () => {
  const s = speedOf('Speed 30 ft., fly 40 ft. (hover)');
  assert.equal(s.walk, 30);
  assert.equal(s.fly, 40);
  assert.equal(s.hover, true);
  assert.equal(s.special, '');
});
