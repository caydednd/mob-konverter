/*
 * The Mob-Konverter dialog inside Foundry.
 *
 * Paste a stat block or a spell, look at what was read, then create it in the
 * world. The same parser the command line and the web page use is bundled in
 * above this file, so there is one source and one set of tests behind all
 * three.
 *
 * Measured against Foundry 14.363 with dnd5e 5.3.3: ApplicationV2 for the
 * window, the directory footer for the button - the place the other importers
 * in this world put theirs.
 */

const MODULE_ID = 'mob-konverter';
const { ApplicationV2 } = foundry.applications.api;

const SCHOOL_NAMES = {
  abj: 'Bannmagie', con: 'Beschwörung', div: 'Erkenntnismagie',
  enc: 'Verzauberung', evo: 'Hervorrufung', ill: 'Illusion',
  nec: 'Nekromantie', trs: 'Verwandlung',
};

const esc = foundry.utils.escapeHTML
  || ((s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c])));

/** "1/2" rather than "0.5", the way the books print it. */
function crLabel(cr) {
  if (cr === null || cr === undefined) return '?';
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
}

function findingsHtml(findings) {
  if (!findings.length) return '';
  return findings.map((f) => {
    const bad = f.level === 'error';
    return `<li class="mk-finding ${bad ? 'mk-bad' : 'mk-warn'}">`
      + `<strong>${esc(f.title)}</strong><br><span>${esc(f.detail)}</span></li>`;
  }).join('');
}

/** One row in the list: what it is, and whether anything was flagged. */
function rowHtml(result, index, selected, taken) {
  const errors = result.findings.filter((f) => f.level === 'error').length;
  const mark = errors ? `<span class="mk-dot mk-bad">● ${errors}</span>`
    : result.findings.length ? `<span class="mk-dot mk-warn">● ${result.findings.length}</span>`
      : '<span class="mk-dot mk-ok">●</span>';

  const spell = result.kind === 'spell';
  const name = spell ? result.spell.name : result.statblock.name;
  const detail = spell
    ? `${result.spell.level === 0 ? 'Zaubertrick' : `${result.spell.level}. Grad`}`
      + ` · ${SCHOOL_NAMES[result.spell.school] || '?'}`
    : `HG ${crLabel(result.statblock.cr)} · RK ${result.statblock.ac.value ?? '?'}`
      + ` · TP ${result.statblock.hp.average ?? '?'}`;

  return `<li class="mk-row ${index === selected ? 'mk-selected' : ''}" `
    + `data-action="pick" data-index="${index}">`
    + `<label><input type="checkbox" class="mk-take" data-index="${index}"`
    + `${taken.has(index) ? ' checked' : ''}> `
    + `<span class="mk-name">${esc(name || '(ohne Namen)')}</span></label>`
    + `<span class="mk-detail">${detail} ${mark}</span></li>`;
}

/* --- Gegenprobe am Kompendium ------------------------------------------- *
 *
 * Many stat blocks start life as an official monster with a few numbers
 * changed. Where a creature of the same name sits in a compendium, the two
 * can simply be held against each other, and anything that differs is worth
 * a look: either the text really changed it, or the converter misread it.
 *
 * This lives only here, in the module. The command line and the web page
 * have no compendium to ask.
 */

/** What a weapon item comes to once Foundry has worked it out. */
function weaponShape(item) {
  const att = (item.system.activities?.contents || []).find((a) => a.type === 'attack');
  if (!att) return null;
  const r = item.system.range || {};
  let toHit = '?';
  try { toHit = String(att.labels?.toHit ?? '?').replace(/\s+/g, ''); } catch (e) {}
  let damage = '?';
  try { damage = (att.labels?.damage || []).map((d) => d.formula).join(' + ') || '?'; } catch (e) {}
  return {
    treffer: toHit,
    schaden: damage,
    reichweite: [r.reach, r.value, r.long].filter((v) => v !== null && v !== undefined && v !== '').join('/') || '-',
  };
}

/**
 * Holds a built actor against the official one of the same name.
 *
 * Returns null when no compendium knows the name - that is the normal case
 * for homebrew and is not worth saying anything about.
 */
async function compareToCompendium(doc) {
  const name = (doc.name || '').trim();
  if (!name) return null;

  let echt = null;
  let quelle = '';
  for (const pack of game.packs.filter((pk) => pk.documentName === 'Actor')) {
    try {
      await pack.getIndex();
      const treffer = pack.index.find((e) => e.name.toLowerCase() === name.toLowerCase());
      if (!treffer) continue;
      echt = await pack.getDocument(treffer._id);
      quelle = pack.metadata.label;
      break;
    } catch (e) { /* ein Kompendium, das nicht aufgeht, übergeht man */ }
  }
  if (!echt) return null;

  /*
   * The comparison runs on a prepared actor, not on the raw data. Armour
   * class is the reason: the books' monsters work theirs out from armour
   * items, this converter writes the printed number flat, and only the
   * prepared value says what the sheet will show.
   */
  const temp = await Actor.create(
    Object.assign(foundry.utils.deepClone(doc), { name: `__mk_probe_${foundry.utils.randomID()}` }),
    { temporary: true }
  );

  const zeilen = [];
  const vergleiche = (feld, a, b) => {
    if (String(a ?? '-') !== String(b ?? '-')) zeilen.push({ feld, meiner: a ?? '-', echt: b ?? '-' });
  };

  vergleiche('Rüstungsklasse', temp.system.attributes.ac.value, echt.system.attributes.ac.value);
  vergleiche('Trefferpunkte', temp.system.attributes.hp.max, echt.system.attributes.hp.max);
  vergleiche('Herausforderungsgrad', temp.system.details.cr, echt.system.details.cr);
  for (const k of ['str', 'dex', 'con', 'int', 'wis', 'cha']) {
    vergleiche(k.toUpperCase(), temp.system.abilities[k]?.value, echt.system.abilities[k]?.value);
  }
  vergleiche('Bewegungsrate', temp.system.attributes.movement.walk, echt.system.attributes.movement.walk);

  let verglichen = 0;
  for (const mi of temp.items) {
    const ei = echt.items.find((x) => x.name.toLowerCase() === mi.name.toLowerCase());
    if (!ei) continue;
    const a = weaponShape(mi);
    const b = weaponShape(ei);
    if (!a || !b) continue;
    verglichen++;
    for (const f of ['treffer', 'schaden', 'reichweite']) {
      if (String(a[f]) !== String(b[f])) {
        zeilen.push({ feld: `${mi.name}: ${f}`, meiner: a[f], echt: b[f] });
      }
    }
  }

  return { quelle, zeilen, waffen: verglichen };
}

function compareHtml(v) {
  if (!v) return '';
  const kopf = `<h3 class="mk-head">Gegenprobe an ${esc(v.quelle)}</h3>`;
  if (!v.zeilen.length) {
    return kopf + '<ul class="mk-findings"><li class="mk-finding mk-ok">'
      + `<strong>Deckungsgleich.</strong><br><span>Grundwerte und ${v.waffen} `
      + 'gleichnamige Waffe(n) stimmen mit dem Kompendium überein.</span></li></ul>';
  }
  return kopf
    + '<p class="mk-hint">Abweichungen sind kein Fehler: Der Text kann den Wert '
    + 'wirklich geändert haben. Nachsehen lohnt trotzdem.</p>'
    + '<ul class="mk-findings">'
    + v.zeilen.map((z) => '<li class="mk-finding mk-warn">'
      + `<strong>${esc(z.feld)}</strong><br>`
      + `<span>hier ${esc(String(z.meiner))} · im Kompendium ${esc(String(z.echt))}</span></li>`).join('')
    + '</ul>';
}

/* --- Zufalls-NPC --------------------------------------------------------- *
 *
 * The generator writes a stat block as text and nothing else, so what it
 * rolls goes through the same parser, the same checks and the same create
 * button as a stat block pasted out of a book. The dialog only fills the box
 * and presses Lesen.
 */

/** The dropdowns, built from the generator's own tables rather than repeated here. */
function genControls(gen) {
  const o = require('npcgen').generatorOptions();
  const sel = (value, current) => (String(value) === String(current) ? ' selected' : '');

  const roles = ['<option value="">Zufall</option>']
    .concat(o.roles.map((r) => `<option value="${r.key}"${sel(r.key, gen.role)}>${esc(r.label)}</option>`))
    .join('');

  const group = (label, list) => `<optgroup label="${label}">`
    + list.map((r) => `<option value="${r.key}"${sel(r.key, gen.race)}>${esc(r.label)}</option>`).join('')
    + '</optgroup>';
  const races = ['<option value="">Zufall</option>']
    .concat(group('Völker', o.races.filter((r) => r.pools.includes('volk'))))
    .concat(group('Monster', o.races.filter((r) => r.pools.includes('monster'))))
    .join('');

  const crs = ['<option value="">Zufall</option>']
    .concat(o.crs.map((c) => `<option value="${c.value}"${sel(c.value, gen.cr)}>${esc(c.label)}</option>`))
    .join('');

  return '<fieldset class="mk-gen">'
    + '<legend><i class="fa-solid fa-dice-d20"></i> Zufalls-NPC</legend>'
    + '<div class="mk-gen-row">'
    + `<label>Art <select class="mk-gen-role">${roles}</select></label>`
    + `<label>Volk <select class="mk-gen-race">${races}</select></label>`
    + `<label>HG <select class="mk-gen-cr">${crs}</select></label>`
    + '<button type="button" class="mk-primary" data-action="roll">'
    + '<i class="fa-solid fa-dice-d20"></i> Würfeln</button>'
    + '</div>'
    + '<p class="mk-hint">Was auf <em>Zufall</em> steht, wird ausgewürfelt. Der '
    + 'fertige Statblock landet im Feld darunter und ist schon gelesen - er '
    + 'lässt sich vor dem Anlegen noch von Hand ändern.</p>'
    + '</fieldset>';
}

class KonverterApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: MODULE_ID,
    tag: 'div',
    classes: ['mob-konverter'],
    window: { title: 'Statblock oder Zauber einfügen', icon: 'fa-solid fa-wand-magic-sparkles', resizable: true },
    position: { width: 760, height: 760 },
    actions: {
      read: KonverterApp.onRead,
      create: KonverterApp.onCreate,
      pick: KonverterApp.onPick,
      clear: KonverterApp.onClear,
      roll: KonverterApp.onRoll,
    },
  };

  results = [];
  selected = 0;
  text = '';
  message = null;

  /*
   * Which rows are ticked, kept here rather than read off the checkboxes.
   * The dialog redraws itself whenever another row is selected, and a tick
   * that lives only in the DOM is gone the moment that happens: unticking a
   * creature and then looking at another one quietly brought it back.
   */
  taken = new Set();

  /*
   * What the generator's dropdowns are set to. Kept here for the same reason
   * as the ticks: the dialog redraws itself from scratch, and a choice that
   * lives only in the DOM is gone the moment it does - rolling twice in a row
   * would quietly fall back to Zufall.
   */
  gen = { role: '', race: '', cr: '' };

  /*
   * The compendium check, per row. It costs a compendium read and a
   * temporary actor, so it is kept once made and not redone on every redraw.
   */
  compared = new Map();

  async _renderHTML() {
    return this.bodyHtml();
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    const box = content.querySelector('.mk-input');
    if (box) {
      box.value = this.text;
      box.addEventListener('input', (ev) => { this.text = ev.target.value; });
    }
    // A dropdown changed and then left alone must survive the next redraw.
    for (const [cls, key] of [['.mk-gen-role', 'role'], ['.mk-gen-race', 'race'], ['.mk-gen-cr', 'cr']]) {
      const node = content.querySelector(cls);
      if (node) node.addEventListener('change', (ev) => { this.gen[key] = ev.target.value; });
    }
  }

  folderOptions() {
    const kind = this.results[0]?.kind === 'spell' ? 'Item' : 'Actor';
    const folders = game.folders.filter((f) => f.type === kind);
    return ['<option value="">(kein Ordner)</option>']
      .concat(folders.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`))
      .join('');
  }

  bodyHtml() {
    const r = this.results[this.selected];
    const spells = this.results[0]?.kind === 'spell';

    let html = '<div class="mk-wrap">';

    html += genControls(this.gen);

    html += '<p class="mk-hint">Text einfügen und auf <em>Lesen</em> drücken. '
      + 'Ob es Kreaturen oder Zauber sind, erkennt der Konverter selbst.</p>'
      + `<textarea class="mk-input" rows="8" spellcheck="false" `
      + `placeholder="Goblin\nKleiner Humanoid (Goblinoid), neutral böse\nRüstungsklasse 15 ..."></textarea>`
      + '<div class="mk-buttons">'
      + '<button type="button" data-action="read"><i class="fa-solid fa-magnifying-glass"></i> Lesen</button>'
      + '<button type="button" data-action="clear"><i class="fa-solid fa-eraser"></i> Leeren</button>'
      + '</div>';

    if (this.message) {
      html += `<div class="mk-note ${this.message.level}">${esc(this.message.text)}</div>`;
    }

    if (this.results.length) {
      html += `<h3 class="mk-head">${this.results.length} `
        + `${spells ? 'Zauber' : 'Kreatur(en)'} erkannt</h3>`
        + '<ul class="mk-list">'
        + this.results.map((res, i) => rowHtml(res, i, this.selected, this.taken)).join('')
        + '</ul>';

      if (r && r.findings.length) {
        html += '<h3 class="mk-head">Prüfung</h3>'
          + `<ul class="mk-findings">${findingsHtml(r.findings)}</ul>`;
      }

      if (!spells && this.compared.has(this.selected)) {
        html += compareHtml(this.compared.get(this.selected));
      }

      const unparsed = spells ? r?.spell.unparsed : r?.statblock.unparsed;
      if (unparsed && unparsed.length) {
        html += `<h3 class="mk-head">${unparsed.length} Zeile(n) nicht zugeordnet</h3>`
          + '<ul class="mk-findings">'
          + unparsed.map((l) => `<li class="mk-finding mk-warn">${esc(l)}</li>`).join('')
          + '</ul>';
      }

      html += '<div class="mk-buttons mk-footer">'
        + `<label>Ordner <select class="mk-folder">${this.folderOptions()}</select></label>`
        + '<button type="button" class="mk-primary" data-action="create">'
        + `<i class="fa-solid fa-plus"></i> Angehakte anlegen</button>`
        + '</div>';
    }

    html += '</div>';
    return html;
  }

  /** Reads the ticks out of the dialog and into the set that outlives it. */
  rememberTicks() {
    const boxes = this.element.querySelectorAll('.mk-take');
    if (!boxes.length) return;
    this.taken = new Set();
    boxes.forEach((b) => { if (b.checked) this.taken.add(Number(b.dataset.index)); });
  }

  chosen() {
    return [...this.taken].sort((a, b) => a - b);
  }

  static onRead() {
    const box = this.element.querySelector('.mk-input');
    this.text = box ? box.value : this.text;
    this.message = null;

    if (!this.text.trim()) {
      this.message = { level: 'mk-warn', text: 'Es steht noch nichts im Feld.' };
      this.results = [];
      return this.render();
    }

    this.compared = new Map();

    try {
      this.results = window.MobKonverter.convertAll(this.text);
    } catch (err) {
      this.results = [];
      this.message = { level: 'mk-bad', text: `Fehler beim Lesen: ${err.message}` };
      return this.render();
    }

    const first = this.results[0];
    const name = first && (first.kind === 'spell' ? first.spell.name : first.statblock.name);
    if (!this.results.length || !name) {
      this.results = [];
      this.message = {
        level: 'mk-bad',
        text: 'Kein Name erkannt - die erste Zeile muss der Name sein.',
      };
    }

    this.selected = 0;
    this.taken = new Set(this.results.map((_, i) => i));
    this.render();
    return this.checkSelected();
  }

  static onPick(event, target) {
    this.rememberTicks();
    // A click on the checkbox itself only ticks it; it must not switch rows.
    if (event.target.classList.contains('mk-take')) return this.render();
    this.selected = Number(target.dataset.index);
    this.render();
    return this.checkSelected();
  }

  /**
   * Runs the compendium check for the row on screen, then draws it.
   *
   * It reads a compendium, so it cannot happen while the dialog is being
   * built; it is done afterwards and the dialog redrawn. Once per row: the
   * answer is kept, and a row already checked costs nothing.
   */
  async checkSelected() {
    const i = this.selected;
    const r = this.results[i];
    if (!r || r.kind !== 'statblock' || this.compared.has(i)) return;
    try {
      this.compared.set(i, await compareToCompendium(r.actor));
    } catch (err) {
      console.warn(`${MODULE_ID} | Gegenprobe fehlgeschlagen`, err);
      this.compared.set(i, null);
    }
    if (this.selected === i) this.render();
  }

  /** Reads the dropdowns into the state that outlives the redraw. */
  rememberChoices() {
    const el = this.element;
    if (!el) return;
    const value = (cls) => {
      const node = el.querySelector(cls);
      return node ? node.value : '';
    };
    this.gen = {
      role: value('.mk-gen-role'),
      race: value('.mk-gen-race'),
      cr: value('.mk-gen-cr'),
    };
  }

  /**
   * Rolls an NPC, puts it in the box and reads it straight away.
   *
   * Reading it is the point: the checks run, the compendium is asked, and
   * whatever the generator got wrong is on screen before anything reaches
   * the world. A rolled creature is held to the same standard as a pasted one.
   */
  static async onRoll() {
    this.rememberChoices();

    let rolled;
    try {
      rolled = require('npcgen').generateNpc({
        role: this.gen.role || null,
        race: this.gen.race || null,
        cr: this.gen.cr === '' ? null : Number(this.gen.cr),
      });
    } catch (err) {
      this.message = { level: 'mk-bad', text: `Würfeln fehlgeschlagen: ${err.message}` };
      console.error('Mob-Konverter:', err);
      return this.render();
    }

    this.text = rolled.text;
    const box = this.element.querySelector('.mk-input');
    if (box) box.value = this.text;

    await KonverterApp.onRead.call(this);

    // onRead clears the message line, so the result is said afterwards.
    const m = rolled.meta;
    this.message = {
      level: 'mk-ok',
      text: `Gewürfelt: ${m.name} - ${m.roleLabel}, ${m.raceLabel}, HG ${m.crLabel}`,
    };
    return this.render();
  }

  static onClear() {
    this.text = '';
    this.results = [];
    this.taken = new Set();
    this.message = null;
    return this.render();
  }

  static async onCreate() {
    this.rememberTicks();
    const picked = this.chosen();
    if (!picked.length) {
      this.message = { level: 'mk-warn', text: 'Nichts angehakt.' };
      return this.render();
    }

    const select = this.element.querySelector('.mk-folder');
    const folder = select && select.value ? select.value : null;
    const spells = this.results[0].kind === 'spell';

    /*
     * The ids the converter generates are for a file on disk. Foundry hands
     * out its own when a document is created here, and keeping ours would
     * collide with whatever already carries that id in this world.
     */
    const docs = picked.map((i) => {
      const doc = foundry.utils.deepClone(
        spells ? this.results[i].item : this.results[i].actor
      );
      delete doc._id;
      doc.folder = folder;
      return doc;
    });

    try {
      const made = spells
        ? await Item.implementation.createDocuments(docs)
        : await Actor.implementation.createDocuments(docs);
      const namen = made.map((d) => d.name).join(', ');
      this.message = {
        level: 'mk-ok',
        text: `${made.length} angelegt: ${namen}`,
      };
      /*
       * Untick what was just created. Otherwise a second press of the same
       * button makes a second copy, and that only shows up in the sidebar.
       */
      for (const i of picked) this.taken.delete(i);
      ui.notifications.info(`Mob-Konverter: ${made.length} angelegt.`);
    } catch (err) {
      this.message = { level: 'mk-bad', text: `Anlegen fehlgeschlagen: ${err.message}` };
      console.error('Mob-Konverter:', err);
    }
    return this.render();
  }
}

/** The button, in the footer where this world's other importers put theirs. */
function addButton(directory) {
  const el = directory.element;
  if (!el || el.querySelector('.mk-open')) return;
  const footer = el.querySelector('footer.directory-footer') || el;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mk-open';
  button.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> '
    + '<span>Statblock einfügen</span>';
  button.addEventListener('click', () => new KonverterApp().render(true));
  footer.appendChild(button);
}

Hooks.on('renderActorDirectory', (app) => {
  if (game.user.isGM) addButton(app);
});

Hooks.on('renderItemDirectory', (app) => {
  if (game.user.isGM) addButton(app);
});

Hooks.once('ready', () => {
  window.MobKonverter = Object.assign(window.MobKonverter || {}, {
    convertAll: require('convert').convertAll,
    convert: require('convert').convert,
    generateNpc: require('npcgen').generateNpc,
    open: () => new KonverterApp().render(true),
    App: KonverterApp,
  });
  console.log('Mob-Konverter bereit. window.MobKonverter.open() öffnet den Dialog.');
});
