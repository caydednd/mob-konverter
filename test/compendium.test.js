'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spellId, spellUuid, spellLink, titleCase } = require('../src/compendium');

const reference = (f) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, 'reference', f), 'utf8'));

test('the id rule reproduces every compendium spell in the reference', () => {
  const ref = reference('lich-spellcaster.json');
  const packed = ref.items.filter(
    (i) => i.type === 'spell' && i._id.startsWith('phbspl')
  );

  assert.ok(packed.length >= 20, 'zu wenige Zauber zum Pruefen');
  for (const spell of packed) {
    assert.equal(spellId(spell.name), spell._id, spell.name);
  }
});

test('ids are padded and cut to sixteen characters', () => {
  assert.equal(spellId('Web'), 'phbsplWeb0000000');
  assert.equal(spellId('Fear'), 'phbsplFear000000');
  assert.equal(spellId('Acid Splash'), 'phbsplAcidSplash');
  assert.equal(spellId('Prestidigitation'), 'phbsplPrestidigi');
  for (const name of ['Web', 'Fear', 'Prestidigitation', 'Circle of Death']) {
    assert.equal(spellId(name).length, 16, name);
  }
});

test('stat block spelling reaches the same id as the compendium spelling', () => {
  // Stat blocks print spell names in lowercase; the ids are case sensitive.
  assert.equal(spellId('fire bolt'), spellId('Fire Bolt'));
  assert.equal(spellId('mage hand'), 'phbsplMageHand00');
  assert.equal(spellId('ray of sickness'), 'phbsplRayofSickn');
  assert.equal(spellId('CONE OF COLD'), spellId('Cone of Cold'));
});

test('minor words stay lowercase, as the compendium writes them', () => {
  assert.equal(titleCase('ray of sickness'), 'Ray of Sickness');
  assert.equal(titleCase('circle of death'), 'Circle of Death');
  assert.equal(titleCase('protection from evil and good'),
    'Protection from Evil and Good');
  // The first word is capitalised even when it is a minor word.
  assert.equal(titleCase('the magic mouth'), 'The Magic Mouth');
});

test('apostrophes are dropped, the way the compendium does', () => {
  assert.equal(spellId("Melf's Acid Arrow"), 'phbsplMelfsAcidA');
  assert.equal(spellId('Melf\u2019s Acid Arrow'), 'phbsplMelfsAcidA');
});

test('links carry the full compendium address and a readable label', () => {
  assert.equal(spellUuid('fireball'),
    'Compendium.dnd5e.spells24.Item.phbsplFireball00');
  assert.equal(spellLink('fire bolt'),
    '@UUID[Compendium.dnd5e.spells24.Item.phbsplFireBolt00]{Fire Bolt}');
});
