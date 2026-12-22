'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { makeWorld, makeSpell, Pack } = require('./foundry/stub');

const MACRO = fs.readFileSync(
  path.join(__dirname, '..', 'foundry', 'zauber-nachladen.js'), 'utf8'
);
const actorJson = (name) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'out', name), 'utf8'));

/** Runs the macro against a stubbed world and waits for it to settle. */
async function run(world) {
  const context = vm.createContext(world.globals);
  vm.runInContext(MACRO, context);
  // The macro is an async function called immediately; let it finish.
  for (let i = 0; i < 50; i++) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
}

const srd = () => new Pack('dnd5e.spells24', [
  makeSpell('a', 'Fire Bolt', 0), makeSpell('b', 'Light', 0),
  makeSpell('c', 'Mage Hand', 0), makeSpell('d', 'Prestidigitation', 0),
  makeSpell('e', 'Detect Magic', 1), makeSpell('f', 'Mage Armor', 1),
  makeSpell('g', 'Magic Missile', 1), makeSpell('h', 'Shield', 1),
  makeSpell('i', 'Misty Step', 2), makeSpell('j', 'Suggestion', 2),
  makeSpell('k', 'Counterspell', 3), makeSpell('l', 'Fireball', 3),
  makeSpell('m', 'Fly', 3), makeSpell('n', 'Greater Invisibility', 4),
  makeSpell('o', 'Ice Storm', 4), makeSpell('p', 'Cone of Cold', 5),
  makeSpell('q', 'Dancing Lights', 0), makeSpell('r', 'Darkness', 2),
  makeSpell('s', 'Faerie Fire', 1),
]);

test('the flag is read without getFlag, which Foundry refuses', async () => {
  // The stub throws from getFlag exactly as Foundry did for a scope that is
  // not an active package. Reaching the spells at all proves the macro no
  // longer takes that route.
  const world = makeWorld({ actorData: actorJson('Mage.json'), packs: [srd()] });
  await run(world);

  assert.equal(world.created.length, 16, world.notices.map((n) => n[1]).join(' | '));
});

test('cantrips are always prepared, levelled spells merely prepared', async () => {
  const world = makeWorld({ actorData: actorJson('Mage.json'), packs: [srd()] });
  await run(world);

  const fireBolt = world.created.find((s) => s.name === 'Fire Bolt');
  const fireball = world.created.find((s) => s.name === 'Fireball');

  assert.equal(fireBolt.system.prepared, 2);
  assert.equal(fireBolt.system.method, 'spell');
  assert.equal(fireball.system.prepared, 1);
});

test('spells carry no id of their own, so Foundry gives them a fresh one', async () => {
  const world = makeWorld({ actorData: actorJson('Mage.json'), packs: [srd()] });
  await run(world);

  for (const spell of world.created) {
    assert.equal(spell._id, undefined, spell.name);
  }
});

test('an innate list is marked innate and keeps its per-day uses', async () => {
  const world = makeWorld({ actorData: actorJson('Drow.json'), packs: [srd()] });
  await run(world);

  const darkness = world.created.find((s) => s.name === 'Darkness');
  assert.equal(darkness.system.method, 'innate');
  assert.equal(darkness.system.uses.max, '1');
  // Compared field by field: objects built inside the vm have their own
  // prototypes, so a deep comparison against a plain literal never matches.
  assert.equal(darkness.system.uses.recovery.length, 1);
  assert.equal(darkness.system.uses.recovery[0].period, 'lr');
  assert.equal(darkness.system.uses.recovery[0].type, 'recoverAll');

  // At will means no limit at all.
  const lights = world.created.find((s) => s.name === 'Dancing Lights');
  assert.equal(lights.system.uses.max, undefined);
});

test('a spell in no compendium is reported by name, never dropped', async () => {
  const world = makeWorld({
    actorData: actorJson('Hexe vom Moor.json'), packs: [srd()],
  });
  await run(world);

  // Names are reported as the compendium would write them, so the comparison
  // ignores case rather than assuming the stat block's lowercase.
  const message = world.chat.join(' ').toLowerCase();
  assert.ok(message.includes('moorlicht'), message);
  assert.ok(message.includes('hexenkessel'), message);
});

test('running it twice adds nothing the second time', async () => {
  const data = actorJson('Mage.json');
  const first = makeWorld({ actorData: data, packs: [srd()] });
  await run(first);
  assert.equal(first.created.length, 16);

  const second = makeWorld({
    actorData: data, packs: [srd()],
    existingSpells: first.created.map((s) => s.name),
  });
  await run(second);
  assert.equal(second.created.length, 0);
});

test("the world's own pack beats the system pack", async () => {
  const world = makeWorld({
    actorData: actorJson('Mage.json'),
    packs: [
      new Pack('world.meine-zauber', [makeSpell('own', 'Fireball', 3)]),
      srd(),
    ],
  });
  await run(world);

  const fireball = world.created.find((s) => s.name === 'Fireball');
  assert.equal(fireball._id, undefined);
  // The world pack was listed first, so its version is the one taken.
  assert.equal(world.created.filter((s) => s.name === 'Fireball').length, 1);
});

test('an actor without a list falls back to the links in its description', async () => {
  const data = actorJson('Mage.json');
  delete data.flags.statblock2foundry;

  const world = makeWorld({ actorData: data, packs: [srd()] });
  await run(world);

  assert.equal(world.created.length, 16);
});

test('an unlinked token writes to the actor in the sidebar, not its own copy', async () => {
  // NPC tokens are unlinked, so the token hands out a copy of the actor.
  // Writing there leaves the sheet from the sidebar untouched, which looks
  // exactly like the macro having done nothing at all.
  const world = makeWorld({
    actorData: actorJson('Mage.json'), packs: [srd()], unlinkedToken: true,
  });
  await run(world);

  assert.equal(world.created.length, 16, 'nichts beim Actor angekommen');
  assert.equal(world.tokenCopy.createdHere.length, 0, 'in die Kopie geschrieben');
});

test('the token copy is called out so it can be placed again', async () => {
  const world = makeWorld({
    actorData: actorJson('Mage.json'), packs: [srd()], unlinkedToken: true,
  });
  await run(world);

  assert.ok(world.chat.join(' ').includes('Seitenleiste'), world.chat.join(' '));
});

test('the open sheet is redrawn after the spells arrive', async () => {
  const world = makeWorld({ actorData: actorJson('Mage.json'), packs: [srd()] });
  await run(world);

  assert.equal(world.actor.sheet.rendered, 1);
});

test('at will and per day become different methods, as dnd5e has both', async () => {
  // Checked against CONFIG.DND5E.spellcastingMethods in a live world:
  // atwill, innate, ritual, pact, spell. A stat block separates at-will from
  // per-day, so lumping both under innate would cap a spell that has no cap.
  const world = makeWorld({ actorData: actorJson('Drow.json'), packs: [srd()] });
  await run(world);

  const lights = world.created.find((s) => s.name === 'Dancing Lights');
  const darkness = world.created.find((s) => s.name === 'Darkness');

  assert.equal(lights.system.method, 'atwill');
  assert.equal(darkness.system.method, 'innate');
  assert.equal(darkness.system.uses.max, '1');
});

/* --- Lueckenfueller ------------------------------------------------------ */

/** A caster whose list names two spells no compendium in the world holds. */
const hexenActor = () => ({
  name: 'Hexe vom Moor',
  items: [],
  flags: { statblock2foundry: { spellcasting: [{
    innate: false,
    groups: [
      { mode: 'prepared', level: 0, slots: null, perDay: null,
        spells: ['Fire Bolt', 'Moorlicht'] },
      { mode: 'prepared', level: 3, slots: 2, perDay: null,
        spells: ['Fireball', 'Hexenkessel'] },
    ],
  }] } },
});

test('a spell no compendium holds is created rather than only reported', async () => {
  const world = makeWorld({ actorData: hexenActor(), packs: [srd()] });
  await run(world);

  const angelegt = world.intoPacks.map((e) => e.data.name);
  assert.deepEqual(angelegt, ['Moorlicht', 'Hexenkessel']);

  // All four reach the actor: the two looked up and the two just made.
  assert.deepEqual(
    world.created.flat().map((i) => i.name).sort(),
    ['Fire Bolt', 'Fireball', 'Hexenkessel', 'Moorlicht']
  );
});

test('the new entries go to a compendium of their own, made on first need', async () => {
  const world = makeWorld({ actorData: hexenActor(), packs: [srd()] });
  await run(world);

  assert.deepEqual(world.madePacks, ['Eigene Zauber']);
  // Never into somebody else's pack: a bought book must stay separable.
  for (const entry of world.intoPacks) {
    assert.notEqual(entry.pack, 'dnd5e.spells24');
  }
});

test('nothing is created when every spell is found', async () => {
  const actor = {
    name: 'Mage', items: [],
    flags: { statblock2foundry: { spellcasting: [{ innate: false, groups: [
      { mode: 'prepared', level: 3, slots: 2, perDay: null, spells: ['Fireball'] },
    ] }] } },
  };
  const world = makeWorld({ actorData: actor, packs: [srd()] });
  await run(world);

  // An empty compendium left lying around would be litter.
  assert.deepEqual(world.madePacks, []);
  assert.deepEqual(world.intoPacks, []);
});

test('a created spell keeps the level of the heading it stood under', async () => {
  const world = makeWorld({ actorData: hexenActor(), packs: [srd()] });
  await run(world);

  const byName = Object.fromEntries(world.intoPacks.map((e) => [e.data.name, e.data]));
  assert.equal(byName.Moorlicht.system.level, 0);
  assert.equal(byName.Hexenkessel.system.level, 3);
});

test('an invented spell says it has no text yet', async () => {
  const world = makeWorld({ actorData: hexenActor(), packs: [srd()] });
  await run(world);

  const text = world.intoPacks[0].data.system.description.value;
  // Writing a plausible effect would put words in the book's mouth.
  assert.match(text, /von Hand/i);
  assert.match(text, /Hexe vom Moor/);
});

test('an unknown level is assumed and said to be assumed', async () => {
  // An innate list gives no level at all.
  const actor = {
    name: 'Drow', items: [],
    flags: { statblock2foundry: { spellcasting: [{ innate: true, groups: [
      { mode: 'innate', level: null, slots: null, perDay: 1, spells: ['Schattenruf'] },
    ] }] } },
  };
  const world = makeWorld({ actorData: actor, packs: [srd()] });
  await run(world);

  const neu = world.intoPacks[0].data;
  assert.equal(neu.system.level, 1);
  assert.match(neu.system.description.value, /Grad unbekannt/i);
});

test('the chat message keeps found and created apart', async () => {
  const world = makeWorld({ actorData: hexenActor(), packs: [srd()] });
  await run(world);

  const text = world.chat.join(' ');
  // All four reach the sheet; "davon" keeps the two counts from being added up.
  assert.match(text, /4 Zauber eingetragen, davon 2 neu angelegt/);
  assert.match(text, /Neu angelegt in "Eigene Zauber": Moorlicht, Hexenkessel/);
  // Saying only "entered" would make a half-blank sheet look finished.
  assert.match(text, /Wirkung fehlt/i);
});

test('the same unknown spell twice is created only once', async () => {
  const actor = {
    name: 'Zwilling', items: [],
    flags: { statblock2foundry: { spellcasting: [{ innate: false, groups: [
      { mode: 'prepared', level: 1, slots: 2, perDay: null, spells: ['Moorlicht'] },
      { mode: 'prepared', level: 2, slots: 2, perDay: null, spells: ['Moorlicht'] },
    ] }] } },
  };
  const world = makeWorld({ actorData: actor, packs: [srd()] });
  await run(world);

  assert.equal(world.intoPacks.length, 1);
  assert.equal(world.created.flat().length, 1);
});
