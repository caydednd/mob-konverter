'use strict';

/**
 * Builds a probe NPC that settles how Foundry picks the ability it adds to
 * weapon damage. Its weapons store raw dice with no bonus at all, so whatever
 * the sheet shows after the dice IS the modifier Foundry chose by itself.
 *
 * STR is +0 and DEX is +5, so the two cases read apart cleanly:
 *   "1d4"      -> Foundry uses strength
 *   "1d4 + 5"  -> Foundry uses the better of strength and dexterity
 */

const fs = require('fs');
const path = require('path');
const { parseStatblock } = require('../src/parser');
const { buildActor } = require('../src/actor');
const { buildItems } = require('../src/items');

const TEXT = `Schadens-Sonde
Medium construct, unaligned
Armor Class 10
Hit Points 1 (1d4)
Speed 30 ft.
STR DEX CON INT WIS CHA
10 (+0) 20 (+5) 10 (+0) 10 (+0) 10 (+0) 10 (+0)
Challenge 1 (200 XP)
Actions
Nahkampf Sonde. Melee Weapon Attack: +0 to hit, reach 5 ft., one target. Hit: 2 (1d4) slashing damage.
Fernkampf Sonde. Ranged Weapon Attack: +0 to hit, range 30/60 ft., one target. Hit: 2 (1d4) piercing damage.
`;

const sb = parseStatblock(TEXT);
const items = buildItems(sb);

// Strip the computed bonus so the sheet shows Foundry's own contribution.
for (const item of items) {
  if (item.type === 'weapon') delete item.system.damage.base.bonus;
}

const actor = buildActor(sb, items);
const target = path.join('out', 'Schadens-Sonde.json');
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync(target, JSON.stringify(actor, null, 2) + '\n', 'utf8');

console.log(`
  Sonde geschrieben: ${target}

  STR 10 (+0), DEX 20 (+5), beide Waffen gespeichert als blankes 1d4.

  Auf dem Blatt ablesen:
    Nahkampf Sonde  zeigt "1d4"       -> Foundry nimmt Staerke
    Nahkampf Sonde  zeigt "1d4 + 5"   -> Foundry nimmt den besseren Wert
    Fernkampf Sonde zeigt "1d4 + 5"   -> Fernkampf nimmt Geschicklichkeit
`);
