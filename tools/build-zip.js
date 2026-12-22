'use strict';

/*
 * Packs module/ into the zip a Foundry release serves.
 *
 * Written by hand rather than shelled out to a zip tool, for one reason:
 * the zip format wants forward slashes in its names, and Windows' own
 * Compress-Archive writes backslashes. A module packed that way can land in
 * Foundry as a single file called "scripts\mob-konverter.js" instead of a
 * scripts folder, and nothing loads.
 *
 * Only what the module needs goes in, and it goes in flat: module.json at
 * the top, because Foundry unpacks the archive straight into
 * modules/<id>/.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'module');
const TARGET = path.join(ROOT, 'mob-konverter.zip');

/** Every file under dir, as paths relative to it, with forward slashes. */
function filesUnder(dir, prefix = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...filesUnder(path.join(dir, entry.name), rel));
    else out.push(rel);
  }
  return out;
}

/*
 * A fixed timestamp. The same sources then give byte-for-byte the same zip,
 * so a release can be checked against a rebuild.
 */
const DOS_TIME = 0;
const DOS_DATE = 0x2821; // 1. Januar 2000

function build() {
  const names = filesUnder(SOURCE);
  if (!names.includes('module.json')) throw new Error('module.json fehlt in module/');

  const teile = [];
  const verzeichnis = [];
  let offset = 0;

  for (const name of names) {
    const roh = fs.readFileSync(path.join(SOURCE, name));
    const gepackt = zlib.deflateRawSync(roh, { level: 9 });
    const crc = zlib.crc32(roh);
    const nameBuf = Buffer.from(name, 'utf8');

    const kopf = Buffer.alloc(30);
    kopf.writeUInt32LE(0x04034b50, 0);
    kopf.writeUInt16LE(20, 4);          // benötigte Fassung
    kopf.writeUInt16LE(0x0800, 6);      // Namen sind UTF-8
    kopf.writeUInt16LE(8, 8);           // deflate
    kopf.writeUInt16LE(DOS_TIME, 10);
    kopf.writeUInt16LE(DOS_DATE, 12);
    kopf.writeUInt32LE(crc, 14);
    kopf.writeUInt32LE(gepackt.length, 18);
    kopf.writeUInt32LE(roh.length, 22);
    kopf.writeUInt16LE(nameBuf.length, 26);
    kopf.writeUInt16LE(0, 28);

    teile.push(kopf, nameBuf, gepackt);

    const eintrag = Buffer.alloc(46);
    eintrag.writeUInt32LE(0x02014b50, 0);
    eintrag.writeUInt16LE(20, 4);
    eintrag.writeUInt16LE(20, 6);
    eintrag.writeUInt16LE(0x0800, 8);
    eintrag.writeUInt16LE(8, 10);
    eintrag.writeUInt16LE(DOS_TIME, 12);
    eintrag.writeUInt16LE(DOS_DATE, 14);
    eintrag.writeUInt32LE(crc, 16);
    eintrag.writeUInt32LE(gepackt.length, 20);
    eintrag.writeUInt32LE(roh.length, 24);
    eintrag.writeUInt16LE(nameBuf.length, 28);
    eintrag.writeUInt32LE(offset, 42);
    verzeichnis.push(Buffer.concat([eintrag, nameBuf]));

    offset += kopf.length + nameBuf.length + gepackt.length;
  }

  const verz = Buffer.concat(verzeichnis);
  const ende = Buffer.alloc(22);
  ende.writeUInt32LE(0x06054b50, 0);
  ende.writeUInt16LE(names.length, 8);
  ende.writeUInt16LE(names.length, 10);
  ende.writeUInt32LE(verz.length, 12);
  ende.writeUInt32LE(offset, 16);

  fs.writeFileSync(TARGET, Buffer.concat([...teile, verz, ende]));

  const kb = (fs.statSync(TARGET).size / 1024).toFixed(1);
  console.log(`  mob-konverter.zip geschrieben (${kb} KB, ${names.length} Dateien)`);
  for (const n of names) console.log(`    ${n}`);
}

build();
