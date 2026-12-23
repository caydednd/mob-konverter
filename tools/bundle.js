'use strict';

/**
 * Packs the src/ modules into one piece of code that runs anywhere, with a
 * loader small enough to read in a sitting.
 *
 * Both the web page and the Foundry module are built from this, so neither
 * carries its own copy of the parser: there is one source, and the tests run
 * against that same source.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

/** Dependencies first: a module may only require ones listed before it. */
const MODULES = [
  'vocab', 'units', 'constants', 'header', 'area', 'actions', 'spells',
  'parser', 'compendium', 'foundry', 'flags', 'effects', 'actor', 'items',
  'checks',
  'split', 'spelltext', 'spellitem', 'spellsplit', 'convert',
  'npcgen',
];

/** A tiny CommonJS loader, enough for our own relative requires. */
const LOADER = `
var __defs = {};
var __cache = {};
function require(name) {
  var key = name.replace(/^\\.\\//, '').replace(/\\.js$/, '');
  if (__cache[key]) return __cache[key].exports;
  if (!__defs[key]) throw new Error('Unbekanntes Modul: ' + name);
  var m = { exports: {} };
  __cache[key] = m;
  __defs[key](m, m.exports, require);
  return m.exports;
}`.trim();

function bundle() {
  const parts = [LOADER];
  for (const name of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'src', `${name}.js`), 'utf8');
    parts.push(
      `__defs[${JSON.stringify(name)}] = function (module, exports, require) {\n${code}\n};`
    );
  }
  return parts.join('\n\n');
}

module.exports = { bundle, MODULES, ROOT };
