'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseStatblock } = require('../src/parser');

const load = (f) =>
  parseStatblock(fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8'));

test('2014 format: Goblin Boss', () => {
  const o = load('goblin-boss.txt');
  assert.equal(o.name, 'Goblin Boss');
  assert.equal(o.size, 'sm');
  assert.equal(o.type, 'humanoid');
  assert.equal(o.subtype, 'goblinoid');
  assert.equal(o.ac.value, 17);
  assert.equal(o.hp.average, 21);
  assert.equal(o.hp.formula, '6d6');
  assert.equal(o.speed.walk, 30);
  assert.equal(o.abilities.dex.score, 14);
  assert.equal(o.abilities.wis.mod, -1);
  assert.equal(o.skills.ste, 6);
  assert.equal(o.senses.darkvision, 60);
  assert.deepEqual(o.languages.value, ['common', 'goblin']);
  assert.equal(o.cr, 1);
  assert.equal(o.pb, 2);
  assert.equal(o.traits.length, 1);
  assert.equal(o.actions.length, 3);
  assert.equal(o.reactions.length, 1);
  assert.deepEqual(o.unparsed, []);

  const scimitar = o.actions.find((a) => a.name === 'Scimitar');
  assert.equal(scimitar.attack.toHit, 4);
  assert.equal(scimitar.attack.actionType, 'mwak');
  assert.equal(scimitar.attack.range.reach, 5);
  assert.deepEqual(scimitar.attack.damage, [
    { formula: '1d6+2', average: 5, type: 'slashing' },
  ]);

  const javelin = o.actions.find((a) => a.name === 'Javelin');
  assert.equal(javelin.attack.orRanged, true);
  assert.equal(javelin.attack.range.value, 30);
  assert.equal(javelin.attack.range.long, 120);
});

test('2014 format: multi-part damage, recharge and area', () => {
  const o = load('young-dragon.txt');
  assert.equal(o.cr, 10);
  assert.equal(o.pb, 4);
  assert.equal(o.hp.formula, '17d10+85');
  assert.equal(o.speed.fly, 80);
  assert.equal(o.speed.climb, 40);
  assert.deepEqual(o.saves, { dex: 4, con: 9, wis: 4, cha: 8 });
  assert.deepEqual(o.damageImmunities.value, ['fire']);
  assert.equal(o.senses.blindsight, 30);

  const bite = o.actions.find((a) => a.name === 'Bite');
  assert.equal(bite.attack.damage.length, 2);
  assert.equal(bite.attack.damage[1].type, 'fire');
  assert.equal(bite.attack.damage[1].formula, '1d6');

  const breath = o.actions.find((a) => a.name === 'Fire Breath');
  assert.deepEqual(breath.uses, { type: 'recharge', min: 5, max: 6 });
  assert.deepEqual(breath.save, { dc: 17, ability: 'dex' });
  assert.equal(breath.onSave, 'half');
  assert.equal(breath.area.shape, 'cone');
  assert.equal(breath.area.size, 30);
  assert.deepEqual(breath.damage, [
    { formula: '16d6', average: 56, type: 'fire' },
  ]);
  assert.deepEqual(o.unparsed, []);
});

test('2024 format: Goblin Warrior', () => {
  const o = load('goblin-warrior-2024.txt');
  assert.equal(o.type, 'fey');
  assert.equal(o.ac.value, 15);
  assert.equal(o.initiative, 2);
  assert.equal(o.cr, 0.25);
  assert.equal(o.xp, 50);
  assert.equal(o.pb, 2);
  assert.equal(o.abilities.dex.score, 15);
  assert.equal(o.senses.darkvision, 60);
  assert.equal(o.senses.passivePerception, 9);
  assert.equal(o.bonusActions.length, 1);
  assert.deepEqual(o.unparsed, []);

  const scimitar = o.actions.find((a) => a.name === 'Scimitar');
  assert.equal(scimitar.attack.toHit, 4);
  assert.deepEqual(scimitar.attack.damage, [
    { formula: '1d6+2', average: 5, type: 'slashing' },
  ]);
});

test('proficiency bonus is derived from CR when not given', () => {
  const o = parseStatblock(
    'Test Thing\nMedium beast, unaligned\nAC 12\nHP 10 (2d8)\nSpeed 30 ft.\n' +
    'STR DEX CON INT WIS CHA\n10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\n' +
    'Challenge 9 (5,000 XP)\n'
  );
  assert.equal(o.cr, 9);
  assert.equal(o.pb, 4);
  assert.equal(o.xp, 5000);
});

test('a line that fits nowhere is reported, never silently dropped', () => {
  const o = parseStatblock(
    'Broken Orc\nMedium humanoid (orc), chaotic evil\nAC 13\nHP 15 (2d8 + 6)\n' +
    'Speed 30 ft.\nSTR DEX CON INT WIS CHA\n' +
    '16 (+3) 12 (+1) 16 (+3) 7 (-2) 11 (+0) 10 (+0)\nChallenge 1/2 (100 XP)\n' +
    'eine zeile die nirgends hingehoert\n' +
    'Aggressive. As a bonus action, the orc can move toward a hostile creature.\n'
  );

  assert.deepEqual(o.unparsed, ['eine zeile die nirgends hingehoert']);
  assert.equal(o.traits.length, 1);
  assert.equal(o.traits[0].name, 'Aggressive');
});

test('an unusual speed entry never overwrites the walking speed', () => {
  const o = parseStatblock(
    'Shifter\nLarge monstrosity, unaligned\nAC 15\nHP 20 (3d10)\n' +
    'Speed 30 ft., climb 20 ft., 60 ft. in spider form, swim 40 ft.\n' +
    'STR DEX CON INT WIS CHA\n' +
    '10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\nChallenge 1 (200 XP)\n'
  );

  assert.equal(o.speed.walk, 30);
  assert.equal(o.speed.climb, 20);
  assert.equal(o.speed.swim, 40);
  assert.equal(o.speed.special, '60 ft. in spider form');
});

test('hover is read without disturbing the flying speed', () => {
  const o = parseStatblock(
    'Floater\nMedium aberration, unaligned\nAC 12\nHP 10 (2d8)\n' +
    'Speed 0 ft., fly 40 ft. (hover)\nSTR DEX CON INT WIS CHA\n' +
    '10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0) 10 (+0)\nChallenge 1 (200 XP)\n'
  );

  assert.equal(o.speed.fly, 40);
  assert.equal(o.speed.hover, true);
  assert.equal(o.speed.special, '');
});

test('all six abilities on one line are read, not just the first', () => {
  // Homebrew and text copied out of PDFs often sets the whole block on one
  // line. Reading only the first pair left five abilities silently at ten.
  const sb = parseStatblock([
    'Hexe', 'Medium humanoid, neutral evil',
    'Armor Class 13', 'Hit Points 45 (7d8 + 14)', 'Speed 30 ft.',
    'STR 10 (+0) DEX 16 (+3) CON 14 (+2) INT 14 (+2) WIS 17 (+3) CHA 12 (+1)',
    'Challenge 5 (1,800 XP)',
  ].join('\n'));

  assert.equal(sb.abilities.str.score, 10);
  assert.equal(sb.abilities.dex.score, 16);
  assert.equal(sb.abilities.con.score, 14);
  assert.equal(sb.abilities.int.score, 14);
  assert.equal(sb.abilities.wis.score, 17);
  assert.equal(sb.abilities.cha.score, 12);
  assert.equal(sb.abilities.wis.mod, 3);
});

test('a one-per-line ability block still works', () => {
  const sb = parseStatblock([
    'Wache', 'Medium humanoid, neutral',
    'Armor Class 16', 'Hit Points 11 (2d8 + 2)', 'Speed 30 ft.',
    'STR 13 (+1)', 'DEX 12 (+1)', 'CON 12 (+1)',
    'INT 10 (+0)', 'WIS 11 (+0)', 'CHA 10 (+0)',
    'Challenge 1/8 (25 XP)',
  ].join('\n'));

  assert.equal(sb.abilities.str.score, 13);
  assert.equal(sb.abilities.cha.score, 10);
});

test('a missing modifier is worked out from the score', () => {
  const sb = parseStatblock([
    'Ork', 'Medium humanoid, chaotic evil',
    'Armor Class 13', 'Hit Points 15 (2d8 + 6)', 'Speed 30 ft.',
    'STR 16 DEX 12 CON 16 INT 7 WIS 11 CHA 10',
    'Challenge 1/2 (100 XP)',
  ].join('\n'));

  assert.equal(sb.abilities.str.mod, 3);
  assert.equal(sb.abilities.int.mod, -2);
});
