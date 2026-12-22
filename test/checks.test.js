'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { checkStatblock, averageOf } = require('../src/checks');
const { parseStatblock } = require('../src/parser');

const FIX = path.join(__dirname, 'fixtures');
const read = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const check = (text) => checkStatblock(parseStatblock(text));
const titles = (text) => check(text).map((f) => f.title).join(' | ');

/** A minimal but complete stat block, so each test changes one thing only. */
function sound(extra) {
  return [
    'Prüfling',
    'Medium humanoid, neutral',
    'Armor Class 15',
    'Hit Points 21 (6d6)',
    'Speed 30 ft.',
    'STR DEX CON INT WIS CHA',
    '10 (+0) 14 (+2) 10 (+0) 10 (+0) 10 (+0) 10 (+0)',
    'Senses passive Perception 10',
    'Challenge 1 (200 XP)',
    'Actions',
    'Club. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. '
      + 'Hit: 5 (1d6 + 2) bludgeoning damage.',
  ].concat(extra || []).join('\n');
}

/* --- Die Rechenhilfe --- */

test('averageOf rounds a dice formula the way the books do', () => {
  assert.equal(averageOf('6d6'), 21);
  assert.equal(averageOf('12d10 + 48'), 114);
  assert.equal(averageOf('24d10+ 250'), 382);
  assert.equal(averageOf('2d8 - 2'), 7);
});

test('averageOf returns null when there are no dice at all', () => {
  // A flat number is not a hit-dice formula, and comparing against it would
  // report every creature whose hit points were written without dice.
  assert.equal(averageOf('21'), null);
  assert.equal(averageOf(''), null);
  assert.equal(averageOf(null), null);
});

/* --- Kein Fehlalarm bei sauberen Statblöcken --- */

test('a sound stat block produces no findings at all', () => {
  assert.deepEqual(check(sound()), []);
});

test('none of the printed stat blocks sets off a single check', () => {
  // This is the net against noise: these came out of books, so anything the
  // checks say about them is the checks being wrong, not the creature.
  const files = fs.readdirSync(FIX).filter((f) => f.endsWith('.txt'));
  assert.ok(files.length >= 7, 'Fixtures fehlen');
  for (const f of files) {
    assert.deepEqual(check(read(f)), [], `${f} sollte sauber sein`);
  }
});

/* --- Fehlende Grundwerte --- */

test('a missing armour class is an error', () => {
  const text = sound().replace('Armor Class 15\n', '');
  assert.match(titles(text), /Keine Rüstungsklasse/);
  assert.equal(check(text).find((f) => /Rüstungsklasse/.test(f.title)).level, 'error');
});

test('missing hit points are an error', () => {
  assert.match(titles(sound().replace('Hit Points 21 (6d6)\n', '')), /Keine Trefferpunkte/);
});

test('a half-read ability block names the abilities that are missing', () => {
  // Written one per line, so three of the six really do come through and
  // the other three are genuinely absent rather than the block being
  // unreadable as a whole.
  const text = sound()
    .replace('STR DEX CON INT WIS CHA\n10 (+0) 14 (+2) 10 (+0) 10 (+0) 10 (+0) 10 (+0)',
      'STR 10 (+0)\nDEX 14 (+2)\nCON 10 (+0)');
  const found = check(text).find((f) => /Attribut/.test(f.title));
  assert.ok(found, 'kein Befund zu den Attributen');
  assert.equal(found.level, 'error');
  assert.match(found.detail, /INT, WIS, CHA/);
});

test('a missing challenge rating is only a warning', () => {
  const text = sound().replace('Challenge 1 (200 XP)\n', '');
  const found = check(text).find((f) => /Herausforderungsgrad/.test(f.title));
  assert.ok(found);
  assert.equal(found.level, 'warn');
});

/* --- Rechenproben --- */

test('hit points that disagree with the hit dice are reported', () => {
  // Simikiel prints 285 but rolls 24d10+250, which averages 382.
  const found = check(read('homebrew/simikiel.txt'))
    .find((f) => /Trefferpunkte passen nicht/.test(f.title));
  assert.ok(found, 'Abweichung nicht gemeldet');
  assert.match(found.detail, /285/);
  assert.match(found.detail, /382/);
});

test('a proficiency bonus that does not match the challenge rating is reported', () => {
  const text = sound()
    .replace('Challenge 1 (200 XP)', 'Challenge 1 (200 XP)\nProficiency Bonus +5');
  const found = check(text).find((f) => /Übungsbonus/.test(f.title));
  assert.ok(found, 'falscher ÜB nicht gemeldet');
  assert.match(found.detail, /\+2/);
});

test('passive perception is checked against the perception skill, not just wisdom', () => {
  // With Perception +4 the passive value has to be 14; the stat block says 10.
  const text = sound().replace('Senses passive Perception 10',
    'Skills Perception +4\nSenses passive Perception 10');
  const found = check(text).find((f) => /Passive Wahrnehmung/.test(f.title));
  assert.ok(found, 'Abweichung nicht gemeldet');
  assert.match(found.detail, /14/);
});

/* --- Angriffe --- */

test('an attack that rolls to hit but deals nothing is an error', () => {
  // This is the Death's-Scythe bug: the parser left damage empty and the
  // weapon reached the sheet rolling into the void.
  const text = sound().replace(
    'Hit: 5 (1d6 + 2) bludgeoning damage.',
    'Hit: the target is knocked prone.'
  );
  const found = check(text).find((f) => /keinen Schaden/.test(f.title));
  assert.ok(found, 'schadloser Angriff nicht gemeldet');
  assert.equal(found.level, 'error');
  assert.match(found.title, /Club/);
});

test('an attack without any reach or range is reported', () => {
  const text = sound().replace('+4 to hit, reach 5 ft., one target.', '+4 to hit, one target.');
  assert.match(titles(text), /keine Reichweite/);
});

test('dice in an action that became no damage roll are reported', () => {
  const text = sound([
    'Wail. Each creature within 30 feet takes 4d6 necrotic damage.',
  ]).replace('Wail.', 'Wail.');
  // The sentence has no "Hit:" and no average in brackets, so the parser
  // reads no damage from it - exactly the case worth knowing about.
  const found = check(text).find((f) => /Würfel in/.test(f.title));
  assert.ok(found, 'nicht zugeordnete Würfel nicht gemeldet');
  assert.match(found.title, /Wail/);
});

test('a trait that only describes damage printed elsewhere stays quiet', () => {
  // "Seraphic Weapons" says the scimitar deals an extra 4d8, and the scimitar
  // already carries it. Warning here would bury the findings that matter.
  assert.deepEqual(
    check(read('homebrew/avarice-seraph.txt')).filter((f) => /Würfel in/.test(f.title)),
    []
  );
});

/* --- Zauber --- */

test('announced spellcasting with no spell list read is an error', () => {
  const text = sound([
    'Spellcasting. The creature is a 3rd-level spellcaster. Its spellcasting '
      + 'ability is Intelligence (spell save DC 13).',
  ]);
  const found = check(text).find((f) => /Zauberwirken angekündigt/.test(f.title));
  assert.ok(found, 'leere Zauberliste nicht gemeldet');
  assert.equal(found.level, 'error');
});

/* --- Freitext --- */

test('resistances left as free text are flagged as not applied by Foundry', () => {
  const text = sound().replace('Speed 30 ft.',
    'Speed 30 ft.\nDamage Resistances fire while wearing the amulet');
  const found = check(text).find((f) => /nur als Text/.test(f.title));
  assert.ok(found, 'Freitext-Widerstand nicht gemeldet');
  assert.match(found.detail, /amulet/);
});

/* --- Reihenfolge --- */

test('errors are listed before warnings', () => {
  const text = sound().replace('Armor Class 15\n', '')
    .replace('Challenge 1 (200 XP)\n', '');
  const levels = check(text).map((f) => f.level);
  assert.ok(levels.length >= 2);
  assert.deepEqual(levels, levels.slice().sort((a, b) => (a === 'error' ? -1 : 1)));
  assert.equal(levels[0], 'error');
});

/* --- Sinne --- */

test('a sense the parser does not know is reported, not quietly guessed', () => {
  // Simikiel has "blindsense 120 ft.". Reading it as blindsight would invent
  // a rule the stat block does not state, so it is flagged instead.
  const found = check(read('homebrew/simikiel.txt'))
    .find((f) => /Sinn steht nur als Text/.test(f.title));
  assert.ok(found, 'unbekannter Sinn nicht gemeldet');
  assert.match(found.detail, /blindsense 120 ft/);
  assert.equal(found.level, 'warn');
});

test('a sense the parser does know sets nothing off', () => {
  const text = sound().replace('Senses passive Perception 10',
    'Senses darkvision 60 ft., passive Perception 10');
  assert.deepEqual(check(text).filter((f) => /Sinn/.test(f.title)), []);
});
