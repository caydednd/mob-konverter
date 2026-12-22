'use strict';

/**
 * Packs the converter into a single HTML file so it runs in a browser with no
 * install. The parser is not duplicated: this reads the very same files the
 * command line, the tests and the Foundry module use.
 */

const fs = require('fs');
const path = require('path');
const { bundle, MODULES, ROOT } = require('./bundle');

function main() {
  const template = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
  if (!template.includes('/*__BUNDLE__*/')) {
    console.error('Platzhalter /*__BUNDLE__*/ fehlt in tools/template.html');
    process.exit(1);
  }

  /*
   * A replacement function, not a string: in a string, "$&" means the match
   * and "$'" means everything after it. The source carries both - vocab.js
   * escapes regex characters with '\\$&' - and as a string the bundle pasted
   * the rest of the page back into itself, three times over.
   */
  const code = bundle();
  const html = template.replace('/*__BUNDLE__*/', () => code);
  const target = path.join(ROOT, 'web', 'index.html');

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, html, 'utf8');

  const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
  console.log(`  web/index.html geschrieben (${kb} KB, ${MODULES.length} Module)`);
}

main();
