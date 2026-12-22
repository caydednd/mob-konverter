'use strict';

/*
 * German words for everything the parser looks for.
 *
 * Built against two real stat blocks that disagree with each other almost
 * everywhere: the official Ulisses layout ("Rüstungsklasse 15", "5w8",
 * "9 m") and the one mythical.ink prints ("Rüstungsklasse: 17", "18W10",
 * a bare "3"). Both are German, both are in use, so both have to work.
 *
 * Nothing here replaces the English words - they are alternatives beside
 * them. A stat block that mixes the two, and the picture of the Gnoll does
 * exactly that with "STR GES KON INT WEI CHA", still reads correctly.
 */

/** Escapes a word for use inside a regular expression. */
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "a|b|c", longest first so "Rüstungsklasse" wins over a shorter prefix. */
function alt(words) {
  return words.slice().sort((a, b) => b.length - a.length).map(esc).join('|');
}

/*
 * The labels that open a line of the header block.
 *
 * German stat blocks write the colon about half the time, so every label is
 * read with and without one.
 */
const LABELS = {
  ac: ['armor class', 'ac', 'rüstungsklasse', 'ruestungsklasse', 'rk'],
  hp: ['hit points', 'hp', 'trefferpunkte', 'tp'],
  speed: ['speed', 'bewegungsrate', 'geschwindigkeit', 'bewegung'],
  saves: ['saving throws', 'saving throw', 'rettungswürfe', 'rettungswuerfe',
    'rettungswurf', 'rw'],
  skills: ['skills', 'skill', 'fertigkeiten', 'fertigkeit'],
  vulnerabilities: ['damage vulnerabilities', 'vulnerabilities', 'vulnerability',
    'schadensanfälligkeiten', 'schadensanfaelligkeiten', 'anfälligkeiten',
    'anfaelligkeiten', 'verwundbarkeiten', 'verwundbarkeit'],
  resistances: ['damage resistances', 'resistances', 'resistance',
    'schadensresistenzen', 'resistenzen', 'schadenswiderstände',
    'schadenswiderstaende', 'widerstände', 'widerstaende'],
  immunities: ['damage immunities', 'immunities', 'immunity',
    'schadensimmunitäten', 'schadensimmunitaeten', 'immunitäten', 'immunitaeten'],
  conditionImmunities: ['condition immunities', 'condition immunity',
    'zustandsimmunitäten', 'zustandsimmunitaeten', 'zustandsimmunität',
    'zustandsimmunitaet'],
  senses: ['senses', 'sense', 'sinne', 'sinn'],
  languages: ['languages', 'language', 'sprachen', 'sprache'],
  cr: ['challenge rating', 'challenge', 'cr', 'herausforderungsgrad', 'hg'],
  pb: ['proficiency bonus', 'übungsbonus', 'uebungsbonus', 'kompetenzbonus'],
  initiative: ['initiative'],
};

/*
 * Speeds that German stat blocks give a line of their own.
 * mythical.ink prints "Schwimmgeschwindigkeit: 12" instead of folding it
 * into the speed line the way the books do.
 */
const SPEED_LINES = {
  walk: ['gehgeschwindigkeit', 'laufgeschwindigkeit'],
  fly: ['fluggeschwindigkeit', 'fliegen'],
  swim: ['schwimmgeschwindigkeit', 'schwimmen'],
  climb: ['klettergeschwindigkeit', 'klettern'],
  burrow: ['grabgeschwindigkeit', 'graben', 'wühlgeschwindigkeit',
    'wuehlgeschwindigkeit'],
};

/** Movement modes as they appear inside a speed line. */
const MOVE_WORDS = {
  walk: 'walk', walking: 'walk', gehen: 'walk', laufen: 'walk',
  fly: 'fly', flying: 'fly', fliegen: 'fly', flug: 'fly', fliegend: 'fly',
  swim: 'swim', swimming: 'swim', schwimmen: 'swim', schwimmend: 'swim',
  climb: 'climb', climbing: 'climb', klettern: 'climb', kletternd: 'climb',
  burrow: 'burrow', burrowing: 'burrow', graben: 'burrow', grabend: 'burrow',
  wühlen: 'burrow', wuehlen: 'burrow',
};

/*
 * Ability names and their abbreviations.
 *
 * Three letters in the books ("GES"), two on mythical.ink ("GE"), and the
 * picture of the Gnoll mixes English "STR" with German "GES" on one line.
 */
const ABILITY_WORDS = {
  str: ['str', 'st', 'stä', 'stae', 'strength', 'stärke', 'staerke'],
  dex: ['dex', 'dx', 'ges', 'ge', 'dexterity', 'geschicklichkeit'],
  con: ['con', 'kon', 'ko', 'cn', 'constitution', 'konstitution'],
  int: ['int', 'in', 'intelligence', 'intelligenz'],
  wis: ['wis', 'wei', 'we', 'ws', 'wisdom', 'weisheit'],
  cha: ['cha', 'ch', 'charisma'],
};

/** Foundry skill keys by their German and English names. */
const SKILL_WORDS = {
  acr: ['acrobatics', 'akrobatik'],
  ani: ['animal handling', 'mit tieren umgehen', 'umgang mit tieren', 'tierkunde'],
  arc: ['arcana', 'arkane kunde', 'arkanes wissen', 'magiekunde'],
  ath: ['athletics', 'athletik'],
  dec: ['deception', 'täuschen', 'taeuschen', 'täuschung', 'taeuschung'],
  his: ['history', 'geschichte'],
  ins: ['insight', 'motiv erkennen', 'einsicht'],
  itm: ['intimidation', 'einschüchtern', 'einschuechtern', 'einschüchterung',
    'einschuechterung'],
  inv: ['investigation', 'nachforschen', 'nachforschungen', 'untersuchen'],
  med: ['medicine', 'heilkunde', 'medizin'],
  nat: ['nature', 'naturkunde', 'natur'],
  prc: ['perception', 'wahrnehmung'],
  prf: ['performance', 'auftreten', 'darbietung'],
  per: ['persuasion', 'überzeugen', 'ueberzeugen', 'überredung', 'ueberredung'],
  rel: ['religion'],
  slt: ['sleight of hand', 'fingerfertigkeit'],
  ste: ['stealth', 'heimlichkeit', 'schleichen'],
  sur: ['survival', 'überlebenskunst', 'ueberlebenskunst', 'überleben', 'ueberleben'],
};

/*
 * Damage types. German builds one word out of type and damage
 * ("Wuchtschaden"), so the stem is what gets matched and the "-schaden"
 * ending is optional.
 */
const DAMAGE_WORDS = {
  acid: ['acid', 'säure', 'saeure'],
  bludgeoning: ['bludgeoning', 'wucht'],
  cold: ['cold', 'kälte', 'kaelte'],
  fire: ['fire', 'feuer'],
  force: ['force', 'energie', 'macht', 'wucht-energie'],
  lightning: ['lightning', 'blitz'],
  necrotic: ['necrotic', 'nekrotisch', 'nekrotischer', 'nekrotischen'],
  piercing: ['piercing', 'stich'],
  poison: ['poison', 'gift'],
  psychic: ['psychic', 'psychisch', 'psychischer', 'psychischen'],
  radiant: ['radiant', 'gleißend', 'gleissend', 'gleißender', 'gleissender',
    'gleißenden', 'gleissenden', 'strahlend', 'strahlender', 'strahlenden'],
  slashing: ['slashing', 'hieb'],
  thunder: ['thunder', 'donner'],
};

const SENSE_WORDS = {
  darkvision: ['darkvision', 'dunkelsicht'],
  blindsight: ['blindsight', 'blindsicht'],
  tremorsense: ['tremorsense', 'erschütterungssinn', 'erschuetterungssinn'],
  truesight: ['truesight', 'wahrer blick', 'wahre sicht'],
};

const SIZE_WORDS = {
  tiny: ['tiny', 'winzig'],
  sm: ['small', 'klein'],
  med: ['medium', 'mittelgroß', 'mittelgross', 'mittel'],
  lg: ['large', 'groß', 'gross'],
  huge: ['huge', 'riesig', 'riesengroß', 'riesengross'],
  grg: ['gargantuan', 'gigantisch', 'kolossal'],
};

/** Creature types, German name to the key Foundry stores. */
const TYPE_WORDS = {
  aberration: ['aberration'],
  beast: ['beast', 'bestie', 'tier'],
  celestial: ['celestial', 'himmlischer', 'himmelswesen', 'himmlisches wesen'],
  construct: ['construct', 'konstrukt'],
  dragon: ['dragon', 'drache'],
  elemental: ['elemental', 'elementar', 'elementarwesen'],
  fey: ['fey', 'fee', 'feenwesen'],
  fiend: ['fiend', 'unhold', 'scheusal'],
  giant: ['giant', 'riese'],
  humanoid: ['humanoid', 'humanoider'],
  monstrosity: ['monstrosity', 'monstrosität', 'monstrositaet', 'ungeheuer'],
  ooze: ['ooze', 'schlick', 'schleim'],
  plant: ['plant', 'pflanze'],
  undead: ['undead', 'untoter', 'untote', 'untotes'],
};

/** Section headings. */
const SECTION_WORDS = {
  traits: ['traits', 'trait', 'special abilities', 'abilities', 'eigenschaften',
    'eigenschaft', 'besondere eigenschaften', 'merkmale', 'fähigkeiten',
    'faehigkeiten'],
  actions: ['actions', 'action', 'aktionen', 'aktion'],
  bonusActions: ['bonus actions', 'bonus action', 'bonusaktionen', 'bonusaktion',
    'bonus-aktionen', 'bonus-aktion'],
  reactions: ['reactions', 'reaction', 'reaktionen', 'reaktion'],
  legendaryActions: ['legendary actions', 'legendary action', 'legendäre aktionen',
    'legendaere aktionen', 'legendäre aktion', 'legendaere aktion'],
  lairActions: ['lair actions', 'lair action', 'hort-aktionen', 'hortaktionen',
    'unterschlupf-aktionen', 'unterschlupfaktionen', 'hort-aktion'],
  mythicActions: ['mythic actions', 'mythic action', 'mythische aktionen',
    'mythische aktion'],
  villainActions: ['villain actions', 'villain action', 'schurkenaktionen',
    'schurken-aktionen'],
};

/** Words that mark the attack line, and what kind of attack it is. */
const ATTACK_WORDS = {
  melee: ['melee', 'nahkampf'],
  ranged: ['ranged', 'fernkampf'],
  weapon: ['weapon', 'waffen'],
  spell: ['spell', 'zauber'],
};

/** Single words the parser needs in both languages. */
const WORDS = {
  hit: ['hit', 'treffer'],
  toHit: ['to hit', 'zum treffen', 'zu treffen'],
  reach: ['reach', 'reichweite'],
  range: ['range', 'reichweite', 'entfernung'],
  damage: ['damage', 'schaden'],
  save: ['saving throw', 'save', 'rettungswurf'],
  dc: ['dc', 'sg', 'schwierigkeitsgrad'],
  day: ['day', 'tag'],
  rest: ['rest', 'rast'],
  hour: ['hour', 'stunde'],
  minute: ['minute'],
  turn: ['turn', 'zug'],
  recharge: ['recharge', 'aufladung', 'auflädt', 'aufgeladen'],
  costs: ['costs', 'cost', 'kostet', 'kosten'],
  action: ['action', 'actions', 'aktion', 'aktionen'],
  nonmagical: ['nonmagical', 'non-magical', 'nichtmagisch', 'nichtmagische',
    'nichtmagischen', 'nicht-magisch', 'nicht magische', 'nicht magischen'],
  telepathy: ['telepathy', 'telepathie'],
  passivePerception: ['passive perception', 'passive wahrnehmung'],
  understands: ['understands', 'speaks', 'knows', 'versteht', 'spricht', 'kennt'],
  none: ['none', 'keine', 'kein'],
  xp: ['xp', 'ep', 'erfahrungspunkte'],
  swarm: ['swarm', 'schwarm'],
  and: ['and', 'or', 'und', 'oder'],
  twoHands: ['two hands', 'zweihändig', 'zweihaendig', 'beidhändig', 'beidhaendig'],
  level: ['level', 'grad', 'stufe'],
};

/*
 * Spells.
 *
 * A spell's own block looks nothing like a stat block: it opens with its
 * level and school, then four labelled lines, then prose. Measured against
 * the dnd5e compendium, not guessed - the keys below are the ones Foundry
 * actually stores.
 */

/** Schools of magic, by the three-letter key Foundry keeps. */
const SCHOOL_WORDS = {
  abj: ['abjuration', 'bannmagie', 'abjuration'],
  con: ['conjuration', 'beschwörung', 'beschwoerung', 'hervorrufung von kreaturen'],
  div: ['divination', 'erkenntnismagie', 'weissagung', 'divination'],
  enc: ['enchantment', 'verzauberung', 'bezauberung'],
  evo: ['evocation', 'hervorrufung'],
  ill: ['illusion', 'illusionsmagie'],
  nec: ['necromancy', 'nekromantie', 'totenbeschwörung', 'totenbeschwoerung'],
  trs: ['transmutation', 'verwandlung', 'verwandlungsmagie'],
};

/** Component letters. German writes G for gestisch where English writes S. */
const COMPONENT_WORDS = {
  vocal: ['v'],
  somatic: ['s', 'g'],
  material: ['m'],
};

/** Labels of the four lines under a spell's heading. */
const SPELL_LABELS = {
  castingTime: ['casting time', 'zeitaufwand', 'wirkzeit', 'zauberzeit'],
  range: ['range', 'reichweite'],
  components: ['components', 'komponenten'],
  duration: ['duration', 'wirkungsdauer', 'dauer'],
  classes: ['classes', 'klassen'],
};

/** Activation types, by the key Foundry stores. */
const ACTIVATION_WORDS = {
  action: ['action', 'aktion'],
  bonus: ['bonus action', 'bonusaktion', 'bonus-aktion'],
  reaction: ['reaction', 'reaktion'],
  minute: ['minute', 'minutes', 'minuten'],
  hour: ['hour', 'hours', 'stunde', 'stunden'],
  day: ['day', 'days', 'tag', 'tage'],
};

/** Duration units, by the key Foundry stores. */
const DURATION_WORDS = {
  inst: ['instantaneous', 'augenblicklich', 'sofort', 'instant'],
  round: ['round', 'rounds', 'runde', 'runden'],
  turn: ['turn', 'turns', 'zug', 'züge', 'zuege'],
  minute: ['minute', 'minutes', 'minuten'],
  hour: ['hour', 'hours', 'stunde', 'stunden'],
  day: ['day', 'days', 'tag', 'tage'],
  month: ['month', 'months', 'monat', 'monate'],
  year: ['year', 'years', 'jahr', 'jahre'],
  perm: ['permanent', 'dauerhaft'],
  disp: ['until dispelled', 'bis gebannt', 'bis zum bannen'],
  spec: ['special', 'speziell', 'besonders'],
};

/** Range keywords that are not a distance. */
const RANGE_WORDS = {
  self: ['self', 'selbst'],
  touch: ['touch', 'berührung', 'beruehrung'],
  spec: ['special', 'speziell', 'sight', 'sicht', 'unlimited', 'unbegrenzt'],
};

/** Shapes of an area, by the key Foundry stores. */
const SHAPE_WORDS = {
  sphere: ['sphere', 'kugel', 'sphäre', 'sphaere'],
  cube: ['cube', 'würfel', 'wuerfel'],
  cone: ['cone', 'kegel'],
  cylinder: ['cylinder', 'zylinder'],
  line: ['line', 'linie'],
  radius: ['radius', 'umkreis'],
  square: ['square', 'quadrat'],
};

/** Single words a spell block needs. */
const SPELL_WORDS = {
  cantrip: ['cantrip', 'zaubertrick', 'zaubertricks'],
  level: ['level', 'grad', 'grades', 'stufe'],
  spell: ['spell', 'zauber'],
  concentration: ['concentration', 'konzentration'],
  ritual: ['ritual'],
  upTo: ['up to', 'bis zu'],
  higherLevels: ['at higher levels', 'using a higher-level spell slot',
    'auf höheren graden', 'auf hoeheren graden', 'bei höheren graden'],
};

/*
 * Conditions.
 *
 * The keys are the status ids dnd5e uses, read off CONFIG.statusEffects in a
 * live world. German names follow the printed translation; where two are in
 * use, both are listed.
 */
const CONDITION_WORDS = {
  blinded: ['blinded', 'geblendet', 'blind'],
  charmed: ['charmed', 'bezaubert', 'verzaubert'],
  deafened: ['deafened', 'taub', 'ertaubt'],
  frightened: ['frightened', 'verängstigt', 'veraengstigt', 'furchtsam'],
  grappled: ['grappled', 'gepackt', 'umklammert'],
  incapacitated: ['incapacitated', 'kampfunfähig', 'kampfunfaehig', 'handlungsunfähig'],
  invisible: ['invisible', 'unsichtbar'],
  paralyzed: ['paralyzed', 'paralysed', 'gelähmt', 'gelaehmt', 'paralysiert'],
  petrified: ['petrified', 'versteinert'],
  poisoned: ['poisoned', 'vergiftet'],
  prone: ['prone', 'liegend', 'zu boden geworfen', 'zu boden'],
  restrained: ['restrained', 'festgesetzt', 'festgehalten'],
  stunned: ['stunned', 'betäubt', 'betaeubt'],
  unconscious: ['unconscious', 'bewusstlos', 'ohnmächtig'],
  exhaustion: ['exhaustion', 'erschöpfung', 'erschoepfung'],
};

/** Words that put a condition on a target, rather than mention it. */
const CONDITION_TRIGGERS = [
  'is', 'are', 'becomes', 'become', 'be', 'falls', 'knocked',
  'ist', 'sind', 'wird', 'werden', 'gilt', 'gelten',
];

/** Words that mean the opposite: the creature is NOT given the condition. */
const CONDITION_NEGATIONS = [
  'immune', 'immunity', 'resistant', 'resistance', 'cannot', "can't", 'never',
  'immun', 'immunität', 'immunitaet', 'resistent', 'kann nicht',
  'ends', 'endet', 'no longer', 'nicht mehr', 'nicht länger',
];

/** How long a condition lasts, as the books word it. */
const DURATION_PHRASES = {
  nextTurnEnd: ['until the end of its next turn', 'until the end of their next turn',
    'bis zum ende seines nächsten zuges', 'bis zum ende seines naechsten zuges',
    'bis zum ende ihres nächsten zuges'],
  nextTurnStart: ['until the start of its next turn', 'until the start of their next turn',
    'bis zum beginn seines nächsten zuges', 'bis zum beginn seines naechsten zuges'],
};

module.exports = {
  alt, esc,
  LABELS, SPEED_LINES, MOVE_WORDS, ABILITY_WORDS, SKILL_WORDS, DAMAGE_WORDS,
  SENSE_WORDS, SIZE_WORDS, TYPE_WORDS, SECTION_WORDS, ATTACK_WORDS, WORDS,
  CONDITION_WORDS, CONDITION_TRIGGERS, CONDITION_NEGATIONS, DURATION_PHRASES,
  SCHOOL_WORDS, COMPONENT_WORDS, SPELL_LABELS, ACTIVATION_WORDS,
  DURATION_WORDS, RANGE_WORDS, SHAPE_WORDS, SPELL_WORDS,
};
