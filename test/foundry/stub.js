'use strict';

/**
 * Just enough of Foundry to run foundry/zauber-nachladen.js outside the
 * application. It is a stand-in, not the real thing, so it proves the macro's
 * logic and never that Foundry accepts the result.
 *
 * getFlag deliberately throws the way Foundry does for a scope that belongs to
 * no active package: that is the error this stub exists to catch.
 */

function getProperty(object, path) {
  return path.split('.').reduce(
    (node, key) => (node === undefined || node === null ? undefined : node[key]),
    object
  );
}

/** A compendium pack holding spells, keyed the way Foundry keys them. */
class Pack {
  constructor(collection, spells, label = collection, packageType = 'world') {
    this.collection = collection;
    this.metadata = { type: 'Item', label, packageType };
    this.spells = spells;
  }

  async getIndex() {
    return this.spells.map((s) => ({ _id: s._id, name: s.name, type: 'spell' }));
  }

  async getDocument(id) {
    const spell = this.spells.find((s) => s._id === id);
    return { toObject: () => JSON.parse(JSON.stringify(spell)) };
  }
}

function makeSpell(id, name, level) {
  return {
    _id: id,
    name,
    type: 'spell',
    system: { level, school: 'evo', method: 'spell', prepared: 0, uses: {} },
  };
}

/**
 * Builds the globals the macro reads. `created` collects what the macro would
 * write, and `notices` what it would say.
 */
function makeWorld({ actorData, packs, existingSpells = [], unlinkedToken = false }) {
  const created = [];
  const notices = [];
  const chat = [];
  // What the macro wrote into a compendium, and any pack it had to make first.
  const intoPacks = [];
  const madePacks = [];

  const items = (actorData.items || []).map((i) => ({ ...i }))
    .concat(existingSpells.map((s) => ({ type: 'spell', name: s })));

  const actor = {
    name: actorData.name,
    flags: actorData.flags,
    _source: { flags: actorData.flags },
    items,
    async createEmbeddedDocuments(type, data) {
      created.push(...data);
      return data;
    },
    getFlag(scope) {
      throw new Error(`Flag scope "${scope}" is not valid or not currently active`);
    },
    sheet: { rendered: 0, render() { this.rendered++; } },
  };

  /*
   * An unlinked NPC token hands out a copy of its actor, with isToken true and
   * the same id as the actor in the directory. Writing to the copy is what
   * made the macro look as if it had done nothing.
   */
  const tokenCopy = {
    ...actor,
    isToken: true,
    id: 'mage-1',
    items: items.map((i) => ({ ...i })),
    createdHere: [],
    async createEmbeddedDocuments(type, data) {
      tokenCopy.createdHere.push(...data);
      return data;
    },
  };
  actor.id = 'mage-1';
  const selected = unlinkedToken ? tokenCopy : actor;

  const packList = packs.slice();
  let nextId = 1;

  const collection = {
    createCompendium: async ({ label, type }) => {
      const pack = new Pack('world.' + label.toLowerCase().replace(/\s+/g, '-'), [], label);
      pack.metadata.type = type;
      packList.push(pack);
      madePacks.push(label);
      return pack;
    },
  };

  return {
    created, notices, chat, actor, tokenCopy, intoPacks, madePacks,
    globals: {
      Item: {
        create: async (data, options = {}) => {
          const doc = { ...data, _id: 'neu-' + nextId++ };
          if (!options.pack) throw new Error('ohne Paket angelegt');
          const pack = packList.find((p) => p.collection === options.pack);
          if (!pack) throw new Error('unbekanntes Paket: ' + options.pack);
          pack.spells.push(doc);
          intoPacks.push({ pack: options.pack, data: doc });
          return { id: doc._id };
        },
      },
      CompendiumCollection: collection,

      canvas: { tokens: { controlled: [{ actor: selected }] } },
      game: {
        actors: { get: (id) => (id === 'mage-1' ? actor : undefined) },
        user: { id: 'u1', character: null },
        packs: {
          get: (c) => packList.find((p) => p.collection === c),
          find: (fn) => packList.find(fn),
          filter: (fn) => packList.filter(fn),
          [Symbol.iterator]: () => packList[Symbol.iterator](),
        },
      },
      ui: {
        notifications: {
          warn: (m) => notices.push(['warn', m]),
          info: (m) => notices.push(['info', m]),
        },
      },
      ChatMessage: { create: (m) => chat.push(m.content) },
      foundry: {
        utils: { getProperty },
        documents: { collections: { CompendiumCollection: collection } },
      },
    },
  };
}

module.exports = { makeWorld, makeSpell, Pack, getProperty };
