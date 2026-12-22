'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { splitStatblocks } = require('../src/split');
const { parseStatblock } = require('../src/parser');

const FIX = path.join(__dirname, 'fixtures');
const read = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const firstLines = (parts) => parts.map((p) => p.split('\n')[0]);

const ALL = fs.readdirSync(FIX).filter((f) => f.endsWith('.txt'))
  .concat(['homebrew/simikiel.txt', 'homebrew/avarice-seraph.txt', 'homebrew/death.txt']);

/* --- Der Normalfall --- */

test('a single stat block comes back as a list of one', () => {
  // Callers should never need to ask whether they are in the single case.
  const parts = splitStatblocks(read('goblin-boss.txt'));
  assert.equal(parts.length, 1);
  assert.equal(parseStatblock(parts[0]).name, 'Goblin Boss');
});

test('two stat blocks in a row are cut apart without a separator', () => {
  const parts = splitStatblocks(read('goblin-boss.txt') + '\n\n' + read('mage.txt'));
  assert.deepEqual(firstLines(parts), ['Goblin Boss', 'Mage']);
});

test('cutting ten apart loses nothing at all', () => {
  // The real guarantee: every creature must parse exactly as it does alone.
  // Anything less and a batch run would quietly produce different NPCs.
  const texts = ALL.map((f) => read(f));
  const alone = texts.map((t) => JSON.stringify(parseStatblock(t)));
  const parts = splitStatblocks(texts.join('\n\n'));

  assert.equal(parts.length, texts.length, 'falsche Anzahl Teile');
  parts.forEach((p, i) => {
    assert.equal(JSON.stringify(parseStatblock(p)), alone[i],
      `${ALL[i]} kam anders heraus als einzeln`);
  });
});

/* --- Der ausdrückliche Trenner --- */

test('a line of dashes cuts where it stands', () => {
  const parts = splitStatblocks(read('mage.txt') + '\n---\n' + read('drow-innate.txt'));
  assert.deepEqual(firstLines(parts), ['Mage', 'Drow']);
});

test('the explicit separator wins over the automatic one', () => {
  // Someone who writes a separator has said where the cut goes. Guessing
  // against that would be rude, so the type lines are not consulted.
  const two = read('goblin-boss.txt') + '\n\n' + read('mage.txt');
  assert.equal(splitStatblocks(two + '\n---\n' + read('drow-innate.txt')).length, 2);
});

test('any number of dashes from three up separates', () => {
  const made = (dashes) =>
    splitStatblocks(read('mage.txt') + '\n' + dashes + '\n' + read('drow-innate.txt')).length;
  assert.equal(made('---'), 2);
  assert.equal(made('--------'), 2);
  // Two dashes are not a separator: they turn up inside text often enough.
  assert.equal(made('--'), 2, 'ohne Trenner greift die automatische Teilung');
});

/* --- Randfälle --- */

test('empty input gives an empty list', () => {
  assert.deepEqual(splitStatblocks(''), []);
  assert.deepEqual(splitStatblocks('   \n\n  '), []);
});

test('text with no recognisable stat block comes back whole', () => {
  // Better to hand the parser something it may still manage than to drop it.
  const text = 'Irgendein Zettel\nohne Typzeile\nund ohne alles';
  assert.deepEqual(splitStatblocks(text), [text]);
});

test('a type line on the very first line starts a block there', () => {
  const text = 'Medium humanoid, neutral\nArmor Class 12\nHit Points 9 (2d8)';
  assert.equal(splitStatblocks(text).length, 1);
});

test('blank lines between creatures do not produce empty pieces', () => {
  const parts = splitStatblocks(
    read('goblin-boss.txt') + '\n\n\n\n\n' + read('mage.txt') + '\n\n\n');
  assert.equal(parts.length, 2);
  assert.ok(parts.every((p) => p.trim().length), 'leeres Stück im Ergebnis');
});

test('the name directly above the type line goes with its creature', () => {
  // The cut has to sit above the name, not between name and type line.
  const parts = splitStatblocks(read('goblin-boss.txt') + '\n\n' + read('mage.txt'));
  assert.equal(parseStatblock(parts[1]).name, 'Mage');
  assert.equal(parseStatblock(parts[1]).type, 'humanoid');
});
