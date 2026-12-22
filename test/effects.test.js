'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { parseConditions, effectsFor } = require('../src/effects');
const { parseStatblock } = require('../src/parser');
const { convert } = require('../src/convert');

const FIXTURES = path.join(__dirname, 'fixtures');
const lies = (p) => fs.readFileSync(path.join(FIXTURES, p), 'utf8');

/** Every entry of a stat block, whatever group it sits in. */
function alleEintraege(sb) {
  return ['traits', 'actions', 'bonusActions', 'reactions',
    'legendaryActions', 'mythicActions', 'lairActions', 'villainActions']
    .flatMap((g) => sb[g] || []);
}

test('ein Zustand mit Rettungswurf und Dauer', () => {
  const c = parseConditions(
    'The target must succeed on a DC 11 Constitution saving throw or be '
    + 'poisoned for 1 hour.'
  );
  assert.deepStrictEqual(c, [{
    status: 'poisoned',
    duration: { value: 3600, units: 'seconds', expiry: 'turnStart', expired: false },
  }]);
});

test('dasselbe auf Deutsch, mit "nicht besteht" im Satz', () => {
  // "nicht" verneint hier den Rettungswurf, nicht den Zustand.
  const c = parseConditions(
    'Ein Ziel, das den Rettungswurf nicht besteht, ist für 1 Stunde vergiftet.'
  );
  assert.strictEqual(c.length, 1);
  assert.strictEqual(c[0].status, 'poisoned');
  assert.strictEqual(c[0].duration.value, 3600);
});

test('"bis zum Ende seines nächsten Zuges" wird zur Runde', () => {
  const en = parseConditions('The creature is blinded until the end of its next turn.');
  assert.deepStrictEqual(en[0].duration,
    { value: 1, units: 'rounds', expiry: 'turnEnd', expired: false });

  const de = parseConditions(
    'Die Kreatur ist bis zum Ende seines nächsten Zuges geblendet.'
  );
  assert.strictEqual(de[0].status, 'blinded');
  assert.strictEqual(de[0].duration.units, 'rounds');
});

test('ohne Zeitangabe bleibt die Dauer offen', () => {
  const c = parseConditions('The target is grappled (escape DC 14).');
  assert.deepStrictEqual(c, [{ status: 'grappled', duration: null }]);
});

/*
 * Das Netz gegen Fehlalarme. Ein Statblock nennt einen Zustand weit öfter,
 * als er ihn auferlegt: er ist immun dagegen, er endet, er gilt als Vorteil
 * beim Rettungswurf. Jeder dieser Sätze darf nichts erzeugen.
 */
test('Verneinungen erzeugen keinen Zustand', () => {
  const stumm = [
    'The dragon is immune to the poisoned condition.',
    'Der Drache ist immun gegen vergiftet.',
    'The target is no longer frightened.',
    'Das Ziel ist nicht mehr verängstigt.',
    'Das Ziel ist nicht vergiftet.',
    'The creature cannot be charmed.',
    'Zustandsimmunitäten vergiftet, bezaubert, verängstigt',
    'The drow has advantage on saving throws against being charmed.',
  ];
  for (const satz of stumm) {
    assert.deepStrictEqual(parseConditions(satz), [], satz);
  }
});

test('kein Buch-Statblock erzeugt einen Zustand, den er nicht auferlegt', () => {
  // Von allen vorhandenen Vorlagen legt nur der Aboleth einen Zustand auf.
  const erwartet = { 'de/aboleth.txt': ['charmed'], 'de/sumpfnatter.txt': ['poisoned', 'prone'] };

  for (const sub of ['', 'de']) {
    const dir = path.join(FIXTURES, sub);
    if (!fs.existsSync(dir)) continue;
    for (const datei of fs.readdirSync(dir).filter((f) => f.endsWith('.txt'))) {
      const rel = sub ? `${sub}/${datei}` : datei;
      const sb = parseStatblock(lies(rel));
      const gefunden = alleEintraege(sb)
        .flatMap((e) => parseConditions(e.text).map((c) => c.status))
        .sort();
      assert.deepStrictEqual(gefunden, (erwartet[rel] || []).sort(), rel);
    }
  }
});

test('der Effekt hat die Form, die dnd5e speichert', () => {
  const { effects, refs } = effectsFor({
    name: 'Giftbiss',
    text: 'Das Ziel ist für 1 Minute vergiftet.',
    save: { dc: 12, ability: 'con' },
  });

  assert.strictEqual(effects.length, 1);
  const e = effects[0];
  assert.deepStrictEqual(e.statuses, ['poisoned']);
  // Am Item aus, ohne Übertragung: der Beißer ist nicht selbst vergiftet.
  assert.strictEqual(e.disabled, true);
  assert.strictEqual(e.transfer, false);
  assert.strictEqual(e.duration.value, 60);
  assert.strictEqual(e.duration.units, 'seconds');

  // Der Verweis trägt nur die Kennung - und onSave, weil es einen Wurf gibt.
  assert.deepStrictEqual(refs, [{ _id: e._id, level: {}, onSave: false }]);
});

test('ohne Rettungswurf fehlt onSave, so wie bei dnd5e selbst', () => {
  const { refs } = effectsFor({
    name: 'Stoß',
    text: 'The target is knocked prone.',
    save: null,
  });
  assert.deepStrictEqual(refs, [{ _id: refs[0]._id, level: {} }]);
  assert.strictEqual('onSave' in refs[0], false);
});

test('gelähmt bringt kampfunfähig mit, wie die Regeln es sagen', () => {
  const { effects } = effectsFor({
    name: 'Blick',
    text: 'The target is paralyzed for 1 minute.',
    save: { dc: 15, ability: 'con' },
  });
  assert.deepStrictEqual(effects[0].statuses, ['paralyzed', 'incapacitated']);
});

test('die Effekte hängen am Item und werden von jeder Aktivität verwiesen', () => {
  const r = convert(lies('de/sumpfnatter.txt'));
  const biss = r.actor.items.find((i) => i.name === 'Giftbiss');

  assert.strictEqual(biss.effects.length, 1);
  assert.deepStrictEqual(biss.effects[0].statuses, ['poisoned']);

  const id = biss.effects[0]._id;
  const aktivitaeten = Object.values(biss.system.activities);
  assert.ok(aktivitaeten.length >= 1);
  for (const a of aktivitaeten) {
    assert.ok(a.effects.some((ref) => ref._id === id),
      `Aktivität ${a.type} verweist nicht auf den Effekt`);
  }
});

/*
 * Dieser Fehler hat nichts mit Zuständen zu tun, fiel aber beim Bauen auf:
 * die Umbruchzeile eines Eintrags begann mit "Ziel." und wurde als neuer
 * Eintrag gelesen. Die Natter bekam eine Waffe namens "Ziel".
 */
test('ein Umbruch mitten im Eintrag erzeugt keinen Eintrag', () => {
  const r = convert(lies('de/sumpfnatter.txt'));
  const namen = r.actor.items.map((i) => i.name);
  assert.deepStrictEqual(namen, ['Giftbiss', 'Schwanzschlag']);
  assert.ok(!namen.includes('Ziel'));
});

test('eine unlesbare Zeile verschluckt den Eintrag danach nicht', () => {
  // Die Regel oben gilt nur, solange ein Eintrag offen ist.
  const sb = parseStatblock(
    'Broken Orc\nMedium humanoid (orc), chaotic evil\nAC 13\nHP 15 (2d8 + 6)\n'
    + 'Speed 30 ft.\nSTR DEX CON INT WIS CHA\n'
    + '16 (+3) 12 (+1) 16 (+3) 7 (-2) 11 (+0) 10 (+0)\nChallenge 1/2 (100 XP)\n'
    + 'eine zeile die nirgends hingehoert\n'
    + 'Aggressive. As a bonus action, the orc can move toward a hostile creature.\n'
  );
  assert.deepStrictEqual(sb.unparsed, ['eine zeile die nirgends hingehoert']);
  assert.strictEqual(sb.traits[0].name, 'Aggressive');
});
