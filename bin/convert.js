#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { convertAll } = require('../src/convert');

function usage() {
  console.log(`statblock2foundry - Statblock-Text zu Foundry-NPC

  node bin/convert.js <datei.txt> [-o <ziel>]
  node bin/convert.js -            Statblock von der Standardeingabe lesen

Stehen mehrere Statblöcke in der Datei, werden sie einzeln umgewandelt.
Getrennt wird an der Typzeile ("Large celestial, lawful good") oder an einer
Zeile aus drei Strichen, wenn eine da ist.

Ohne -o landet alles in out/<Name>.json. Bei mehreren Kreaturen ist -o der
Zielordner, bei einer die Zieldatei.
`);
}

/** A tiny word wrapper, so long explanations stay readable in a terminal. */
function wrap(text, width) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    if (line && (line + ' ' + word).length > width) { out.push(line); line = word; }
    else line = line ? line + ' ' + word : word;
  }
  if (line) out.push(line);
  return out;
}

function printFindings(findings, indent) {
  for (const f of findings) {
    const mark = f.level === 'error' ? '!!' : ' *';
    console.log(`${indent}${mark} ${f.title}`);
    for (const line of wrap(f.detail, 66)) console.log(`${indent}     ${line}`);
  }
}

/** The full report, for a file that holds a single creature. */
function reportOne(sb, findings, target) {
  const count = (f) => (sb[f] || []).length;
  console.log(`\n  ${sb.name}`);
  console.log(`  ${'-'.repeat(sb.name.length)}`);
  console.log(`  HG ${sb.cr ?? '?'}  RK ${sb.ac.value ?? '?'}  TP ${sb.hp.average ?? '?'}  UB +${sb.pb}`);
  console.log(`  Eigenschaften ${count('traits')} | Aktionen ${count('actions')} | ` +
    `Bonus ${count('bonusActions')} | Reaktionen ${count('reactions')} | ` +
    `Legendär ${count('legendaryActions')}`);

  for (const sc of sb.spellcasting) {
    const head = sc.innate ? 'Angeborenes Zaubern' : 'Zauberwirken';
    console.log(`\n  ${head}: ${sc.ability || '?'}, SG ${sc.dc ?? '?'}` +
      (sc.attack === null ? '' : `, Angriff +${sc.attack}`) +
      (sc.casterLevel ? `, Grad ${sc.casterLevel}` : ''));
    for (const g of sc.groups) {
      const label = g.mode === 'prepared'
        ? (g.level === 0 ? 'Zaubertricks' : `${g.level}. Grad (${g.slots})`)
        : g.mode === 'atwill' ? 'Nach Belieben'
          : `${g.perDay}/Tag${g.each ? ' je' : ''}`;
      console.log(`    ${label.padEnd(20)}${g.spells.map((s) => s.name).join(', ')}`);
    }
  }

  if (sb.unparsed.length) {
    console.log(`\n  Nicht zugeordnet (${sb.unparsed.length} Zeilen):`);
    for (const line of sb.unparsed) console.log(`    ? ${line}`);
  }

  if (findings.length) {
    const errors = findings.filter((f) => f.level === 'error').length;
    console.log(`\n  Prüfung: ${findings.length} Befund(e)` +
      (errors ? `, davon ${errors} schwerwiegend` : ''));
    printFindings(findings, '  ');
  } else {
    console.log('\n  Prüfung: nichts auffällig.');
  }

  console.log(`\n  -> ${target}`);
  console.log('     In Foundry: Rechtsklick im Actors-Reiter -> Import Data\n');
}

/** One line per creature, for a file that holds several. */
function reportMany(results, targets) {
  console.log(`\n  ${results.length} Kreaturen erkannt\n`);

  const width = Math.max(...results.map((r) => r.statblock.name.length));
  results.forEach((r, i) => {
    const sb = r.statblock;
    const no = String(i + 1).padStart(2, ' ');
    console.log(`  ${no}. ${sb.name.padEnd(width)}  HG ${String(sb.cr ?? '?').padStart(4)}` +
      `  RK ${String(sb.ac.value ?? '?').padStart(3)}` +
      `  TP ${String(sb.hp.average ?? '?').padStart(4)}` +
      `  -> ${targets[i]}`);
    if (sb.unparsed.length) {
      console.log(`       ? ${sb.unparsed.length} Zeile(n) nicht zugeordnet`);
    }
    printFindings(r.findings, '      ');
  });

  const withFindings = results.filter((r) => r.findings.length);
  const errors = results.reduce(
    (n, r) => n + r.findings.filter((f) => f.level === 'error').length, 0);

  console.log(`\n  ${results.length} Datei(en) geschrieben.`);
  if (withFindings.length) {
    console.log(`  Prüfung: Befunde bei ${withFindings.length} von ${results.length} ` +
      `Kreaturen` + (errors ? `, ${errors} davon schwerwiegend` : '') + '.');
  } else {
    console.log('  Prüfung: nichts auffällig.');
  }
  console.log('  In Foundry: Rechtsklick im Actors-Reiter -> Import Data\n');
}

/** The level and school of a spell, written out for the report. */
const SCHOOL_NAMES = {
  abj: 'Bannmagie', con: 'Beschwörung', div: 'Erkenntnismagie',
  enc: 'Verzauberung', evo: 'Hervorrufung', ill: 'Illusion',
  nec: 'Nekromantie', trs: 'Verwandlung',
};

function spellLine(sp) {
  const grad = sp.level === 0 ? 'Zaubertrick' : `${sp.level}. Grad`;
  const schule = SCHOOL_NAMES[sp.school] || sp.school || '?';
  return `${grad}, ${schule}`;
}

/** What the spell actually does, named by the activity it will get. */
function spellEffect(sp) {
  const parts = [];
  if (sp.attack) parts.push(sp.attack.kind === 'ranged' ? 'Fernkampfangriff' : 'Nahkampfangriff');
  if (sp.save) parts.push(`Rettungswurf ${sp.save.ability.toUpperCase()}`);
  if (sp.healing) parts.push(`Heilung ${sp.healing.formula}`);
  for (const d of sp.damage) parts.push(`${d.formula} ${d.type}`);
  if (sp.area) parts.push(`${sp.area.size} ft ${sp.area.type}`);
  return parts.length ? parts.join(', ') : 'nur Beschreibung';
}

function reportOneSpell(sp, findings, target) {
  console.log(`\n  ${sp.name}`);
  console.log(`  ${'-'.repeat(sp.name.length)}`);
  console.log(`  ${spellLine(sp)}`);
  console.log(`  Zeitaufwand ${sp.activation.value || 1} ${sp.activation.type || "?"}`
    + `  |  Reichweite ${sp.range.value !== null ? sp.range.value + ' ft' : sp.range.units}`
    + `  |  Dauer ${sp.duration.value !== null ? sp.duration.value + ' ' : ''}${sp.duration.units}`);

  const komp = [];
  if (sp.components.vocal) komp.push('V');
  if (sp.components.somatic) komp.push('G');
  if (sp.components.material) komp.push('M');
  if (sp.concentration) komp.push('Konzentration');
  if (sp.ritual) komp.push('Ritual');
  console.log(`  ${komp.join(', ') || 'keine Komponenten'}`
    + (sp.components.materials ? ` (${sp.components.materials})` : ''));
  console.log(`  Wirkung: ${spellEffect(sp)}`);

  if (sp.unparsed.length) {
    console.log(`\n  Nicht erkannt:`);
    for (const line of sp.unparsed) console.log(`    ? ${line}`);
  }

  if (findings.length) {
    const errors = findings.filter((f) => f.level === 'error').length;
    console.log(`\n  Prüfung: ${findings.length} Befund(e)`
      + (errors ? `, davon ${errors} schwerwiegend` : ''));
    printFindings(findings, '  ');
  } else {
    console.log('\n  Prüfung: nichts auffällig.');
  }

  console.log(`\n  -> ${target}`);
  console.log('     In Foundry: Zauber im Items-Reiter anlegen -> Import Data\n');
}

function reportManySpells(results, targets) {
  console.log(`\n  ${results.length} Zauber erkannt\n`);
  const width = Math.max(...results.map((r) => r.spell.name.length));
  results.forEach((r, i) => {
    const sp = r.spell;
    const no = String(i + 1).padStart(2, ' ');
    console.log(`  ${no}. ${sp.name.padEnd(width)}  ${spellLine(sp).padEnd(24)}`
      + `  -> ${targets[i]}`);
    printFindings(r.findings, '      ');
  });

  const withFindings = results.filter((r) => r.findings.length);
  console.log(`\n  ${results.length} Datei(en) geschrieben.`);
  if (withFindings.length) {
    console.log(`  Prüfung: Befunde bei ${withFindings.length} von ${results.length} Zaubern.`);
  } else {
    console.log('  Prüfung: nichts auffällig.');
  }
  console.log('  In Foundry: Zauber im Items-Reiter anlegen -> Import Data\n');
}

function safeName(name) {
  return name.replace(/[^A-Za-z0-9äöüÄÖÜß -]/g, '').trim() || 'npc';
}

/**
 * A file name per creature, kept apart from the others in this run.
 *
 * Two creatures of the same name turn up more often than one would think -
 * "Mage" appears in several books - and without this the second would
 * silently replace the first.
 */
function targetFor(name, dir, taken) {
  const base = safeName(name);
  let candidate = base;
  let n = 2;
  while (taken.has(candidate.toLowerCase())) candidate = `${base} ${n++}`;
  taken.add(candidate.toLowerCase());
  return path.join(dir, `${candidate}.json`);
}

function write(target, actor) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const replaced = fs.existsSync(target);
  fs.writeFileSync(target, JSON.stringify(actor, null, 2) + '\n', 'utf8');
  return replaced;
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length || args[0] === '-h' || args[0] === '--help') {
    usage();
    process.exit(args.length ? 0 : 1);
  }

  const outFlag = args.indexOf('-o');
  const explicit = outFlag !== -1 ? args[outFlag + 1] : null;
  const input = args[0];

  const text = input === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(input, 'utf8');
  const results = convertAll(text);

  const spells = results.length > 0 && results[0].kind === 'spell';
  const nameOf = (r) => (spells ? r.spell.name : r.statblock.name);
  const docOf = (r) => (spells ? r.item : r.actor);

  if (!results.length || !nameOf(results[0])) {
    console.error('Nichts erkannt - ist die erste Zeile der Name?');
    process.exit(1);
  }

  if (results.length === 1) {
    const target = explicit || path.join('out', `${safeName(nameOf(results[0]))}.json`);
    if (write(target, docOf(results[0]))) {
      console.log(`\n  Hinweis: ${target} wurde überschrieben.`);
    }
    if (spells) reportOneSpell(results[0].spell, results[0].findings, target);
    else reportOne(results[0].statblock, results[0].findings, target);
    return;
  }

  // With several creatures -o names the folder, not the file.
  const dir = explicit || 'out';
  const taken = new Set();
  const targets = results.map((r) => targetFor(nameOf(r), dir, taken));
  const replaced = results.map((r, i) => write(targets[i], docOf(r))).filter(Boolean).length;

  if (replaced) console.log(`\n  Hinweis: ${replaced} vorhandene Datei(en) überschrieben.`);
  if (spells) reportManySpells(results, targets);
  else reportMany(results, targets);
}

main();
