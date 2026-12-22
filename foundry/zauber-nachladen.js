/*
 * Zauber nachladen - Makro fuer Foundry VTT (dnd5e)
 *
 * Holt die Zauber, die der Konverter aus dem Statblock gelesen hat, aus den
 * Kompendien dieser Welt und legt sie auf dem gewaehlten NPC ab.
 *
 * Gesucht wird ueber den NAMEN, nicht ueber eine Kompendium-Adresse: jede Welt
 * legt ihre Zauber woanders ab, und die Dokument-IDs unterscheiden sich von
 * Paket zu Paket. Der Name ist das einzig Verlaessliche.
 *
 * Benutzung: Token waehlen oder Blatt oeffnen, dann das Makro ausfuehren.
 */

/* --- Einstellungen ------------------------------------------------------ */

/*
 * Zauber, die in keinem Kompendium stehen, selbst anlegen.
 *
 * Auf false gestellt meldet das Makro sie nur, wie bisher. Angelegt wird in
 * einem eigenen Welt-Kompendium, nicht in einem fremden: kauft man den Band
 * spaeter doch, liegt der gekaufte Zauber woanders und laesst sich von Hand
 * aussortieren, ohne die Eigenbauten mitzunehmen.
 */
const EIGENE_ANLEGEN = true;
const EIGENES_PAKET = 'Eigene Zauber';

/* ------------------------------------------------------------------------ */

(async () => {
  const selected = canvas.tokens.controlled[0]?.actor ?? game.user.character;
  if (!selected) {
    ui.notifications.warn('Kein Token gewaehlt.');
    return;
  }

  /*
   * Write to the actor in the sidebar, not to the token's own copy.
   *
   * An NPC token is unlinked (prototypeToken.actorLink is false), so the token
   * carries a copy of its actor and `token.actor` hands you that copy. Spells
   * written there appear on the token and nowhere else, which looks exactly
   * like nothing having happened when the sheet from the sidebar is open.
   */
  const actor = selected.isToken
    ? (game.actors.get(selected.id) ?? selected)
    : selected;
  const wroteToDirectory = actor !== selected;

  /*
   * Read the list straight out of the document data.
   *
   * NOT actor.getFlag(): that checks the scope against the active packages and
   * throws for anything that is not a module, which this tool is not. The data
   * is stored and read back fine; only the helper refuses it.
   */
  const get = foundry.utils.getProperty;
  let blocks = get(actor, 'flags.statblock2foundry.spellcasting')
    ?? get(actor, '_source.flags.statblock2foundry.spellcasting');

  /*
   * Fallback for an NPC converted before the flag existed: the spell names are
   * also in the Spellcasting feat, as the labels of its compendium links.
   */
  if (!blocks?.length) {
    const feat = actor.items.find(
      (i) => i.type === 'feat' && /spellcasting|zauber/i.test(i.name)
    );
    const html = feat?.system?.description?.value ?? '';
    const names = [...html.matchAll(/@UUID\[[^\]]+\]\{([^}]+)\}/g)].map((m) => m[1]);
    if (names.length) {
      blocks = [{ innate: /innate|angeboren/i.test(feat.name), groups: [
        { mode: 'prepared', level: null, slots: null, perDay: null, spells: names },
      ] }];
      ui.notifications.info('Zauberliste aus der Beschreibung gelesen.');
    }
  }

  if (!blocks?.length) {
    ui.notifications.warn(`${actor.name} bringt keine Zauberliste mit.`);
    return;
  }

  // Every spell compendium this world can see, player packs included.
  const packs = game.packs.filter((p) => p.metadata.type === 'Item');
  const index = new Map();
  for (const pack of packs) {
    const entries = await pack.getIndex({ fields: ['type', 'system.level'] });
    for (const entry of entries) {
      if (entry.type !== 'spell') continue;
      const key = entry.name.toLowerCase();
      // The first pack wins, so a world's own version beats the system's.
      if (!index.has(key)) index.set(key, { pack: pack.collection, id: entry._id });
    }
  }

  const found = [];
  const missing = [];
  const invented = [];

  /*
   * The compendium for spells this world does not have. Looked up by label and
   * created on first need, so a run that finds everything leaves no empty pack
   * behind.
   */
  let ownPack = null;
  const getOwnPack = async () => {
    if (ownPack) return ownPack;
    ownPack = game.packs.find(
      (p) => p.metadata.type === 'Item'
        && p.metadata.packageType === 'world'
        && p.metadata.label === EIGENES_PAKET
    ) ?? null;
    if (!ownPack) {
      const Collection = foundry.documents?.collections?.CompendiumCollection
        ?? globalThis.CompendiumCollection;
      ownPack = await Collection.createCompendium({ label: EIGENES_PAKET, type: 'Item' });
      ui.notifications.info(`Kompendium "${EIGENES_PAKET}" angelegt.`);
    }
    return ownPack;
  };

  /*
   * Writes a spell the stat block names but no compendium holds.
   *
   * Only what the stat block actually states is filled in: the name, and the
   * level from the heading it stood under. The description is left to be
   * written by hand and says so, because inventing a spell's text would put
   * words in the book's mouth. An innate list gives no level at all, so one is
   * assumed and the entry says which.
   */
  const createStub = async (name, group) => {
    const pack = await getOwnPack();
    const guessed = group.level === null || group.level === undefined;
    const hinweis = guessed
      ? '<p><em>Grad unbekannt - der Statblock nennt bei angeborenem Zaubern keinen. '
        + 'Hier als 1. Grad eingetragen; bitte pruefen.</em></p>'
      : '';
    const doc = await Item.create({
      name,
      type: 'spell',
      system: {
        level: guessed ? 1 : group.level,
        description: { value:
          `<p><em>Von "Zauber nachladen" angelegt fuer ${actor.name}, weil dieser `
          + 'Zauber in keinem Kompendium dieser Welt steht. Die Wirkung muss von '
          + 'Hand nachgetragen werden.</em></p>' + hinweis },
      },
    }, { pack: pack.collection });
    return doc ? { pack: pack.collection, id: doc.id } : null;
  };
  const already = new Set(
    actor.items.filter((i) => i.type === 'spell').map((i) => i.name.toLowerCase())
  );

  for (const block of blocks) {
    for (const group of block.groups) {
      for (const name of group.spells) {
        const key = name.toLowerCase();

        // Running the macro twice should not double every spell.
        if (already.has(key)) continue;

        let hit = index.get(key);
        if (!hit) {
          if (!EIGENE_ANLEGEN) { missing.push(name); continue; }
          hit = await createStub(name, group);
          if (!hit) { missing.push(name); continue; }
          // So a second mention in the same run reuses the new entry.
          index.set(key, hit);
          invented.push(name);
        }

        const doc = await game.packs.get(hit.pack).getDocument(hit.id);
        const data = doc.toObject();
        delete data._id;

        /*
         * dnd5e knows atwill, innate, ritual, pact and spell as methods
         * (CONFIG.DND5E.spellcastingMethods, read in a live world). A stat
         * block tells at-will and per-day apart, so the sheet should too:
         * lumping both under innate puts a limit on a spell that has none.
         */
        data.system.method = { atwill: 'atwill', innate: 'innate' }[group.mode]
          ?? (block.innate ? 'innate' : 'spell');
        data.system.prepared = group.level === 0 ? 2 : 1;

        if (group.perDay !== null && group.perDay !== undefined) {
          data.system.uses = {
            max: String(group.perDay),
            spent: 0,
            recovery: [{ period: 'lr', type: 'recoverAll' }],
          };
        }

        already.add(key);
        found.push(data);
      }
    }
  }

  if (found.length) await actor.createEmbeddedDocuments('Item', found);

  // The open sheet does not always notice items arriving from a macro.
  actor.sheet?.render(false);

  // "davon", so the two counts are not read as adding up.
  const davon = invented.length ? `, davon ${invented.length} neu angelegt` : '';
  const parts = [
    `<p><strong>${actor.name}</strong>: ${found.length} Zauber eingetragen${davon}.</p>`,
  ];
  if (wroteToDirectory && found.length) {
    parts.push('<p><em>Eingetragen beim Actor in der Seitenleiste. Der Token '
      + 'auf der Karte ist eine aeltere Kopie: einmal loeschen und neu '
      + 'herausziehen, dann hat er die Zauber auch.</em></p>');
  }
  /*
   * Newly made entries are reported apart from the ones that were looked up.
   * They carry no description, so saying only "entered" would leave the sheet
   * looking finished when half of it is still blank.
   */
  if (invented.length) {
    parts.push(`<p>Neu angelegt in "${EIGENES_PAKET}": ${invented.join(', ')}</p>`);
    parts.push('<p><em>Diese stehen in keinem Kompendium dieser Welt. Angelegt '
      + 'sind nur Name und Grad; die Wirkung fehlt und muss von Hand '
      + 'nachgetragen werden.</em></p>');
  }
  if (missing.length) {
    parts.push(`<p>Nicht gefunden: ${missing.join(', ')}</p>`);
    parts.push('<p><em>Diese stehen in keinem Kompendium dieser Welt. '
      + 'Eigene Zauber muessen von Hand angelegt werden.</em></p>');
  }
  ChatMessage.create({ content: parts.join(''), whisper: [game.user.id] });
  ui.notifications.info(
    `${found.length} eingetragen`
    + (invented.length ? `, davon ${invented.length} neu angelegt` : '')
    + (missing.length ? `, ${missing.length} nicht gefunden` : '')
    + '.'
  );
})();
