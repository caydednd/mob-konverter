'use strict';

/*
 * The random NPC generator.
 *
 * It writes a German stat block as text - nothing else. The text then goes
 * through the same parser, the same plausibility checks and the same create
 * button as a stat block pasted out of a book, so a rolled NPC is not a
 * second kind of creature with a second set of bugs behind it.
 *
 * That is the whole reason for the shape of this file: it could have built a
 * Foundry actor directly and saved a round trip, but then the numbers would
 * never pass the checks in checks.js, and an arithmetic slip in here would
 * reach the sheet unnoticed. Going out through the text keeps one path into
 * the world.
 *
 * Everything the numbers need to agree on is worked out here, not guessed:
 * hit points come out of the hit dice and the Constitution modifier, passive
 * Perception out of the skill or the Wisdom modifier, the attack bonus out of
 * the ability and the proficiency bonus for the challenge rating.
 */

const { pbForCr } = require('./constants');

/** XP by challenge rating, as the books print it. */
const XP_BY_CR = {
  0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700,
  4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900,
};

/** Hit dice by challenge rating - enough to feel right, not a formula. */
const HIT_DICE_BY_CR = {
  0: 1, 0.125: 2, 0.25: 3, 0.5: 4, 1: 5, 2: 7, 3: 9, 4: 11, 5: 13,
  6: 15, 7: 17, 8: 19,
};

/** Hit die by size, the way Foundry and the books pair them. */
const DIE_BY_SIZE = { tiny: 4, sm: 6, med: 8, lg: 10, huge: 12 };

const ABILITY_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

/** German skill names, by the key the rest of the converter uses. */
const SKILL_NAMES = {
  acr: 'Akrobatik', ani: 'Mit Tieren umgehen', arc: 'Arkane Kunde',
  ath: 'Athletik', dec: 'Täuschen', his: 'Geschichte', ins: 'Motiv erkennen',
  itm: 'Einschüchtern', inv: 'Nachforschen', med: 'Heilkunde', nat: 'Naturkunde',
  prc: 'Wahrnehmung', prf: 'Auftreten', per: 'Überzeugen', rel: 'Religion',
  slt: 'Fingerfertigkeit', ste: 'Heimlichkeit', sur: 'Überlebenskunst',
};

/* --- Zufall -------------------------------------------------------------- */

/**
 * A small deterministic generator, so a seed gives the same NPC twice.
 *
 * The tests need that: a generator checked with Math.random would pass or
 * fail by luck, and a run that fails could not be looked at again.
 */
function makeRng(seed) {
  if (typeof seed !== 'number') return Math.random;
  /*
   * The seed is stirred before use, and the first values are thrown away.
   * Without that, seeds 1, 2 and 3 all start with a value small enough that
   * every list lands on its first entry: three different seeds gave three
   * goblins in a row.
   */
  let s = Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0 || 1;
  const step = () => {
    // xorshift32 - short, and good enough for picking names out of a list.
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 8; i++) step();
  return step;
}

const pick = (rng, list) => list[Math.floor(rng() * list.length)];

/** n items out of the list, never the same one twice. */
function pickSome(rng, list, n) {
  const rest = list.slice();
  const out = [];
  while (out.length < n && rest.length) {
    out.push(rest.splice(Math.floor(rng() * rest.length), 1)[0]);
  }
  return out;
}

/* --- Völker -------------------------------------------------------------- */

/*
 * A people, as the generator needs it: the type line it writes, how fast it
 * walks, what it sees in the dark, what it speaks, what it is called, and the
 * one or two racial traits that are worth a line on the sheet.
 *
 * The type line is stored whole rather than built from size and type. German
 * inflects both words and the ending depends on the gender of the noun -
 * "Mittelgroßer Humanoid" but "Mittelgroße Bestie" - and a table of endings
 * would be more code than the sixteen strings it saves.
 */
const RACES = {
  mensch: {
    label: 'Mensch',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Mensch)',
    speed: 9,
    languages: ['Gemeinsprache'],
    bonus: {},
    names: ['Alrik', 'Mira', 'Tobrin', 'Hedda', 'Janek', 'Svenja', 'Konrad', 'Rosa'],
    bynames: ['Falkner', 'von der Mühle', 'Bachmann', 'Krähenfuß', 'Winterhall'],
    pools: ['volk'],
  },
  elf: {
    label: 'Elf',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Elf)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Elfisch'],
    bonus: { dex: 2, con: -1 },
    traits: [{
      name: 'Feenblut',
      text: 'Vorteil auf Rettungswürfe gegen Bezaubern. Magie kann diese Kreatur '
        + 'nicht in Schlaf versetzen.',
    }],
    names: ['Aelrin', 'Sylwen', 'Thalior', 'Niamh', 'Caerith', 'Elysa', 'Faelar', 'Ithra'],
    bynames: ['Mondschatten', 'Silberlaub', 'vom Stillen Hain', 'Abendwind', 'Sternhauch'],
    pools: ['volk'],
  },
  halbelf: {
    label: 'Halbelf',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Halbelf)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Elfisch'],
    bonus: { cha: 1 },
    names: ['Daven', 'Ilse', 'Maron', 'Tessa', 'Korvin', 'Lira', 'Adrik', 'Senna'],
    bynames: ['Zweiwege', 'Sommerfeld', 'Halbmond', 'Weitblick', 'Grenzgänger'],
    pools: ['volk'],
  },
  zwerg: {
    label: 'Zwerg',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Zwerg)',
    speed: 7.5,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Zwergisch'],
    bonus: { con: 2, dex: -1 },
    traits: [{
      name: 'Zwergische Zähigkeit',
      text: 'Vorteil auf Rettungswürfe gegen Gift und Resistenz gegen Giftschaden.',
    }],
    names: ['Thordin', 'Brunhild', 'Durgan', 'Vesla', 'Harbek', 'Gilda', 'Norbrand', 'Ruska'],
    bynames: ['Eisenfaust', 'Tiefstein', 'Hammerbart', 'Erzschmied', 'Glutkessel'],
    pools: ['volk'],
  },
  halbling: {
    label: 'Halbling',
    size: 'sm',
    typeLine: 'Kleiner Humanoid (Halbling)',
    speed: 7.5,
    languages: ['Gemeinsprache', 'Halblingisch'],
    bonus: { dex: 2, str: -2 },
    traits: [{
      name: 'Glücklich',
      text: 'Würfelt diese Kreatur bei einem Angriffswurf, Attributswurf oder '
        + 'Rettungswurf eine 1, darf sie den Würfel neu würfeln und muss das '
        + 'neue Ergebnis nehmen.',
    }],
    names: ['Pippa', 'Oswin', 'Mardi', 'Tolben', 'Rosalin', 'Fenno', 'Hilda', 'Berti'],
    bynames: ['Apfelbaum', 'Gutfass', 'Rotwurz', 'Kesselbunt', 'Schnellfuß'],
    pools: ['volk'],
  },
  gnom: {
    label: 'Gnom',
    size: 'sm',
    typeLine: 'Kleiner Humanoid (Gnom)',
    speed: 7.5,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Gnomisch'],
    bonus: { int: 2, str: -2 },
    traits: [{
      name: 'Gnomische List',
      text: 'Vorteil auf alle Rettungswürfe auf Intelligenz, Weisheit und '
        + 'Charisma gegen Magie.',
    }],
    names: ['Fizzwick', 'Nerra', 'Bimbel', 'Zanna', 'Orrik', 'Pfiffi', 'Dorrin', 'Wenda'],
    bynames: ['Federzahn', 'Schraubstock', 'Tüftelbein', 'Funkenbart', 'Zwirbelrad'],
    pools: ['volk'],
  },
  halbork: {
    label: 'Halbork',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Halbork)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Orkisch'],
    bonus: { str: 2, int: -1 },
    traits: [{
      name: 'Unbändig',
      text: 'Fällt diese Kreatur auf 0 Trefferpunkte, ohne dabei getötet zu '
        + 'werden, bleibt ihr stattdessen 1 Trefferpunkt. Einmal pro lange Rast.',
    }],
    names: ['Grusk', 'Ymra', 'Dakka', 'Thorvul', 'Henga', 'Murnak', 'Bragda', 'Kerzo'],
    bynames: ['Narbenhand', 'Kieferbrecher', 'vom Grauen Wall', 'Rauchzahn', 'Steinmaul'],
    pools: ['volk'],
  },
  tiefling: {
    label: 'Tiefling',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Tiefling)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Infernalisch'],
    bonus: { cha: 2 },
    traits: [{
      name: 'Höllische Widerstandskraft',
      text: 'Resistenz gegen Feuerschaden.',
    }],
    names: ['Zarael', 'Nyssa', 'Kaveh', 'Morreth', 'Ilvara', 'Damaris', 'Serech', 'Vexa'],
    bynames: ['Aschenblick', 'Rauchmantel', 'Pechhorn', 'Flüsterzorn', 'Nachtbrand'],
    pools: ['volk'],
  },
  drachenblut: {
    label: 'Drachenblütiger',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Drachenblütiger)',
    speed: 9,
    languages: ['Gemeinsprache', 'Drakonisch'],
    bonus: { str: 1, cha: 1 },
    names: ['Rhogar', 'Shamash', 'Kriv', 'Akra', 'Donaar', 'Surina', 'Medrash', 'Thava'],
    bynames: ['Glutschuppe', 'Sturmklaue', 'Erzkamm', 'Kupferzahn', 'Wetterhorn'],
    pools: ['volk'],
  },
  goblin: {
    label: 'Goblin',
    size: 'sm',
    typeLine: 'Kleiner Humanoid (Goblinoid)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Goblinisch'],
    bonus: { dex: 2, str: -2, cha: -1 },
    traits: [{
      name: 'Flinker Rückzug',
      text: 'Diese Kreatur kann in jedem ihrer Züge die Aktion Rückzug oder '
        + 'Verstecken als Bonusaktion verwenden.',
    }],
    weapons: ['kurzschwert', 'kurzbogen', 'dolch', 'schleuder'],
    names: ['Snik', 'Grizla', 'Murp', 'Zekka', 'Riggo', 'Nabb', 'Yelka', 'Wurtz'],
    bynames: ['Rattenohr', 'Krummzahn', 'Topfkopf', 'Glibberfinger', 'Dreibein'],
    pools: ['volk', 'monster'],
  },
  kobold: {
    label: 'Kobold',
    size: 'sm',
    typeLine: 'Kleiner Humanoid (Kobold)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Drakonisch'],
    bonus: { dex: 2, str: -2, con: -1 },
    traits: [{
      name: 'Rudeltaktik',
      text: 'Diese Kreatur hat Vorteil auf Angriffswürfe gegen eine Kreatur, '
        + 'wenn sich mindestens ein handlungsfähiger Verbündeter von ihr im '
        + 'Umkreis von 1,5 m um die Kreatur befindet.',
    }, {
      name: 'Sonnenlichtempfindlichkeit',
      text: 'Im Sonnenlicht hat diese Kreatur Nachteil auf Angriffswürfe und '
        + 'auf Wahrnehmungswürfe, die auf Sehen beruhen.',
    }],
    weapons: ['speer', 'schleuder', 'dolch'],
    names: ['Snirk', 'Vekk', 'Durp', 'Kiltrix', 'Shasp', 'Meepo', 'Narg', 'Zith'],
    bynames: ['Schuppenschwanz', 'Fallenstellerin', 'Kieselzahn', 'Rußnase', 'Stolperfuß'],
    pools: ['volk', 'monster'],
  },
  ork: {
    label: 'Ork',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Ork)',
    speed: 9,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Orkisch'],
    bonus: { str: 3, con: 2, int: -2, cha: -1 },
    traits: [{
      name: 'Aggressiv',
      text: 'Diese Kreatur kann als Bonusaktion ihre Bewegungsrate nutzen, um '
        + 'sich auf eine feindliche Kreatur zuzubewegen, die sie sehen kann.',
    }],
    weapons: ['grossaxt', 'streitaxt', 'speer', 'langbogen'],
    names: ['Gorrok', 'Urzga', 'Thrak', 'Mogra', 'Dharok', 'Yagga', 'Krull', 'Shazna'],
    bynames: ['Schädelspalter', 'Blutfaust', 'vom Narbental', 'Eisenkiefer', 'Wolfsmal'],
    pools: ['monster'],
  },
  gnoll: {
    label: 'Gnoll',
    size: 'med',
    typeLine: 'Mittelgroßer Humanoid (Gnoll)',
    speed: 9,
    darkvision: 18,
    languages: ['Gnollisch'],
    bonus: { str: 2, con: 1, int: -3, wis: -1, cha: -2 },
    traits: [{
      name: 'Wüten',
      text: 'Reduziert diese Kreatur in ihrem Zug eine Kreatur mit einem '
        + 'Nahkampfangriff auf 0 Trefferpunkte, kann sie sich als Bonusaktion '
        + 'bis zur Hälfte ihrer Bewegungsrate bewegen und einen Biss-Angriff '
        + 'durchführen.',
    }],
    weapons: ['speer', 'streitaxt', 'langbogen', 'biss'],
    names: ['Rakka', 'Hroth', 'Yeenka', 'Gnash', 'Vurr', 'Skarrl', 'Hyzza', 'Durk'],
    bynames: ['Lachmaul', 'Knochenkauer', 'Aasgeruch', 'Fleckenfell', 'Nachtkichern'],
    pools: ['monster'],
  },
  oger: {
    label: 'Oger',
    size: 'lg',
    typeLine: 'Großer Riese (Oger)',
    speed: 12,
    darkvision: 18,
    languages: ['Gemeinsprache', 'Riesisch'],
    bonus: { str: 6, con: 4, dex: -2, int: -4, wis: -2, cha: -3 },
    weapons: ['grosse_keule', 'felsbrocken'],
    names: ['Murg', 'Brakka', 'Grull', 'Hodda', 'Thump', 'Varg', 'Nurka', 'Bolg'],
    bynames: ['Zweibauch', 'Kesselhand', 'Baumreißer', 'Breitschädel', 'Dumpfruf'],
    pools: ['monster'],
  },
  bestie: {
    label: 'Bestie',
    size: 'med',
    typeLine: 'Mittelgroße Bestie',
    speed: 12,
    darkvision: 18,
    languages: [],
    bonus: { str: 2, dex: 2, int: -8, cha: -4 },
    traits: [{
      name: 'Feiner Geruchssinn',
      text: 'Vorteil auf Weisheitswürfe (Wahrnehmung), die auf Geruch beruhen.',
    }],
    weapons: ['biss', 'klaue'],
    names: ['Narbenpelz', 'Grauzahn', 'Schattenfell', 'Rotrachen', 'Kahlrücken',
      'Sumpfkralle', 'Aschenmähne', 'Dornpfote'],
    bynames: [],
    pools: ['monster'],
  },
  untoter: {
    label: 'Untoter',
    size: 'med',
    typeLine: 'Mittelgroßer Untoter',
    speed: 7.5,
    darkvision: 18,
    languages: [],
    languageLine: 'versteht Gemeinsprache, spricht aber nicht',
    bonus: { str: 1, con: 1, int: -6, cha: -5 },
    immunities: ['Gift'],
    conditionImmunities: ['vergiftet'],
    weapons: ['klaue', 'kurzschwert', 'knueppel'],
    names: ['Der Gehängte', 'Die Gebeugte', 'Der Namenlose', 'Die Schweigende',
      'Der Letzte Wächter', 'Die Hohlwangige', 'Der Verscharrte', 'Die Grabkalte'],
    bynames: [],
    pools: ['monster'],
  },
};

/* --- Waffen -------------------------------------------------------------- */

/*
 * Weapons, as the attack line needs them. "kind" says which lines get
 * written: a melee attack, a ranged one, or the "Nah- oder Fernkampf" line
 * that a thrown weapon gets.
 */
const WEAPONS = {
  faust: { name: 'Faustschlag', kind: 'melee', die: '1w4', type: 'Wucht', ability: 'str', reach: '1,5 m' },
  knueppel: { name: 'Knüppel', kind: 'melee', die: '1w4', type: 'Wucht', ability: 'str', reach: '1,5 m' },
  dolch: { name: 'Dolch', kind: 'thrown', die: '1w4', type: 'Stich', ability: 'dex', reach: '1,5 m', range: '6/18 m' },
  speer: { name: 'Speer', kind: 'thrown', die: '1w6', type: 'Stich', ability: 'str', reach: '1,5 m', range: '6/18 m' },
  kurzschwert: { name: 'Kurzschwert', kind: 'melee', die: '1w6', type: 'Stich', ability: 'dex', reach: '1,5 m' },
  langschwert: { name: 'Langschwert', kind: 'melee', die: '1w8', type: 'Hieb', ability: 'str', reach: '1,5 m' },
  streitaxt: { name: 'Streitaxt', kind: 'melee', die: '1w8', type: 'Hieb', ability: 'str', reach: '1,5 m' },
  grossaxt: { name: 'Großaxt', kind: 'melee', die: '1w12', type: 'Hieb', ability: 'str', reach: '1,5 m' },
  morgenstern: { name: 'Morgenstern', kind: 'melee', die: '1w8', type: 'Stich', ability: 'str', reach: '1,5 m' },
  grosse_keule: { name: 'Große Keule', kind: 'melee', die: '2w8', type: 'Wucht', ability: 'str', reach: '3 m' },
  klaue: { name: 'Klaue', kind: 'melee', die: '1w6', type: 'Hieb', ability: 'str', reach: '1,5 m' },
  biss: { name: 'Biss', kind: 'melee', die: '1w6', type: 'Stich', ability: 'str', reach: '1,5 m' },
  kurzbogen: { name: 'Kurzbogen', kind: 'ranged', die: '1w6', type: 'Stich', ability: 'dex', range: '24/96 m' },
  langbogen: { name: 'Langbogen', kind: 'ranged', die: '1w8', type: 'Stich', ability: 'dex', range: '45/180 m' },
  armbrust: { name: 'Leichte Armbrust', kind: 'ranged', die: '1w8', type: 'Stich', ability: 'dex', range: '24/96 m' },
  schleuder: { name: 'Schleuder', kind: 'ranged', die: '1w4', type: 'Wucht', ability: 'dex', range: '9/36 m' },
  felsbrocken: { name: 'Felsbrocken', kind: 'ranged', die: '2w8', type: 'Wucht', ability: 'str', range: '9/36 m' },
};

/* --- Rollen -------------------------------------------------------------- */

const ROLES = {
  monster: {
    label: 'Monster',
    crs: [0.25, 0.5, 1, 2, 3, 5],
    base: { str: 14, dex: 12, con: 14, int: 8, wis: 11, cha: 8 },
    armour: [
      { text: 'natürliche Rüstung', bonus: 2 },
      { text: 'Fellrüstung', bonus: 2 },
      { text: 'Lederflicken', bonus: 1 },
      { text: 'Schuppen vom Schlachtfeld', bonus: 3 },
    ],
    weapons: ['streitaxt', 'speer', 'kurzschwert', 'klaue', 'knueppel'],
    skills: ['prc', 'ste', 'sur', 'itm', 'ath'],
    alignments: ['chaotisch böse', 'neutral böse', 'rechtschaffen böse',
      'chaotisch neutral', 'neutral'],
    pool: 'monster',
  },
  haendler: {
    label: 'Händler',
    crs: [0, 0.125, 0.25],
    base: { str: 10, dex: 11, con: 11, int: 12, wis: 12, cha: 13 },
    armour: [
      { text: 'gefütterte Schürze', bonus: 1 },
      { text: 'ohne Rüstung', bonus: 0 },
      { text: 'Lederwams', bonus: 1 },
    ],
    weapons: ['dolch', 'knueppel', 'faust', 'schleuder'],
    skills: ['per', 'ins', 'dec', 'inv', 'his'],
    alignments: ['neutral', 'rechtschaffen neutral', 'neutral gut',
      'chaotisch neutral', 'rechtschaffen gut'],
    pool: 'volk',
  },
  stadtvolk: {
    label: 'Stadtvolk',
    crs: [0, 0.125],
    base: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    armour: [
      { text: 'ohne Rüstung', bonus: 0 },
      { text: 'Arbeitskittel', bonus: 1 },
    ],
    weapons: ['knueppel', 'faust', 'dolch', 'schleuder'],
    skills: ['ani', 'prc', 'ath', 'med', 'nat', 'prf'],
    alignments: ['neutral', 'neutral gut', 'rechtschaffen neutral',
      'chaotisch gut', 'rechtschaffen gut'],
    pool: 'volk',
  },
  wache: {
    label: 'Wache',
    crs: [0.125, 0.5, 1, 2],
    base: { str: 13, dex: 12, con: 13, int: 10, wis: 11, cha: 10 },
    armour: [
      { text: 'Kettenhemd, Schild', bonus: 7 },
      { text: 'Lederrüstung, Schild', bonus: 3 },
      { text: 'Brustplatte', bonus: 4 },
      { text: 'Ringpanzer, Schild', bonus: 6 },
    ],
    weapons: ['speer', 'langschwert', 'streitaxt', 'morgenstern'],
    ranged: ['armbrust', 'langbogen'],
    skills: ['prc', 'ath', 'itm', 'ins'],
    alignments: ['rechtschaffen neutral', 'neutral', 'rechtschaffen gut',
      'rechtschaffen böse'],
    pool: 'volk',
  },
};

/* --- Beiwerk ------------------------------------------------------------- */

/*
 * The part a table actually remembers. The numbers above decide how a fight
 * goes; these decide whether the NPC is still being talked about next week.
 */
const APPEARANCE = [
  'eine Narbe, die quer über das linke Auge läuft',
  'Finger, die vom Handwerk schwarz sind und es bleiben',
  'ein viel zu gutes Gewand, zweimal geflickt',
  'ein Zahn aus Messing, der beim Sprechen blitzt',
  'Augenringe, als wäre seit Tagen nicht geschlafen worden',
  'ein Haarschnitt, der offensichtlich selbst gemacht wurde',
  'eine Stimme, die immer eine Spur zu laut ist',
  'Hände, die nie stillhalten',
  'ein Hinken, das bei Regen schlimmer wird',
  'ein Geruch nach Räucherwerk, der nicht weggeht',
  'ein Auge, das milchig blind ist',
  'Tätowierungen in einer Schrift, die hier niemand liest',
];

const QUIRK = [
  'spricht von sich selbst in der dritten Person, wenn es ernst wird',
  'zählt beim Nachdenken halblaut rückwärts',
  'duzt jeden sofort, auch Adlige',
  'wiederholt die letzten Worte des Gegenübers leise für sich',
  'lacht an den falschen Stellen',
  'bietet jedem erst einmal etwas zu essen an',
  'merkt sich Namen nie, Schulden immer',
  'schwört bei einer Gottheit, die niemand kennt',
  'weicht Blickkontakt aus, außer beim Handeln',
  'klopft dreimal auf Holz, bevor eine Zahl genannt wird',
  'nennt alle Fremden "Freund", mit einer Pause davor',
  'pfeift immer dieselben vier Töne',
];

const DRIVE = [
  'will genug Geld für die Überfahrt zusammenbekommen',
  'sucht einen Bruder, der vor Jahren verschwunden ist',
  'will beweisen, dass der eigene Lehrmeister sich geirrt hat',
  'hält ein Versprechen, das längst niemand mehr einfordert',
  'will in dieser Stadt nie wieder Hunger haben',
  'sammelt alles, was mit einem bestimmten Wappen zu tun hat',
  'will die eigene Familie nie wieder sehen und trotzdem versorgen',
  'wartet auf eine Nachricht, die seit zwei Jahren überfällig ist',
  'will einmal etwas bauen, das länger hält als das eigene Leben',
  'will einen alten Schuldschein zurückkaufen, koste es was es wolle',
  'sucht jemanden, der einen Namen bestätigen kann',
  'will nur in Ruhe gelassen werden, und zwar endgültig',
];

const SECRET = [
  'hat Schulden bei Leuten, die keine Münzen nehmen',
  'weiß, wer das Feuer im Lagerhaus gelegt hat, und schweigt',
  'führt zwei Bücher - eines für den Zehnten, eines für die Wahrheit',
  'ist nicht die Person, deren Namen alle hier benutzen',
  'versteckt jemanden im Keller',
  'hat vor Jahren eine Leiche weggeschafft, für Geld',
  'kann lesen, gibt es aber niemandem zu',
  'arbeitet für eine Partei, die in dieser Stadt verboten ist',
  'hat ein Kind, von dem die eigene Familie nichts weiß',
  'bewahrt etwas auf, das zurückgegeben werden müsste',
  'hat einen Pakt geschlossen und zahlt ihn in Raten ab',
  'fürchtet jemanden, der demnächst durch dieses Tor kommt',
];

/** Monsters get a reason for being here, not a biography. */
const MONSTER_HOOK = [
  'streift seit zwei Wochen durch dieses Gebiet und ist mager geworden',
  'bewacht etwas, das sie nicht versteht',
  'ist aus einem größeren Rudel ausgestoßen worden',
  'folgt einer Spur, die über die Straße führt',
  'hat gelernt, dass Reisende Vorräte mit sich führen',
  'wurde von jemandem hierher gelockt und dann vergessen',
  'verteidigt einen Wurf Junge in der Nähe',
  'trägt noch den Strick, mit dem sie gehalten wurde',
  'hat vor Feuer mehr Angst, als sie zeigt',
  'kämpft bis zur Hälfte ihrer Trefferpunkte und flieht dann',
  'teilt sich das Revier mit etwas Größerem und weicht ihm aus',
  'ist an Menschen gewöhnt und hat ihre Scheu verloren',
];

/** A monster is recognised by other things than a haircut. */
const MONSTER_LOOK = [
  'ein Ohr, das bis zum Ansatz eingerissen ist',
  'Fell, das in Streifen fehlt',
  'eine alte Wunde an der Flanke, die nie richtig zuging',
  'Zähne, von denen zwei abgebrochen sind',
  'ein Geruch, der vor ihr im Raum ist',
  'Krallen, abgewetzt vom Graben in Stein',
  'Narben in Reihen, wie von einer Peitsche',
  'ein Auge, das milchig blind ist',
  'etwas Angefressenes, das noch im Maul hängt',
  'eine Kette am Hals, deren Ende abgerissen ist',
];

/* --- Läden --------------------------------------------------------------- */

const SHOPS = [
  { kind: 'Waffenschmiede', wares: 'Klingen, Speerspitzen, Reparaturen am Beschlag' },
  { kind: 'Kräuterstube', wares: 'Salben, getrocknete Wurzeln, zwei Tränke unter dem Tresen' },
  { kind: 'Schankwirtschaft', wares: 'Dünnbier, Eintopf, ein Bett auf dem Dachboden' },
  { kind: 'Krämerladen', wares: 'Seil, Kerzen, Pökelfleisch, alles ein wenig teurer' },
  { kind: 'Buchbinderei', wares: 'Pergament, Tinte, Abschriften nach Vorbestellung' },
  { kind: 'Pfandleihe', wares: 'alles, was jemand einmal gebraucht hat' },
  { kind: 'Bäckerei', wares: 'Brot, Fladen, und am Abend die Reste zum halben Preis' },
  { kind: 'Lederwerkstatt', wares: 'Gürtel, Stiefel, Rüstflickerei' },
  { kind: 'Alchemistenbude', wares: 'Fläschchen, Säure, Dinge, die zischen sollen' },
  { kind: 'Stallung', wares: 'Pferde, Maultiere, Futter nach Gewicht' },
  { kind: 'Tuchhandlung', wares: 'Leinen, Wolle, ein Ballen Seide, der nie verkauft wird' },
  { kind: 'Fischstand', wares: 'Morgens frisch, mittags günstig, abends mutig' },
];

const SHOP_NAME_A = ['Zum goldenen', 'Zum krummen', 'Zum letzten', 'Zum stillen',
  'Zum fetten', 'Zum blinden', 'Zum eisernen', 'Zum dritten'];
const SHOP_NAME_B = ['Amboss', 'Löffel', 'Hufeisen', 'Krug', 'Faden', 'Raben',
  'Taler', 'Anker'];

const HAGGLE = [
  'nennt zuerst immer das Doppelte und erwartet, dass gefeilscht wird',
  'hat Festpreise und wird beleidigt, wenn man es versucht',
  'gibt Rabatt für Neuigkeiten von der Straße',
  'verkauft lieber an Stammkunden und sagt das auch',
  'nimmt Tauschware, Münzen nur ungern',
  'schlägt auf alles einen Aufschlag für Fremde',
  'verschenkt Kleinigkeiten und holt es bei der nächsten Rechnung zurück',
  'gewährt Kredit, notiert ihn aber großzügig zu eigenen Gunsten',
];

/* --- Rechnen ------------------------------------------------------------- */

const mod = (score) => Math.floor((score - 10) / 2);
const signed = (n) => (n >= 0 ? `+${n}` : `-${Math.abs(n)}`);

/** "1/2" rather than "0.5", the way the books print it. */
function crLabel(cr) {
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
}

/** Average of "2w8", rounded down as the books round it. */
function dieAverage(die) {
  const m = /^(\d+)w(\d+)$/.exec(die);
  if (!m) return 0;
  return Math.floor((Number(m[1]) * (Number(m[2]) + 1)) / 2);
}

/** A distance as a German stat block writes it: a comma, never a point. */
const metres = (m) => String(m).replace('.', ',');

/* --- Bauen --------------------------------------------------------------- */

function chooseRace(rng, role, wanted) {
  if (wanted && RACES[wanted]) return wanted;
  const pool = Object.keys(RACES).filter((k) => RACES[k].pools.includes(role.pool));
  return pick(rng, pool.length ? pool : Object.keys(RACES));
}

function abilities(rng, role, race, cr) {
  const out = {};
  // Stronger challenge ratings mean a tougher creature, not a different one.
  const step = Math.min(4, Math.floor(cr / 2));
  for (const key of ABILITY_ORDER) {
    const jitter = pick(rng, [-2, -1, 0, 0, 1, 2]);
    const grow = (key === 'str' || key === 'con' || key === 'dex') ? step : 0;
    const value = (role.base[key] || 10) + (race.bonus[key] || 0) + jitter + grow;
    out[key] = Math.max(1, Math.min(22, value));
  }
  return out;
}

function weaponsFor(rng, role, race) {
  const pool = (race.weapons || role.weapons).map((k) => WEAPONS[k]).filter(Boolean);
  const chosen = pickSome(rng, pool, 1);
  // A guard with a crossbow is a different fight from a guard without one.
  if (role.ranged && rng() < 0.6) {
    const far = WEAPONS[pick(rng, role.ranged)];
    if (far && !chosen.includes(far)) chosen.push(far);
  } else if (pool.length > 1 && rng() < 0.4) {
    const more = pool.filter((w) => !chosen.includes(w));
    if (more.length) chosen.push(pick(rng, more));
  }
  // Melee first: it is the attack the multiattack line names, and an ogre
  // that attacks twice does it with the club, not with the thrown rock.
  const rank = (w) => (w.kind === 'ranged' ? 1 : 0);
  return chosen.sort((a, b) => rank(a) - rank(b));
}

function attackLine(weapon, abil, pb) {
  const bonus = mod(abil[weapon.ability]) + pb;
  const damage = Math.max(1, dieAverage(weapon.die) + mod(abil[weapon.ability]));
  const dice = mod(abil[weapon.ability]) === 0
    ? weapon.die
    : `${weapon.die} ${signed(mod(abil[weapon.ability])).replace(/^([+-])/, '$1 ')}`;

  let where;
  if (weapon.kind === 'melee') {
    where = `Nahkampf-Waffenangriff: ${signed(bonus)} zum Treffen, `
      + `Reichweite ${weapon.reach}, ein Ziel.`;
  } else if (weapon.kind === 'ranged') {
    where = `Fernkampf-Waffenangriff: ${signed(bonus)} zum Treffen, `
      + `Reichweite ${weapon.range}, ein Ziel.`;
  } else {
    where = `Nah- oder Fernkampf-Waffenangriff: ${signed(bonus)} zum Treffen, `
      + `Reichweite ${weapon.reach} oder Reichweite ${weapon.range}, ein Ziel.`;
  }

  return `${weapon.name}. ${where} Treffer: ${damage} (${dice}) ${weapon.type}schaden.`;
}

/** The flavour entries, in the order they read best on the sheet. */
function flavourTraits(rng, roleKey, race) {
  const traits = [];

  if (roleKey === 'monster' && !race.pools.includes('volk')) {
    traits.push({ name: 'Woher sie kommt', text: `Diese Kreatur ${pick(rng, MONSTER_HOOK)}.` });
    traits.push({ name: 'Auffällig', text: `Zu erkennen an: ${pick(rng, MONSTER_LOOK)}.` });
    return traits;
  }

  if (roleKey === 'haendler') {
    const shop = pick(rng, SHOPS);
    const name = `${pick(rng, SHOP_NAME_A)} ${pick(rng, SHOP_NAME_B)}`;
    traits.push({
      name: 'Laden',
      text: `${name} - eine ${shop.kind}. Im Angebot: ${shop.wares}.`,
    });
    traits.push({ name: 'Feilschen', text: `Diese Person ${pick(rng, HAGGLE)}.` });
  }

  traits.push({ name: 'Auftreten', text: `Zu erkennen an: ${pick(rng, APPEARANCE)}.` });
  traits.push({ name: 'Eigenart', text: `Diese Person ${pick(rng, QUIRK)}.` });
  traits.push({ name: 'Antrieb', text: `Diese Person ${pick(rng, DRIVE)}.` });
  traits.push({ name: 'Geheimnis', text: `Diese Person ${pick(rng, SECRET)}.` });
  return traits;
}

function nameFor(rng, race) {
  const first = pick(rng, race.names);
  if (!race.bynames || !race.bynames.length) return first;
  return rng() < 0.75 ? `${first} ${pick(rng, race.bynames)}` : first;
}

/**
 * Rolls an NPC and writes it as a German stat block.
 *
 * Options, all of them optional: `role` and `race` are keys out of ROLES and
 * RACES, `cr` a challenge rating, `seed` a number for a repeatable result.
 * Anything left out is rolled.
 *
 * Returns the text and, beside it, what was rolled - the dialog shows that in
 * its message line, so it is clear what came out before the text is read.
 */
function generateNpc(options) {
  const opt = options || {};
  const rng = opt.rng || makeRng(opt.seed);

  const roleKey = ROLES[opt.role] ? opt.role : pick(rng, Object.keys(ROLES));
  const role = ROLES[roleKey];
  const raceKey = chooseRace(rng, role, opt.race);
  const race = RACES[raceKey];

  const cr = (opt.cr !== null && opt.cr !== undefined && opt.cr !== '')
    ? Number(opt.cr)
    : pick(rng, role.crs);
  const pb = pbForCr(cr);
  const abil = abilities(rng, role, race, cr);

  const armour = pick(rng, role.armour);
  const ac = 10 + mod(abil.dex) + armour.bonus;

  const dice = HIT_DICE_BY_CR[cr] || 2;
  const die = DIE_BY_SIZE[race.size] || 8;
  const conTotal = mod(abil.con) * dice;
  const hp = Math.max(1, Math.floor((dice * (die + 1)) / 2) + conTotal);
  const formula = conTotal === 0
    ? `${dice}w${die}`
    : `${dice}w${die} ${signed(conTotal).replace(/^([+-])/, '$1 ')}`;

  const skills = {};
  for (const key of pickSome(rng, role.skills, pick(rng, [1, 2, 2, 3]))) {
    const from = { prc: 'wis', ins: 'wis', med: 'wis', ani: 'wis', sur: 'wis', nat: 'int', his: 'int', inv: 'int', arc: 'int', rel: 'int', ath: 'str', acr: 'dex', ste: 'dex', slt: 'dex', dec: 'cha', itm: 'cha', per: 'cha', prf: 'cha' }[key] || 'wis';
    skills[key] = mod(abil[from]) + pb;
  }

  const weapons = weaponsFor(rng, role, race);
  const traits = flavourTraits(rng, roleKey, race).concat(race.traits || []);
  const name = nameFor(rng, race);
  const alignment = pick(rng, role.alignments);

  /* --- und jetzt als Text --- */

  const lines = [name, `${race.typeLine}, ${alignment}`];
  lines.push(`Rüstungsklasse ${ac} (${armour.text})`);
  lines.push(`Trefferpunkte ${hp} (${formula})`);
  lines.push(`Bewegungsrate ${metres(race.speed)} m`);
  lines.push('STR GES KON INT WEI CHA');
  lines.push(ABILITY_ORDER.map((k) => `${abil[k]} (${signed(mod(abil[k]))})`).join(' '));

  const skillKeys = Object.keys(skills);
  if (skillKeys.length) {
    lines.push('Fertigkeiten '
      + skillKeys.map((k) => `${SKILL_NAMES[k]} ${signed(skills[k])}`).join(', '));
  }
  if (race.immunities) lines.push(`Schadensimmunitäten ${race.immunities.join(', ')}`);
  if (race.conditionImmunities) {
    lines.push(`Zustandsimmunitäten ${race.conditionImmunities.join(', ')}`);
  }

  // Passive Perception is a plain sum, and checks.js adds it up again.
  const passive = 10 + (skills.prc !== undefined ? skills.prc : mod(abil.wis));
  lines.push('Sinne '
    + (race.darkvision ? `Dunkelsicht ${metres(race.darkvision)} m, ` : '')
    + `passive Wahrnehmung ${passive}`);

  lines.push('Sprachen ' + (race.languageLine
    || (race.languages.length ? race.languages.join(', ') : 'keine')));
  lines.push(`Herausforderungsgrad ${crLabel(cr)} (${XP_BY_CR[cr] || 0} EP)`);

  for (const t of traits) lines.push(`${t.name}. ${t.text}`);

  lines.push('Aktionen');
  if (cr >= 2 && weapons.length) {
    lines.push(`Mehrfachangriff. Diese Kreatur führt zwei Angriffe mit `
      + `${weapons[0].name} durch.`);
  }
  for (const w of weapons) lines.push(attackLine(w, abil, pb));

  return {
    text: lines.join('\n'),
    meta: {
      name,
      role: roleKey,
      roleLabel: role.label,
      race: raceKey,
      raceLabel: race.label,
      cr,
      crLabel: crLabel(cr),
    },
  };
}

/** What the dialog needs to build its dropdowns. */
function generatorOptions() {
  return {
    roles: Object.keys(ROLES).map((key) => ({ key, label: ROLES[key].label })),
    races: Object.keys(RACES).map((key) => ({
      key,
      label: RACES[key].label,
      pools: RACES[key].pools,
    })),
    crs: [0, 0.125, 0.25, 0.5, 1, 2, 3, 5].map((cr) => ({
      value: cr,
      label: crLabel(cr),
    })),
  };
}

module.exports = {
  generateNpc, generatorOptions, makeRng, crLabel,
  ROLES, RACES, WEAPONS,
};
