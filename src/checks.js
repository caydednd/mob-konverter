'use strict';

const { ABILITIES, pbForCr } = require('./constants');

/*
 * Plausibility checks on a parsed stat block.
 *
 * The parser never refuses a line: whatever it cannot read is left empty, and
 * an empty field looks exactly like a creature that genuinely has none. Every
 * serious bug this converter has had was of that shape - a scythe that dealt
 * no damage, a resistance that silently became an immunity - and each one was
 * found by a person reading the sheet afterwards, not by the tool.
 *
 * So these checks ask two questions the parser cannot ask itself: is something
 * missing that an entry of this kind must have, and do the numbers the stat
 * block prints agree with each other? The second kind catches typing and OCR
 * mistakes in the source text, which no amount of parser work can.
 *
 * A finding is never fatal. The conversion still runs; the point is that
 * nobody imports a broken creature without having been told.
 */

/** Average of a dice formula like "12d10 + 48", rounded down as the books do. */
function averageOf(formula) {
  if (!formula) return null;
  let total = 0;
  let sawDice = false;
  const re = /([+-]?)\s*(?:(\d+)d(\d+)|(\d+))/g;
  let m;
  while ((m = re.exec(String(formula).replace(/\s+/g, ''))) !== null) {
    const sign = m[1] === '-' ? -1 : 1;
    if (m[2]) {
      total += sign * Number(m[2]) * ((Number(m[3]) + 1) / 2);
      sawDice = true;
    } else {
      total += sign * Number(m[4]);
    }
  }
  return sawDice ? Math.floor(total) : null;
}

/** Every named entry of the stat block, whichever section it came from. */
function allEntries(sb) {
  return [].concat(
    sb.traits, sb.actions, sb.bonusActions, sb.reactions,
    sb.legendaryActions, sb.lairActions, sb.mythicActions, sb.villainActions
  ).filter((e) => e && e.name);
}

function checkCoreValues(sb, add) {
  if (sb.ac.value === null) {
    add('error', 'Keine Rüstungsklasse',
      'Die Zeile "Armor Class ..." fehlt oder wurde nicht erkannt. '
      + 'Foundry setzt den NPC sonst auf RK 10.');
  }
  if (sb.hp.average === null) {
    add('error', 'Keine Trefferpunkte',
      'Die Zeile "Hit Points ..." fehlt oder wurde nicht erkannt. '
      + 'Der NPC käme mit 10 TP in der Welt an.');
  }

  const have = ABILITIES.filter((k) => sb.abilities[k]);
  if (have.length && have.length < 6) {
    const missing = ABILITIES.filter((k) => !sb.abilities[k]).map((k) => k.toUpperCase());
    add('error', `${missing.length} Attribut(e) fehlen`,
      `Nicht gelesen: ${missing.join(', ')}. Diese stehen auf 10, was Würfe, `
      + 'Rettungswürfe und Schadensboni verfälscht.');
  } else if (!have.length) {
    add('error', 'Keine Attribute erkannt',
      'Der Attributsblock wurde gar nicht gefunden. Alle sechs Werte stünden auf 10.');
  }

  if (sb.cr === null) {
    add('warn', 'Kein Herausforderungsgrad',
      'Ohne HG gibt es keine Erfahrungspunkte, und der Übungsbonus wird mit +2 '
      + 'angenommen.');
  }
}

function checkArithmetic(sb, add) {
  // The printed average and the hit dice have to agree; when they do not,
  // one of the two was mistyped or misread, and we cannot tell which.
  const fromDice = averageOf(sb.hp.formula);
  if (fromDice !== null && sb.hp.average !== null
      && Math.abs(fromDice - sb.hp.average) > 1) {
    add('warn', 'Trefferpunkte passen nicht zur Formel',
      `Gedruckt stehen ${sb.hp.average} TP, aus ${sb.hp.formula} ergeben sich `
      + `aber ${fromDice}. Entweder ist eine Zahl verrutscht, oder der Statblock `
      + 'setzt die Trefferpunkte frei — bei Homebrew häufig.');
  }

  // The proficiency bonus follows from the challenge rating; both editions
  // use the same table.
  if (sb.cr !== null && sb.pb !== null) {
    const expected = pbForCr(sb.cr);
    if (expected !== sb.pb) {
      add('warn', 'Übungsbonus passt nicht zum Herausforderungsgrad',
        `HG ${sb.cr} gehört +${expected}, gelesen wurde +${sb.pb}. Entweder ist `
        + 'der HG falsch gelesen oder der Statblock weicht bewusst ab.');
    }
  }

  // Passive Perception is a plain sum, so a mismatch means the skill line or
  // the ability block was read wrong.
  const wis = sb.abilities.wis;
  if (sb.senses.passivePerception !== null && wis) {
    const bonus = sb.skills.prc !== undefined ? sb.skills.prc : wis.mod;
    const expected = 10 + bonus;
    if (expected !== sb.senses.passivePerception) {
      add('warn', 'Passive Wahrnehmung passt nicht zu den Werten',
        `Gedruckt steht ${sb.senses.passivePerception}, aus `
        + (sb.skills.prc !== undefined ? 'der Fertigkeit Wahrnehmung' : 'dem WIS-Modifikator')
        + ` ergeben sich ${expected}. Entweder wurde die Fertigkeits- oder `
        + 'Attributszeile nicht sauber gelesen, oder der Statblock rechnet frei.');
    }
  }
}

function checkAttacks(sb, add) {
  for (const e of allEntries(sb)) {
    if (!e.attack) continue;
    if (!e.attack.damage.length && !e.attack.versatile) {
      add('error', `"${e.name}" trifft, richtet aber keinen Schaden an`,
        'Ein Trefferwurf wurde erkannt, ein Schadenswurf nicht. In Foundry '
        + 'würfelt der Angriff dann ins Leere.');
    }
    if (e.attack.range.reach === null && e.attack.range.value === null) {
      add('warn', `"${e.name}" hat keine Reichweite`,
        'Weder Reichweite noch Entfernung wurden erkannt. Foundry setzt die '
        + 'Vorgabe ein, meist 1,5 m.');
    }
  }

  /*
   * Dice in an action's text that became no damage roll. Traits are left out
   * on purpose: a trait that describes damage already printed on the weapon
   * ("the weapon deals an extra 4d8 radiant damage (included in the attack)")
   * is the normal case, and warning about it buries the findings that matter.
   */
  const active = [].concat(
    sb.actions, sb.bonusActions, sb.legendaryActions, sb.lairActions,
    sb.mythicActions, sb.villainActions
  ).filter((e) => e && e.name);
  for (const e of active) {
    if (e.attack || e.damage.length) continue;
    if (/\d+\s*d\s*\d+/i.test(e.text) && /damage/i.test(e.text)) {
      add('warn', `Würfel in "${e.name}" wurden nicht zugeordnet`,
        'Im Text stehen Würfel und das Wort "damage", es entstand aber kein '
        + 'Schadenswurf. Wenn die Aktion Schaden verursachen soll, trägt der '
        + 'NPC ihn nicht.');
    }
  }
}

function checkSpellcasting(sb, add) {
  const announced = allEntries(sb).filter((e) => /spellcasting|zauber/i.test(e.name));
  if (announced.length && !sb.spellcasting.length) {
    add('error', 'Zauberwirken angekündigt, aber keine Zauber gelesen',
      `"${announced[0].name}" steht im Statblock, die Zauberliste wurde aber `
      + 'nicht erkannt. Der NPC käme ohne einen einzigen Zauber an.');
  }

  for (const sc of sb.spellcasting) {
    for (const g of sc.groups) {
      if (!g.spells.length) {
        const label = g.mode === 'prepared'
          ? (g.level === 0 ? 'Zaubertricks' : `${g.level}. Grad`)
          : g.mode === 'atwill' ? 'Nach Belieben' : `${g.perDay}/Tag`;
        add('warn', `Zaubergruppe "${label}" ist leer`,
          'Die Überschrift wurde gelesen, die Zauber dahinter nicht.');
      }
    }
    if (sc.ability === null) {
      add('warn', 'Kein Zauberattribut erkannt',
        'Ohne Attribut rechnet Foundry Rettungswurf-SG und Angriffsbonus aus '
        + 'dem falschen Wert.');
    }
  }
}

function checkSenses(sb, add) {
  /*
   * A sense the parser does not know stays in the free-text field, where
   * Foundry shows it but never uses it. "blindsense" is the common one:
   * homebrew writes it for blindsight, but the two are not the same rule,
   * so the converter says so rather than guessing them equal.
   */
  if (sb.senses.special) {
    add('warn', 'Ein Sinn steht nur als Text',
      `"${sb.senses.special}" wurde keinem Feld zugeordnet. Foundry zeigt ihn `
      + 'an, rechnet aber nicht damit. Bei Schreibweisen wie "blindsense" '
      + 'ist meist Blindsicht gemeint - das lässt sich auf dem Blatt in einem '
      + 'Griff nachtragen.');
  }
}

function checkFreeText(sb, add) {
  const fields = [
    ['damageResistances', 'Schadensresistenzen'],
    ['damageImmunities', 'Schadensimmunitäten'],
    ['damageVulnerabilities', 'Verwundbarkeiten'],
    ['conditionImmunities', 'Zustandsimmunitäten'],
  ];
  const loose = fields
    .filter(([key]) => sb[key] && sb[key].custom)
    .map(([key, label]) => `${label}: ${sb[key].custom}`);
  if (loose.length) {
    add('warn', 'Teile der Widerstände stehen nur als Text',
      'Foundry führt diese mit, wendet sie aber nicht selbst an — '
      + loose.join(' · '));
  }
}

/**
 * Looks a parsed stat block over and returns what is worth knowing before
 * the import. An empty list means nothing stood out.
 */
function checkStatblock(sb) {
  const findings = [];
  const add = (level, title, detail) => findings.push({ level, title, detail });

  checkCoreValues(sb, add);
  checkArithmetic(sb, add);
  checkAttacks(sb, add);
  checkSpellcasting(sb, add);
  checkSenses(sb, add);
  checkFreeText(sb, add);

  // Errors first: they are the ones that reach the sheet as a broken creature.
  const rank = { error: 0, warn: 1 };
  return findings.sort((a, b) => rank[a.level] - rank[b.level]);
}

module.exports = { checkStatblock, averageOf, checkSpell };

/*
 * The same two questions as for a stat block, asked of a spell: is something
 * missing that a spell of this kind must have, and do the printed lines
 * contradict each other?
 */
function checkSpell(spell) {
  const findings = [];
  const add = (level, title, detail) => findings.push({ level, title, detail });

  for (const missing of spell.unparsed) {
    add('error', missing, 'Ohne diese Angabe landet der Zauber mit einem Platzhalter in Foundry.');
  }

  if (spell.concentration && spell.duration.units === 'inst') {
    add('warn', 'Konzentration bei augenblicklicher Wirkung',
      'Die Wirkungsdauer ist "augenblicklich", der Zauber nennt aber Konzentration. '
      + 'Eines von beidem stimmt nicht.');
  }

  if (spell.components.materials && !spell.components.material) {
    add('warn', 'Material genannt, aber kein M',
      'In den Komponenten steht eine Materialangabe in Klammern, das M fehlt aber.');
  }

  if (spell.components.material && !spell.components.materials) {
    add('warn', 'M ohne Material',
      'Die Komponenten nennen M, aber kein Material in Klammern.');
  }

  if (!spell.damage.length && !spell.healing && !spell.save && !spell.attack) {
    add('warn', 'Keine Mechanik erkannt',
      'Weder Schaden, Heilung, Rettungswurf noch Angriff gefunden. Der Zauber wird '
      + 'als reiner Beschreibungstext angelegt - bei vielen Zaubern richtig so, aber '
      + 'bitte nachsehen.');
  }

  if (spell.attack && !spell.damage.length) {
    add('error', 'Angriff ohne Schaden',
      'Der Zauber verlangt einen Angriffswurf, nennt aber keinen Schaden.');
  }

  if (spell.level !== null && spell.level > 9) {
    add('error', 'Grad über 9', `Grad ${spell.level} gibt es nicht.`);
  }

  const order = { error: 0, warn: 1 };
  return findings.sort((a, b) => order[a.level] - order[b.level]);
}
