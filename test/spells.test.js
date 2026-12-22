'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { parseSpell } = require('../src/spelltext');
const { buildSpell } = require('../src/spellitem');
const { splitSpells, looksLikeSpell } = require('../src/spellsplit');
const { checkSpell } = require('../src/checks');
const { convertAll } = require('../src/convert');

const spell = (...lines) => parseSpell(lines.join('\n'));
const activityOf = (item) => Object.values(item.system.activities)[0];

/*
 * The spells below are the ones measured in a live world, so the tests can
 * compare against what dnd5e itself stores rather than against what this
 * converter happens to produce.
 */

const FIREBALL = [
  'Fireball',
  '3rd-level evocation',
  'Casting Time: 1 action',
  'Range: 150 feet',
  'Components: V, S, M (a tiny ball of bat guano and sulfur)',
  'Duration: Instantaneous',
  'A bright streak flashes from your pointing finger to a point you choose '
  + 'within range and then blossoms with a low roar into an explosion of flame. '
  + 'Each creature in a 20-foot-radius sphere centered on that point must make '
  + 'a Dexterity saving throw. A target takes 8d6 fire damage on a failed save, '
  + 'or half as much damage on a successful one.',
  'At Higher Levels. When you cast this spell using a spell slot of 4th level '
  + 'or higher, the damage increases by 1d6 for each slot level above 3rd.',
];

const FEUERBALL = [
  'Feuerball',
  'Hervorrufung des 3. Grades',
  'Zeitaufwand: 1 Aktion',
  'Reichweite: 45 Meter',
  'Komponenten: V, G, M (eine winzige Kugel aus Fledermauskot und Schwefel)',
  'Wirkungsdauer: Augenblicklich',
  'Jede Kreatur in einer Kugel mit 6 Metern Radius um diesen Punkt muss einen '
  + 'Rettungswurf auf Geschicklichkeit bestehen. Ein Ziel erleidet 8W6 '
  + 'Feuerschaden bei einem misslungenen Rettungswurf und die Hälfte davon bei '
  + 'einem erfolgreichen.',
];

test('Feuerball: Grad, Schule und Komponenten wie im Kompendium', () => {
  const s = spell(...FIREBALL);
  assert.strictEqual(s.level, 3);
  assert.strictEqual(s.school, 'evo');
  assert.deepStrictEqual(s.components, {
    vocal: true, somatic: true, material: true,
    materials: 'a tiny ball of bat guano and sulfur',
  });
  assert.deepStrictEqual(s.unparsed, []);
});

test('Feuerball: Reichweite, Dauer und Fläche', () => {
  const s = spell(...FIREBALL);
  assert.deepStrictEqual(s.range, { value: 150, units: 'ft', special: '' });
  assert.deepStrictEqual(s.duration, { value: null, units: 'inst' });
  assert.deepStrictEqual(s.area, { type: 'sphere', size: 20 });
});

test('Feuerball: Rettungswurf ohne gedruckten SG', () => {
  const s = spell(...FIREBALL);
  assert.deepStrictEqual(s.save, { ability: 'dex' });
  assert.strictEqual(s.onSave, 'half');
  assert.deepStrictEqual(s.damage, [{ formula: '8d6', average: null, type: 'fire' }]);
});

test('Feuerball: der Steigerungssatz zählt nicht als Schaden', () => {
  const s = spell(...FIREBALL);
  // "increases by 1d6" steht in "At Higher Levels" und ist nicht der Schaden
  // des Zaubers selbst.
  assert.strictEqual(s.damage.length, 1);
  assert.match(s.higherLevels, /1d6 for each slot level/);
});

test('Feuerball als Item: genau wie dnd5e ihn speichert', () => {
  const item = buildSpell(spell(...FIREBALL));
  assert.strictEqual(item.type, 'spell');
  assert.strictEqual(item.system.level, 3);
  assert.strictEqual(item.system.school, 'evo');
  assert.deepStrictEqual(item.system.properties, ['vocal', 'somatic', 'material']);
  assert.deepStrictEqual(item.system.range, { units: 'ft', special: '', value: '150' });
  assert.strictEqual(item.system.duration.units, 'inst');
  // Die Fläche steht am Item, nicht an der Aktivität - so macht es dnd5e.
  assert.strictEqual(item.system.target.template.type, 'sphere');
  assert.strictEqual(item.system.target.template.size, '20');

  const act = activityOf(item);
  assert.strictEqual(act.type, 'save');
  assert.deepStrictEqual(act.save.ability, ['dex']);
  // Kein gedruckter SG: der SG ist der des Zaubernden.
  assert.strictEqual(act.save.dc.calculation, 'spellcasting');
  assert.strictEqual(act.save.dc.formula, '');
  assert.strictEqual(act.damage.onSave, 'half');
  assert.deepStrictEqual(act.damage.parts, [{
    number: 8, denomination: 6, types: ['fire'],
    custom: { enabled: false }, scaling: { number: 1 },
  }]);
  // Die Aktivität selbst trägt keine Fläche.
  assert.strictEqual(act.target.template.size, undefined);
});

test('Feuerball auf Deutsch: gleiches Ergebnis, Meter umgerechnet', () => {
  const de = spell(...FEUERBALL);
  assert.strictEqual(de.level, 3);
  assert.strictEqual(de.school, 'evo');
  assert.strictEqual(de.range.value, 150);       // 45 m
  assert.deepStrictEqual(de.area, { type: 'sphere', size: 20 });  // 6 m Radius
  assert.deepStrictEqual(de.save, { ability: 'dex' });
  assert.strictEqual(de.onSave, 'half');
  assert.deepStrictEqual(de.damage, [{ formula: '8d6', average: null, type: 'fire' }]);
  assert.deepStrictEqual(de.components.somatic, true);  // G, nicht S
});

test('Zaubertrick: Grad 0 und ein Fernkampf-Zauberangriff', () => {
  const s = spell(
    'Fire Bolt',
    'Evocation cantrip',
    'Casting Time: 1 action',
    'Range: 120 feet',
    'Components: V, S',
    'Duration: Instantaneous',
    'You hurl a mote of fire at a creature or object within range. Make a '
    + 'ranged spell attack against the target. On a hit, the target takes 1d10 '
    + 'fire damage.'
  );
  assert.strictEqual(s.level, 0);
  assert.deepStrictEqual(s.attack, { kind: 'ranged' });

  const act = activityOf(buildSpell(s));
  assert.strictEqual(act.type, 'attack');
  assert.strictEqual(act.attack.type.value, 'ranged');
  assert.strictEqual(act.attack.type.classification, 'spell');
  assert.strictEqual(act.damage.parts[0].denomination, 10);
});

test('Zaubertrick auf Deutsch', () => {
  const s = spell(
    'Feuerstrahl',
    'Zaubertrick der Hervorrufung',
    'Zeitaufwand: 1 Aktion',
    'Reichweite: 36 Meter',
    'Komponenten: V, G',
    'Wirkungsdauer: Augenblicklich',
    'Führe einen Fernkampf-Zauberangriff gegen das Ziel aus. Bei einem Treffer '
    + 'erleidet das Ziel 1W10 Feuerschaden.'
  );
  assert.strictEqual(s.level, 0);
  assert.strictEqual(s.school, 'evo');
  assert.strictEqual(s.range.value, 120);
  assert.deepStrictEqual(s.attack, { kind: 'ranged' });
  assert.deepStrictEqual(s.damage, [{ formula: '1d10', average: null, type: 'fire' }]);
});

test('Heilung, in beiden Satzstellungen', () => {
  const nachgestellt = spell(
    'Cure Wounds', '1st-level evocation', 'Casting Time: 1 action',
    'Range: Touch', 'Components: V, S', 'Duration: Instantaneous',
    'A creature you touch regains a number of hit points equal to 1d8 + your '
    + 'spellcasting ability modifier.'
  );
  assert.deepStrictEqual(nachgestellt.healing, { formula: '1d8' });
  assert.strictEqual(nachgestellt.range.units, 'touch');

  const vorangestellt = spell(
    'Healing Word', '1st-level evocation', 'Casting Time: 1 bonus action',
    'Range: 60 feet', 'Components: V', 'Duration: Instantaneous',
    'A creature of your choice regains 1d4 + your spellcasting ability '
    + 'modifier hit points.'
  );
  assert.deepStrictEqual(vorangestellt.healing, { formula: '1d4' });
  assert.strictEqual(vorangestellt.activation.type, 'bonus');

  const act = activityOf(buildSpell(nachgestellt));
  assert.strictEqual(act.type, 'heal');
  assert.deepStrictEqual(act.healing.types, ['healing']);
  assert.strictEqual(act.healing.denomination, 8);
});

test('Schaden ohne Wurf und ohne Rettungswurf', () => {
  const s = spell(
    'Magic Missile', '1st-level evocation', 'Casting Time: 1 action',
    'Range: 120 feet', 'Components: V, S', 'Duration: Instantaneous',
    'Each dart hits a creature of your choice and deals 1d4 + 1 force damage.'
  );
  assert.strictEqual(s.save, null);
  assert.strictEqual(s.attack, null);
  assert.deepStrictEqual(s.damage, [{ formula: '1d4+1', average: null, type: 'force' }]);

  const act = activityOf(buildSpell(s));
  assert.strictEqual(act.type, 'damage');
  assert.strictEqual(act.damage.parts[0].bonus, '1');
});

test('Konzentration und Ritual landen in den Eigenschaften', () => {
  const konz = spell(
    'Bless', '1st-level enchantment', 'Casting Time: 1 action',
    'Range: 30 feet', 'Components: V, S, M (a sprinkling of holy water)',
    'Duration: Concentration, up to 1 minute',
    'You bless up to three creatures of your choice within range.'
  );
  assert.strictEqual(konz.concentration, true);
  assert.deepStrictEqual(konz.duration, { value: 1, units: 'minute' });
  assert.ok(buildSpell(konz).system.properties.includes('concentration'));

  const rit = spell(
    'Detect Magic', '1st-level divination (ritual)', 'Casting Time: 1 action',
    'Range: Self', 'Components: V, S',
    'Duration: Concentration, up to 10 minutes',
    'You sense the presence of magic within 30 feet of you.'
  );
  assert.strictEqual(rit.ritual, true);
  assert.strictEqual(rit.range.units, 'self');
  assert.deepStrictEqual(rit.duration, { value: 10, units: 'minute' });
  const props = buildSpell(rit).system.properties;
  assert.ok(props.includes('ritual'));
  assert.ok(props.includes('concentration'));
});

test('Fläche neben der Reichweite: "Self (20-foot radius)"', () => {
  const s = spell(
    'Spirit Guardians', '3rd-level conjuration', 'Casting Time: 1 action',
    'Range: Self (15-foot radius)', 'Components: V, S, M (a holy symbol)',
    'Duration: Concentration, up to 10 minutes',
    'Spirits flit around you. A creature must make a Wisdom saving throw, '
    + 'taking 3d8 radiant damage on a failed save, or half as much on a success.'
  );
  assert.strictEqual(s.range.units, 'self');
  assert.deepStrictEqual(s.area, { type: 'radius', size: 15 });
  assert.deepStrictEqual(s.save, { ability: 'wis' });
});

test('Zauber und Statblock werden auseinandergehalten', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = path.join(__dirname, 'fixtures');

  assert.strictEqual(looksLikeSpell(FIREBALL.join('\n')), true);
  assert.strictEqual(looksLikeSpell(FEUERBALL.join('\n')), true);

  // Kein einziger Statblock darf als Zauber durchgehen.
  for (const sub of ['', 'de']) {
    const here = path.join(dir, sub);
    if (!fs.existsSync(here)) continue;
    for (const file of fs.readdirSync(here).filter((f) => f.endsWith('.txt'))) {
      const text = fs.readFileSync(path.join(here, file), 'utf8');
      assert.strictEqual(looksLikeSpell(text), false, `${file} gilt als Zauber`);
    }
  }
});

test('ein Statblock, dessen Eigenschaft einen Zauber zitiert, bleibt Statblock', () => {
  const text = [
    'Hexer',
    'Mittelgroßer Humanoid, neutral böse',
    'Rüstungsklasse 12',
    'Trefferpunkte 40 (9w8)',
    'Bewegungsrate 9 m',
    'Aktionen',
    'Feuerball (3. Grad). Der Hexer wirkt Hervorrufung des 3. Grades.',
  ].join('\n');
  assert.strictEqual(looksLikeSpell(text), false);
  assert.strictEqual(convertAll(text)[0].kind, 'statblock');
});

test('mehrere Zauber gehen verlustfrei auseinander', () => {
  const einzeln = [FIREBALL.join('\n'), FEUERBALL.join('\n')];
  const zusammen = einzeln.join('\n\n');
  const stuecke = splitSpells(zusammen);
  assert.strictEqual(stuecke.length, 2);
  for (let i = 0; i < 2; i++) {
    assert.deepStrictEqual(parseSpell(stuecke[i]), parseSpell(einzeln[i]));
  }
});

test('ein einzelner Zauber kommt als Liste mit einem Stück', () => {
  assert.strictEqual(splitSpells(FIREBALL.join('\n')).length, 1);
  assert.strictEqual(convertAll(FIREBALL.join('\n')).length, 1);
});

test('die Prüfung schweigt bei vollständigen Zaubern', () => {
  for (const s of [FIREBALL, FEUERBALL]) {
    assert.deepStrictEqual(checkSpell(spell(...s)), [], s[0]);
  }
});

test('die Prüfung meldet Widersprüche', () => {
  const ohneSchule = spell('Irgendwas', 'Casting Time: 1 action', 'Range: Self',
    'Components: V', 'Duration: Instantaneous', 'Es passiert etwas.');
  const titel = checkSpell(ohneSchule).map((f) => f.title);
  assert.ok(titel.some((t) => /Schule/.test(t)));
  assert.ok(titel.some((t) => /Grad/.test(t)));

  const widerspruch = spell('Komisch', '2nd-level evocation',
    'Casting Time: 1 action', 'Range: Self', 'Components: V, S, M',
    'Duration: Instantaneous',
    'Konzentration, aber augenblicklich. Es entsteht 2d6 Feuerschaden.');
  const t2 = checkSpell(widerspruch).map((f) => f.title);
  assert.ok(t2.some((t) => /M ohne Material/.test(t)));
});

test('Angriff ohne Schaden ist ein Fehler', () => {
  const s = spell('Kaputt', '1st-level evocation', 'Casting Time: 1 action',
    'Range: 30 feet', 'Components: V', 'Duration: Instantaneous',
    'Make a ranged spell attack against the target.');
  const f = checkSpell(s);
  assert.ok(f.some((x) => x.level === 'error' && /Angriff ohne Schaden/.test(x.title)));
});

/*
 * The German area tests below exist because of a bug these very tests nearly
 * missed: a spell carries no armour class and no action list, so the German
 * check had nothing to go on and "9 m" was read as nine feet. Only "9 Metern",
 * spelled out, happened to work. Each form is now checked with its converted
 * value, not just for being found.
 */

test('deutsche Flächen werden erkannt und umgerechnet', () => {
  const probe = (satz) => spell(
    'Probe', 'Hervorrufung des 3. Grades', 'Zeitaufwand: 1 Aktion',
    'Reichweite: 18 m', 'Komponenten: V, G', 'Wirkungsdauer: Augenblicklich',
    satz
  );

  assert.deepStrictEqual(
    probe('Jede Kreatur in einer Kugel mit 6 Metern Radius erleidet 3W6 Feuerschaden.').area,
    { type: 'sphere', size: 20 }
  );
  assert.deepStrictEqual(
    probe('Jede Kreatur in einem 9 m langen Kegel erleidet 3W6 Feuerschaden.').area,
    { type: 'cone', size: 30 }
  );
  assert.deepStrictEqual(
    probe('Ein Würfel mit 6 m Kantenlänge erscheint.').area,
    { type: 'cube', size: 20 }
  );
  assert.deepStrictEqual(
    probe('Eine 30 m lange Linie aus Blitzen erscheint.').area,
    { type: 'line', size: 100 }
  );
});

test('ein deutscher Zauber mit "m" statt "Metern" rechnet trotzdem um', () => {
  const s = spell(
    'Blitz', 'Hervorrufung des 3. Grades', 'Zeitaufwand: 1 Aktion',
    'Reichweite: 30 m', 'Komponenten: V, G', 'Wirkungsdauer: Augenblicklich',
    'Ein Blitz erleidet 8W6 Blitzschaden.'
  );
  assert.strictEqual(s.metric, true);
  assert.strictEqual(s.range.value, 100);
});

test('englische Zauber bleiben Fuß', () => {
  const s = spell(
    'Lightning Bolt', '3rd-level evocation', 'Casting Time: 1 action',
    'Range: Self (100-foot line)', 'Components: V, S, M (a bit of fur)',
    'Duration: Instantaneous',
    'A stroke of lightning forming a line 100 feet long deals 8d6 lightning damage.'
  );
  assert.strictEqual(s.metric, false);
  assert.deepStrictEqual(s.area, { type: 'line', size: 100 });
  assert.deepStrictEqual(s.damage, [{ formula: '8d6', average: null, type: 'lightning' }]);
});
