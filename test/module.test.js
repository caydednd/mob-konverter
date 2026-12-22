'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { bundle, MODULES } = require('../tools/bundle');

const ROOT = path.join(__dirname, '..');

/*
 * The dialog itself only runs inside Foundry, so it is checked by hand there.
 * What can be checked here is the part that breaks silently: the bundle. A
 * module missing from the list, or listed after something that requires it,
 * makes a file that loads without complaint and then fails at the first
 * click.
 */

test('das Bündel ist gültiges JavaScript', () => {
  const code = bundle();
  assert.doesNotThrow(() => new vm.Script(code, { filename: 'bundle.js' }));
});

test('jedes src-Modul steht in der Liste', () => {
  const dateien = fs.readdirSync(path.join(ROOT, 'src'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => f.replace(/\.js$/, ''));

  for (const name of dateien) {
    assert.ok(MODULES.includes(name), `${name}.js fehlt in tools/bundle.js`);
  }
  assert.strictEqual(MODULES.length, dateien.length);
});

test('die Reihenfolge stimmt: nichts verlangt ein späteres Modul', () => {
  const platz = new Map(MODULES.map((name, i) => [name, i]));

  for (const [name, i] of platz) {
    const code = fs.readFileSync(path.join(ROOT, 'src', `${name}.js`), 'utf8');
    const re = /require\('\.\/([a-z]+)'\)/g;
    let m;
    while ((m = re.exec(code)) !== null) {
      const gebraucht = m[1];
      assert.ok(platz.has(gebraucht), `${name} verlangt unbekanntes ${gebraucht}`);
      assert.ok(platz.get(gebraucht) < i,
        `${name} steht vor ${gebraucht}, verlangt es aber`);
    }
  }
});

test('das Bündel läuft und wandelt um', () => {
  const code = bundle() + '\nmodule.exports = require("convert");';
  const sandbox = { module: { exports: {} }, console };
  vm.createContext(sandbox);
  new vm.Script(code).runInContext(sandbox);

  const { convertAll } = sandbox.module.exports;
  const ergebnis = convertAll([
    'Goblin',
    'Kleiner Humanoid (Goblinoid), neutral böse',
    'Rüstungsklasse 15',
    'Trefferpunkte 7 (2w6)',
    'Bewegungsrate 9 m',
  ].join('\n'));

  assert.strictEqual(ergebnis.length, 1);
  assert.strictEqual(ergebnis[0].kind, 'statblock');
  assert.strictEqual(ergebnis[0].actor.name, 'Goblin');
  // Im JSON steht die Zahl als Text; dnd5e wandelt sie beim Laden um.
  assert.strictEqual(String(ergebnis[0].actor.system.attributes.movement.walk), '30');
});

test('das gebaute Modul ist vollständig und syntaktisch gültig', () => {
  const dir = path.join(ROOT, 'module');
  if (!fs.existsSync(dir)) return;   // noch nicht gebaut

  for (const datei of ['module.json', 'scripts/mob-konverter.js', 'styles/mob-konverter.css']) {
    assert.ok(fs.existsSync(path.join(dir, datei)), `${datei} fehlt`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
  assert.strictEqual(manifest.id, 'mob-konverter');
  // Die Pfade im Manifest müssen auf vorhandene Dateien zeigen.
  for (const p of manifest.esmodules.concat(manifest.styles)) {
    assert.ok(fs.existsSync(path.join(dir, p)), `${p} aus module.json fehlt`);
  }

  const script = fs.readFileSync(path.join(dir, 'scripts', 'mob-konverter.js'), 'utf8');
  assert.doesNotThrow(() => new vm.Script(script, { filename: 'mob-konverter.js' }));
});
