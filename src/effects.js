'use strict';

const { randomId } = require('./foundry');
const V = require('./vocab');

const { alt, CONDITION_WORDS, CONDITION_TRIGGERS, CONDITION_NEGATIONS,
  DURATION_PHRASES } = V;

/*
 * Conditions an entry puts on its target, as Foundry ActiveEffects.
 *
 * The shape was read off dnd5e's own Hold Person and Invisibility: the effect
 * sits on the item, disabled and not transferred, and the activity carries
 * only its id. Applying it copies it onto the target, where it switches on.
 *
 * The hard part is not the shape, it is not crying wolf. A stat block says
 * "poisoned" far more often than it inflicts the condition - it is immune to
 * it, it ignores it, the condition ends. So a word on its own is never
 * enough: it must follow a word that puts it on someone, and the sentence
 * must not be one of the ones that take it away again.
 */

function lookup(table) {
  const map = {};
  for (const [key, words] of Object.entries(table)) {
    for (const w of words) map[w.toLowerCase()] = key;
  }
  return map;
}

const CONDITION_BY_WORD = lookup(CONDITION_WORDS);
const ANY_CONDITION = alt(Object.values(CONDITION_WORDS).reduce((a, b) => a.concat(b), []));
const ANY_TRIGGER = alt(CONDITION_TRIGGERS);
const ANY_NEGATION = alt(CONDITION_NEGATIONS);

/** The icon dnd5e keeps for each condition, so the effect looks right. */
const CONDITION_IMG = (status) => `systems/dnd5e/icons/svg/statuses/${status}.svg`;

/** Conditions that drag others along, the way the rules define them. */
const IMPLIED = {
  paralyzed: ['incapacitated'],
  stunned: ['incapacitated'],
  unconscious: ['incapacitated', 'prone'],
  petrified: ['incapacitated'],
};

/** German and English names, for the effect's own label. */
const LABELS = {
  blinded: 'Blind', charmed: 'Bezaubert', deafened: 'Taub',
  frightened: 'Verängstigt', grappled: 'Gepackt', incapacitated: 'Kampfunfähig',
  invisible: 'Unsichtbar', paralyzed: 'Gelähmt', petrified: 'Versteinert',
  poisoned: 'Vergiftet', prone: 'Liegend', restrained: 'Festgesetzt',
  stunned: 'Betäubt', unconscious: 'Bewusstlos', exhaustion: 'Erschöpfung',
};

/**
 * How long it lasts, in the shape dnd5e stores.
 *
 * Measured, not guessed: Hold Person keeps a minute as 60 seconds with
 * expiry "turnStart", and a round-based duration is accepted the same way.
 */
function durationOf(sentence) {
  const text = sentence.toLowerCase();

  for (const phrase of DURATION_PHRASES.nextTurnEnd) {
    if (text.includes(phrase)) {
      return { value: 1, units: 'rounds', expiry: 'turnEnd', expired: false };
    }
  }
  for (const phrase of DURATION_PHRASES.nextTurnStart) {
    if (text.includes(phrase)) {
      return { value: 1, units: 'rounds', expiry: 'turnStart', expired: false };
    }
  }

  const span = /\b(?:for|für|fuer)\s+(\d+)\s*(minute|minuten|hour|hours|stunde|stunden|round|rounds|runde|runden)\b/i
    .exec(sentence);
  if (span) {
    const n = Number(span[1]);
    const unit = span[2].toLowerCase();
    if (/round|runde/.test(unit)) {
      return { value: n, units: 'rounds', expiry: 'turnStart', expired: false };
    }
    const seconds = /hour|stunde/.test(unit) ? n * 3600 : n * 60;
    return { value: seconds, units: 'seconds', expiry: 'turnStart', expired: false };
  }

  return null;
}

/**
 * True when this passage takes the condition away rather than giving it.
 *
 * Two places are looked at, and only two. The match itself, which spans
 * from the trigger word to the condition - "is immune to the poisoned", "is
 * no longer frightened" - and the words just before it, for "immune to"
 * phrasings that start earlier.
 *
 * A plain "nicht" is deliberately not on that list. German puts it in the
 * most ordinary of these sentences - "wer den Rettungswurf nicht besteht,
 * ist vergiftet" - where it negates the save, not the condition. It counts
 * only when it sits directly in front of the condition itself.
 */
const NEGATION_RE = new RegExp(`\\b(?:${ANY_NEGATION})\\b`, 'i');
const DIRECT_NICHT = new RegExp(
  `\\bnicht\\s+(?:\\w+\\s+)?(?:${ANY_CONDITION})\\b`, 'i'
);

function negated(sentence, match, at) {
  if (NEGATION_RE.test(match)) return true;
  if (DIRECT_NICHT.test(match)) return true;
  const before = sentence.slice(Math.max(0, at - 40), at);
  return NEGATION_RE.test(before);
}
/**
 * Reads the conditions an entry's text puts on its target.
 *
 * Sentence by sentence, because the duration belongs to the sentence that
 * names the condition, and a stat block often holds several.
 */
function parseConditions(text) {
  if (!text) return [];
  const found = new Map();

  for (const sentence of String(text).split(/(?<=[.!?])\s+/)) {
    const re = new RegExp(
      /*
       * Up to sixty characters between the two. German likes to put the
       * duration in the middle - "ist bis zum Ende seines nächsten Zuges
       * geblendet" - and thirty was not enough to reach across it. The
       * false-alarm net over every fixture is what keeps this honest.
       */
      `\\b(${ANY_TRIGGER})\\b[^.]{0,60}?\\b(${ANY_CONDITION})\\b`, 'gi'
    );
    let m;
    while ((m = re.exec(sentence)) !== null) {
      const status = CONDITION_BY_WORD[m[2].toLowerCase()];
      if (!status || negated(sentence, m[0], m.index)) continue;
      if (found.has(status)) continue;
      found.set(status, { status, duration: durationOf(sentence) });
    }
  }

  return [...found.values()];
}

/**
 * The ActiveEffect an item carries for one condition.
 *
 * disabled and transfer: false are what make it an effect for the target
 * rather than for its owner - the creature with the poisonous bite is not
 * itself poisoned.
 */
function buildEffect(condition, itemName) {
  const statuses = [condition.status].concat(IMPLIED[condition.status] || []);
  const label = LABELS[condition.status] || condition.status;

  return {
    _id: randomId(),
    name: label,
    img: CONDITION_IMG(condition.status),
    type: 'base',
    disabled: true,
    transfer: false,
    statuses,
    duration: condition.duration
      || { value: null, units: '', expiry: 'turnStart', expired: false },
    description: `<p>Aus "${itemName}" gelesen.</p>`,
    changes: [],
    system: { changes: [] },
    flags: {},
    tint: '#ffffff',
    sort: 0,
    showIcon: 1,
    start: null,
    folder: null,
    origin: null,
  };
}

/**
 * Effects for one entry, plus the references its activity needs.
 *
 * onSave false where the entry calls for a saving throw: a target that makes
 * its save is not given the condition. Where there is no save - a bite that
 * simply knocks prone on a hit - the field is left off, the way dnd5e leaves
 * it off its own Invisibility.
 */
function effectsFor(entry) {
  const conditions = parseConditions(entry.text);
  if (!conditions.length) return { effects: [], refs: [] };

  const effects = conditions.map((c) => buildEffect(c, entry.name));
  const hasSave = !!entry.save;

  const refs = effects.map((e) => {
    const ref = { _id: e._id, level: {} };
    if (hasSave) ref.onSave = false;
    return ref;
  });

  return { effects, refs };
}

module.exports = { parseConditions, buildEffect, effectsFor, LABELS, IMPLIED };
