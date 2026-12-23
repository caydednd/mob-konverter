'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { generateNpc, generatorOptions, ROLES, RACES } = require('../src/npcgen');
const { parseStatblock } = require('../src/parser');
const { checkStatblock } = require('../src/checks');
const { convert } = require('../src/convert');

/*
 * The generator's one promise is that what it writes reads back cleanly: a
 * rolled NPC has to survive the parser and the checks exactly like a stat
 * block out of a book. Everything below is that promise, taken apart.
 *
 * The numbers are the part worth testing. A name drawn from a list cannot be
 * wrong, but hit points that do not follow from the hit dice, or a passive
 * Perception that does not follow from Wisdom, would reach the sheet as a
 * creature nobody notices is broken - and those are exactly the findings
 * checks.js produces, so the checks are the test.
 */

const read = (text) => checkStatblock(parseStatblock(text));

/* --- Wiederholbarkeit --- */

test('derselbe Seed gibt denselben NPC', () => {
  const a = generateNpc({ seed: 4711 });
  const b = generateNpc({ seed: 4711 });
  assert.equal(a.text, b.text);
  assert.deepEqual(a.meta, b.meta);
});

test('verschiedene Seeds geben verschiedene NPCs', () => {
  const texte = new Set();
  for (let seed = 1; seed <= 20; seed++) texte.add(generateNpc({ seed }).text);
  assert.ok(texte.size >= 18, `nur ${texte.size} von 20 unterschiedlich`);
});

test('kleine Seeds landen nicht alle auf demselben Listeneintrag', () => {
  // Ohne Durchmischung gaben 1, 2 und 3 dreimal denselben Goblin.
  const arten = new Set();
  for (let seed = 1; seed <= 12; seed++) arten.add(generateNpc({ seed }).meta.race);
  assert.ok(arten.size > 3, `nur ${arten.size} verschiedene Völker`);
});

/* --- Die Wünsche werden befolgt --- */

test('gewählte Art, gewähltes Volk und gewählter HG kommen auch heraus', () => {
  for (const role of Object.keys(ROLES)) {
    for (const race of Object.keys(RACES)) {
      const { meta } = generateNpc({ role, race, cr: 1, seed: 3 });
      assert.equal(meta.role, role);
      assert.equal(meta.race, race);
      assert.equal(meta.cr, 1);
    }
  }
});

test('ohne Wunsch bleibt die Art im Rahmen ihrer Herausforderungsgrade', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { meta } = generateNpc({ seed });
    assert.ok(ROLES[meta.role].crs.includes(meta.cr),
      `${meta.role} mit HG ${meta.cr}`);
  }
});

test('Monster bekommen ohne Wunsch ein Volk aus dem Monster-Vorrat', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const { meta } = generateNpc({ role: 'monster', seed });
    assert.ok(RACES[meta.race].pools.includes('monster'),
      `${meta.race} gehört nicht zum Monster-Vorrat`);
  }
});

/* --- Der Text liest sich zurück --- */

test('jede Kombination aus Art und Volk wird fehlerfrei gelesen', () => {
  for (const role of Object.keys(ROLES)) {
    for (const race of Object.keys(RACES)) {
      for (const seed of [1, 17, 99]) {
        const { text, meta } = generateNpc({ role, race, seed });
        const sb = parseStatblock(text);

        assert.equal(sb.name, meta.name, `Name verloren: ${role}/${race}`);
        assert.ok(sb.ac.value !== null, `keine RK: ${role}/${race}`);
        assert.ok(sb.hp.average !== null, `keine TP: ${role}/${race}`);
        assert.equal(Object.keys(sb.abilities).length, 6, `Attribute: ${role}/${race}`);
        assert.ok(sb.cr !== null, `kein HG: ${role}/${race}`);
        assert.ok(sb.actions.length >= 1, `keine Aktion: ${role}/${race}`);
        assert.deepEqual(sb.unparsed, [],
          `nicht zugeordnete Zeile bei ${role}/${race}/${seed}`);
      }
    }
  }
});

test('die Prüfung schweigt bei jedem gewürfelten NPC', () => {
  for (const role of Object.keys(ROLES)) {
    for (const race of Object.keys(RACES)) {
      for (const seed of [2, 23, 240]) {
        const { text } = generateNpc({ role, race, seed });
        const findings = read(text);
        assert.deepEqual(findings.map((f) => `${f.level}: ${f.title}`), [],
          `${role}/${race}/${seed}:\n${text}`);
      }
    }
  }
});

test('auch bei jedem wählbaren HG schweigt die Prüfung', () => {
  for (const { value } of generatorOptions().crs) {
    for (const role of Object.keys(ROLES)) {
      const { text } = generateNpc({ role, cr: value, seed: 8 });
      assert.deepEqual(read(text).map((f) => f.title), [], `HG ${value} / ${role}`);
    }
  }
});

/* --- Die Zahlen stimmen gegeneinander --- */

test('Trefferpunkte folgen aus Würfeln und Konstitution', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const sb = parseStatblock(generateNpc({ seed }).text);
    const m = /^(\d+)d(\d+)(?:\s*([+-])\s*(\d+))?$/.exec(sb.hp.formula);
    assert.ok(m, `Formel nicht lesbar: ${sb.hp.formula}`);

    const [, count, die, sign, bonus] = m;
    const erwartet = Math.floor((Number(count) * (Number(die) + 1)) / 2)
      + (sign ? (sign === '-' ? -1 : 1) * Number(bonus) : 0);
    assert.equal(sb.hp.average, erwartet, `TP passen nicht zu ${sb.hp.formula}`);

    // Der Bonus ist das Konstitutionsmodifikator mal Würfelzahl.
    const konMod = sb.abilities.con.mod;
    const gezeigt = sign ? (sign === '-' ? -1 : 1) * Number(bonus) : 0;
    assert.equal(gezeigt, konMod * Number(count),
      `TP-Bonus passt nicht zu KON ${sb.abilities.con.value}`);
  }
});

test('der Angriffsbonus folgt aus Attribut und Übungsbonus', () => {
  const { pbForCr } = require('../src/constants');
  for (let seed = 1; seed <= 40; seed++) {
    const sb = parseStatblock(generateNpc({ seed }).text);
    const pb = pbForCr(sb.cr);
    for (const action of sb.actions) {
      if (!action.attack) continue;
      const str = sb.abilities.str.mod;
      const dex = sb.abilities.dex.mod;
      assert.ok(
        action.attack.toHit === str + pb || action.attack.toHit === dex + pb,
        `"${action.name}" trifft mit ${action.attack.toHit}, erwartet `
          + `${str + pb} (STR) oder ${dex + pb} (GES)`
      );
    }
  }
});

test('jeder Angriff richtet Schaden an und hat eine Reichweite', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const sb = parseStatblock(generateNpc({ seed }).text);
    const angriffe = sb.actions.filter((a) => a.attack);
    assert.ok(angriffe.length >= 1, 'kein einziger Angriff');
    for (const a of angriffe) {
      assert.ok(a.attack.damage.length, `"${a.name}" ohne Schaden`);
      assert.ok(a.attack.range.reach !== null || a.attack.range.value !== null,
        `"${a.name}" ohne Reichweite`);
    }
  }
});

/* --- Und am Ende steht ein Foundry-NPC --- */

test('aus dem gewürfelten Text wird ein vollständiger Actor', () => {
  const { text, meta } = generateNpc({ role: 'haendler', race: 'zwerg', seed: 12 });
  const { actor, findings } = convert(text);

  assert.deepEqual(findings, []);
  assert.equal(actor.name, meta.name);
  assert.equal(actor.type, 'npc');
  assert.ok(actor.system.attributes.hp.max > 0);
  assert.ok(actor.items.length >= 2, 'weder Eigenschaften noch Angriffe als Items');

  // Der Laden steht als Eigenschaft auf dem Blatt, nicht nur in der Antwort.
  assert.ok(actor.items.some((i) => i.name === 'Laden'),
    'die Eigenschaft "Laden" fehlt beim Händler');
});

test('ein Händler bekommt einen Laden, ein Monster nicht', () => {
  const haendler = generateNpc({ role: 'haendler', seed: 5 }).text;
  assert.match(haendler, /^Laden\. /m);
  assert.match(haendler, /^Feilschen\. /m);

  const monster = generateNpc({ role: 'monster', race: 'bestie', seed: 5 }).text;
  assert.doesNotMatch(monster, /^Laden\. /m);
  assert.match(monster, /^Woher sie kommt\. /m);
});

test('die Beschreibung nennt Auftreten, Antrieb und Geheimnis', () => {
  const text = generateNpc({ role: 'stadtvolk', seed: 77 }).text;
  for (const feld of ['Auftreten', 'Eigenart', 'Antrieb', 'Geheimnis']) {
    assert.match(text, new RegExp(`^${feld}\\. `, 'm'), `${feld} fehlt`);
  }
});

/* --- Was die Oberfläche braucht --- */

test('die Oberfläche bekommt alle Arten, Völker und Grade', () => {
  const o = generatorOptions();
  assert.deepEqual(o.roles.map((r) => r.key).sort(), Object.keys(ROLES).sort());
  assert.deepEqual(o.races.map((r) => r.key).sort(), Object.keys(RACES).sort());
  assert.ok(o.crs.length >= 6);

  // Jedes Volk steht in mindestens einem Vorrat, sonst wäre es unerreichbar.
  for (const race of o.races) {
    assert.ok(race.pools.length, `${race.key} gehört zu keinem Vorrat`);
  }
  // Jede Art hat einen Vorrat, der nicht leer ist.
  for (const key of Object.keys(ROLES)) {
    const pool = ROLES[key].pool;
    assert.ok(o.races.some((r) => r.pools.includes(pool)),
      `für ${key} gibt es kein Volk im Vorrat "${pool}"`);
  }
});

test('ein unbekannter Wunsch würfelt, statt zu scheitern', () => {
  assert.doesNotThrow(() => generateNpc({ role: 'gibtsnicht', race: 'auchnicht', seed: 1 }));
  const { meta } = generateNpc({ role: 'gibtsnicht', race: 'auchnicht', seed: 1 });
  assert.ok(ROLES[meta.role], 'keine gültige Art gewürfelt');
  assert.ok(RACES[meta.race], 'kein gültiges Volk gewürfelt');
});
