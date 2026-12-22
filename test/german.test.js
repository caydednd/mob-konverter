'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { parseStatblock } = require('../src/parser');
const { convert } = require('../src/convert');
const { parseDamage, parseAttack, parseSave, parseUses } = require('../src/actions');
const { toFeet } = require('../src/units');
const { checkStatblock } = require('../src/checks');

const FIX = path.join(__dirname, 'fixtures');
const read = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const gnoll = () => parseStatblock(read('de/gnoll.txt'));
const aboleth = () => parseStatblock(read('de/aboleth.txt'));

/* --- Entfernungen --- */

test('metres become feet the way the rules convert them', () => {
  // 5 ft is 1.5 m by the book, not the physical 1.524: every printed
  // distance then comes out whole instead of at 29.5 ft.
  assert.equal(toFeet(1.5, 'm'), 5);
  assert.equal(toFeet(9, 'm'), 30);
  assert.equal(toFeet(18, 'm'), 60);
  assert.equal(toFeet(36, 'm'), 120);
  assert.equal(toFeet(45, 'm'), 150);
  assert.equal(toFeet(180, 'm'), 600);
});

test('feet are left alone', () => {
  assert.equal(toFeet(30, 'ft'), 30);
  assert.equal(toFeet(120, 'feet'), 120);
});

test('a German comma is a decimal point', () => {
  assert.equal(toFeet('1,5', 'm'), 5);
});

test('a bare number is metres only in a German stat block', () => {
  // mythical.ink prints "Geschwindigkeit: 3" with no unit at all.
  assert.equal(toFeet(3, null, true), 10);
  assert.equal(toFeet(3, null, false), 3);
  assert.equal(aboleth().speed.walk, 10);
});

/* --- Der Gnoll: offizielles Buchlayout --- */

test('the German Gnoll is read completely', () => {
  const sb = gnoll();
  assert.equal(sb.name, 'Gnoll');
  assert.equal(sb.size, 'med');
  assert.equal(sb.type, 'humanoid');
  assert.equal(sb.subtype, 'Gnoll');
  assert.equal(sb.ac.value, 15);
  assert.equal(sb.hp.average, 22);
  assert.equal(sb.cr, 0.5);
  assert.equal(sb.xp, 100);
  assert.deepEqual(sb.unparsed, []);
});

test('German dice are written with a W', () => {
  assert.equal(gnoll().hp.formula, '5d8');
  assert.equal(aboleth().hp.formula, '18d10+36');
});

test('the ability row may mix German and English abbreviations', () => {
  // The official German Gnoll really does print "STR GES KON INT WEI CHA".
  const a = gnoll().abilities;
  assert.equal(a.str.score, 14);
  assert.equal(a.dex.score, 12);
  assert.equal(a.con.score, 11);
  assert.equal(a.int.score, 6);
  assert.equal(a.wis.score, 10);
  assert.equal(a.cha.score, 7);
});

test('an en dash counts as a minus sign', () => {
  // The printed block writes "6 (–2)", not "6 (-2)".
  assert.equal(gnoll().abilities.int.mod, -2);
});

test('speed and senses are converted from metres', () => {
  const sb = gnoll();
  assert.equal(sb.speed.walk, 30);
  assert.equal(sb.senses.darkvision, 60);
  assert.equal(sb.senses.passivePerception, 10);
});

test('umlauts are allowed in an entry name', () => {
  // "Wüten." was read as an entry without a heading and silently dropped.
  assert.deepEqual(gnoll().traits.map((t) => t.name), ['Wüten']);
});

test('German attacks give reach, range and damage', () => {
  const sb = gnoll();
  const by = (n) => sb.actions.find((a) => a.name === n).attack;

  assert.equal(by('Biss').toHit, 4);
  assert.equal(by('Biss').range.reach, 5);
  assert.equal(by('Biss').damage[0].formula, '1d4+2');
  assert.equal(by('Biss').damage[0].type, 'piercing');

  // "Nah- oder Fernkampf-Waffenangriff" carries both at once.
  assert.equal(by('Speer').range.reach, 5);
  assert.equal(by('Speer').range.value, 20);
  assert.equal(by('Speer').range.long, 60);

  assert.equal(by('Langbogen').range.value, 150);
  assert.equal(by('Langbogen').range.long, 600);
});

test('a throwing range is never also read as a reach', () => {
  // "Reichweite 45/180 m" is one word for two things; without the slash
  // rule the longbow also ended up with a 45 m reach.
  assert.equal(gnoll().actions.find((a) => a.name === 'Langbogen').attack.range.reach, null);
});

/* --- Der Aboleth: Webseiten-Layout --- */

test('labels are read with a colon as well as without', () => {
  const sb = aboleth();
  assert.equal(sb.ac.value, 17);
  assert.equal(sb.hp.average, 135);
  assert.equal(sb.cr, 10);
});

test('experience after a slash is found as well as in brackets', () => {
  // "Herausforderungsgrad: 10 / XP: 5900"
  assert.equal(aboleth().xp, 5900);
});

test('a speed on a line of its own is not lost', () => {
  // "Schwimmgeschwindigkeit: 12" instead of a swim entry in the speed line.
  assert.equal(aboleth().speed.swim, 40);
});

test('saving throws are read as the real abilities, not as ability scores', () => {
  /*
   * "Rettungswürfe: KO: 6, IN: 8, WE: 6" looks exactly like an ability block
   * written one per line, and read as one it overwrote the Aboleth's real
   * Constitution, Intelligence and Wisdom with its saving throws.
   */
  const sb = aboleth();
  assert.equal(sb.abilities.con.score, 15);
  assert.equal(sb.abilities.int.score, 18);
  assert.equal(sb.abilities.wis.score, 15);
  assert.deepEqual(sb.saves, { con: 6, int: 8, wis: 6 });
});

test('a score written with a plus is still a score', () => {
  // mythical.ink prints "+21" where the books print "21 (+5)". Every stat
  // block puts the score first, so the number is the score and the modifier
  // is worked out from it.
  const str = aboleth().abilities.str;
  assert.equal(str.score, 21);
  assert.equal(str.mod, 5);
});

test('headings on their own line start an entry', () => {
  const sb = aboleth();
  assert.deepEqual(sb.traits.map((t) => t.name),
    ['Amphibisch', 'Schleimige Wolke', 'Sondierende Telepathie']);
  assert.deepEqual(sb.actions.map((a) => a.name),
    ['Mehrfachangriff', 'Tentakel', 'Schwanz', 'Versklaven']);
  assert.deepEqual(sb.legendaryActions.map((a) => a.name),
    ['Erkennen', 'Schwanzstreich', 'Psychische Auszehrung']);
  assert.deepEqual(sb.unparsed, []);
});

test('a cost in the line below the heading still counts', () => {
  // "Psychische Auszehrung" and then "(Kostet 2 Aktionen). Eine Kreatur ..."
  const sb = aboleth();
  assert.equal(sb.legendaryActions.find((a) => a.name === 'Psychische Auszehrung').cost, 2);
  assert.equal(sb.legendaryActions.find((a) => a.name === 'Erkennen').cost, 1);
});

test('skills and languages survive the colons', () => {
  const sb = aboleth();
  assert.deepEqual(sb.skills, { his: 12, prc: 10 });
  assert.equal(sb.telepathy, 120);
  assert.equal(sb.senses.darkvision, 120);
});

/* --- Einzelteile --- */

test('German damage is one word, type and all', () => {
  assert.equal(parseDamage('Treffer: 4 (1d4 + 2) Stichschaden.')[0].type, 'piercing');
  assert.equal(parseDamage('Treffer: 12 (2d6 + 5) Wuchtschaden.')[0].type, 'bludgeoning');
  assert.equal(parseDamage('Treffer: 7 (2d6) Feuerschaden.')[0].type, 'fire');
  // Written apart it has to work too.
  assert.equal(parseDamage('erleidet 10 (3d6) psychischen Schaden')[0].type, 'psychic');
});

test('both ways of writing a saving throw are found', () => {
  assert.deepEqual(parseSave('muss einen Rettungswurf auf Konstitution mit SG 14 machen'),
    { dc: 14, ability: 'con' });
  assert.deepEqual(parseSave('muss einen SG 14 Rettungswurf auf Weisheit bestehen'),
    { dc: 14, ability: 'wis' });
  assert.deepEqual(parseSave('DC 13 Dexterity saving throw'), { dc: 13, ability: 'dex' });
});

test('German uses and recharges are understood', () => {
  assert.deepEqual(parseUses('Versklaven (3/Tag)'),
    { type: 'per', count: 3, period: 'day' });
  assert.deepEqual(parseUses('Feueratem (Aufladung 5-6)'),
    { type: 'recharge', min: 5, max: 6 });
});

test('the German attack line is recognised in both spellings', () => {
  // The books hyphenate, mythical.ink does not.
  assert.equal(parseAttack('Nahkampf-Waffenangriff: +4 zum Treffen').toHit, 4);
  assert.equal(parseAttack('Nahkampfangriff: +9 zum Treffen').toHit, 9);
  assert.equal(parseAttack('Fernkampf-Waffenangriff: +3 zum Treffen').attackKind, 'ranged');
  assert.equal(parseAttack('Nah- oder Fernkampf-Waffenangriff: +4 zum Treffen').orRanged, true);
});

/* --- Vielseitige Waffen --- */

const SPEAR_EN = [
  'Spearman', 'Medium humanoid, neutral', 'Armor Class 12',
  'Hit Points 11 (2d8+2)', 'Speed 30 ft.', 'STR DEX CON INT WIS CHA',
  '14 (+2) 11 (+0) 12 (+1) 10 (+0) 10 (+0) 10 (+0)', 'Challenge 1/8 (25 XP)',
  'Actions',
  'Spear. Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 '
    + '(1d6 + 2) piercing damage, or 6 (1d8 + 2) piercing damage if used with two hands.',
].join('\n');

test('a versatile weapon does not deal its two-handed damage twice', () => {
  /*
   * The alternative replaces the base roll, it does not come on top of it.
   * Read as a second damage part, every versatile weapon - spear, longsword,
   * warhammer - hit for both at once. None of the English stat blocks we had
   * carried a versatile weapon, which is why this went unseen.
   */
  for (const text of [SPEAR_EN, read('de/gnoll.txt')]) {
    const actor = convert(text).actor;
    const item = actor.items.find((i) => /spear|speer/i.test(i.name));
    const activity = Object.values(item.system.activities)[0];
    assert.equal(item.system.damage.base.denomination, 6, 'Grundschaden');
    assert.equal(item.system.damage.versatile.denomination, 8, 'vielseitig');
    assert.deepEqual(activity.damage.parts, [], 'kein zusätzlicher Schadensteil');
  }
});

/* --- Die Prüfung schweigt --- */

test('neither German stat block sets off a check', () => {
  for (const f of ['de/gnoll.txt', 'de/aboleth.txt']) {
    assert.deepEqual(checkStatblock(parseStatblock(read(f))), [], `${f}`);
  }
});

/* --- Englisch bleibt unberührt --- */

test('the English stat blocks read exactly as before', () => {
  // The German words are alternatives beside the English ones, never
  // instead of them.
  const boss = parseStatblock(read('goblin-boss.txt'));
  assert.equal(boss.name, 'Goblin Boss');
  assert.equal(boss.ac.value, 17);
  assert.equal(boss.speed.walk, 30);
  assert.equal(boss.abilities.dex.score, 14);
  assert.deepEqual(boss.unparsed, []);
});
