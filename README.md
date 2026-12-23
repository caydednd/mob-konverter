# Mob-Konverter (statblock2foundry)

Wandelt Statblock-Text in einen fertigen Foundry-VTT-NPC um.
Gedacht für alles, was *nicht* im D&D-Beyond-Account liegt: Homebrew,
PDFs, Abenteuer von itch.io, abgetippte Statblocks aus Printbüchern.

Zielsystem: **Foundry v14.363, dnd5e 5.3.3, Regelsatz 2024** – abgeglichen
gegen echte Kompendiumseinträge, Feld für Feld.

## Installation in Foundry

*Add-on Modules → Install Module → Manifest URL*, und dort:

```
https://github.com/caydednd/mob-konverter/releases/latest/download/module.json
```

Danach in der Welt unter *Module Management* aktivieren. Der Knopf
**Statblock einfügen** sitzt dann unten in der Actors- und der Items-Leiste.

Die Adresse zeigt immer auf die neueste Fassung; sie muss nie geändert
werden.

## Benutzung

### Im Browser

`web/index.html` im Browser öffnen: Statblock einfügen, umwandeln,
JSON herunterladen. Eine einzelne Datei ohne Installation, läuft auch auf
dem Tablet am Spieltisch. Nach Änderungen an `src/` neu bauen:

```
npm run build:web
```

Das Bündelskript liest dieselben Quellen wie Kommandozeile und Tests, der
Parser existiert also nur einmal.

### Auf der Kommandozeile

```
node bin/convert.js monster.txt              # -> out/<Name>.json
node bin/convert.js monster.txt -o npc.json  # eigenes Ziel
node bin/convert.js abenteuer.txt -o out/kap3   # mehrere: -o ist der Ordner
type monster.txt | node bin/convert.js -     # von der Standardeingabe
npm test                                     # Testsuite
```

Danach in Foundry: Rechtsklick im Actors-Reiter → **Import Data** → die
erzeugte JSON-Datei wählen.

## Mehrere Kreaturen auf einmal

Eine Datei darf beliebig viele Statblöcke hintereinander enthalten. Jede
Kreatur wird einzeln umgewandelt und bekommt ihre eigene Datei; im Browser
erscheint eine Liste, aus der man die Kreaturen durchklickt.

Getrennt wird an der **Typzeile** — »Large celestial, lawful good«. Die steht
genau einmal pro Statblock und sonst nirgends, und dieselbe Funktion, die der
Parser zum Lesen benutzt, entscheidet hier über den Schnitt. Damit können die
beiden nicht auseinanderlaufen.

Die naheliegende Trennung an Leerzeilen wäre unbrauchbar: Statblöcke stecken
voller Leerzeilen. Wer trotzdem selbst bestimmen will, wo geschnitten wird,
setzt eine Zeile aus drei Strichen (`---`) dazwischen — die gewinnt dann über
die automatische Erkennung.

Dass dabei nichts verlorengeht, hält ein Test fest: Zehn Statblöcke werden
aneinandergehängt, wieder getrennt und jeder einzeln gegen das Ergebnis
geprüft, das er allein ergeben hätte. Weicht auch nur eine Kreatur ab,
schlägt der Test fehl.

Gleichnamige Kreaturen bekommen Nummern (`Mage.json`, `Mage 2.json`), auf der
Kommandozeile wie im Browser. »Mage« steht in mehreren Büchern, und ohne das
würde die zweite die erste stillschweigend überschreiben.

## Eingabeformate

Beide Statblock-Generationen werden erkannt:

- **2014** – `Armor Class 17 (chain shirt)`, `Melee Weapon Attack: +4 to hit`,
  `Challenge 1 (200 XP)`
- **2024** – `AC 15`, `Melee Attack Roll: +4`, `CR 1/4 (XP 50; PB +2)`,
  dreispaltige Attributstabelle mit Rettungswurf-Spalte

Das Feld `unparsed` sammelt jede Zeile, die nicht zugeordnet werden konnte –
auch Einträge ohne erkennbare Überschrift, die sonst beim Item-Bau still
verloren gingen. Beide Oberflächen zeigen die Liste an. Bleibt sie leer,
wurde der Statblock vollständig erfasst.

## Was abgebildet wird

| Statblock | Foundry |
|---|---|
| Größe, Typ, Untertyp, Gesinnung | `details.type`, `traits.size`, Token-Größe |
| Rüstungsklasse | `attributes.ac` mit `calc: "flat"` |
| Trefferpunkte + Würfelformel | `attributes.hp` |
| Bewegung, Schweben | `attributes.movement` (als Zeichenketten) |
| Sinne | `attributes.senses.ranges` |
| Attribute | `abilities.<x>.value` |
| Rettungswürfe | `abilities.<x>.proficient` + Restbonus |
| Fertigkeiten | `skills.<x>.value` als Übungsmultiplikator (0/1/2) |
| Resistenzen, Immunitäten | `traits.dr` / `di` / `dv` / `ci` |
| Sprachen | `traits.languages`, Unbekanntes nach `custom` |
| Angriffe | Waffen-Item mit `attack`-Activity, `flat: true` |
| Zusatzschaden | `damage.parts` der Activity, `includeBase: true` |
| Rettungswurf-Effekte | `save`-Activity mit DC und `onSave` |
| Flächen | `target.template` (Kegel, Linie, Radius, Würfel) |
| Aufladungen | `uses.recovery` (Recharge, X/Tag, Kurze Rast) |

„Recharge 5–6" wird zu einer einzigen Zahl, `formula: "5"` – gemeint ist „ab
5 aufwärts". Das sieht nach Datenverlust aus, ist aber genau die Schreibweise
des Systems: Der Adult Red Dragon aus `dnd5e.monsters` führt dieselbe Zahl,
und das Blatt macht daraus **Recharge [5+]**. Live gegengeprüft.
| Eigenschaften | Feat-Item mit `properties: ["trait"]` |
| Legendäre Aktionen | Feat-Item mit `activation.type: "legendary"` |
| Legendäre Widerstandskraft | `resources.legres.max` |
| benannte Merkmale (Alert, Reliable Talent …) | `flags.dnd5e.*` |
| "critical hit on a roll of 19 or 20" | `flags.dnd5e.weaponCriticalThreshold` |

### Bewusste Entscheidungen

- **Angriffsbonus ist festgenagelt** (`attack.flat: true`). Der Wert aus dem
  Statblock gilt, statt ihn aus Attribut und Übungsbonus neu zu errechnen.
  Bei Homebrew weichen die Zahlen oft von der Formel ab – dann soll das
  dastehen, was dasteht.
- **Fertigkeitsboni werden zurückgerechnet.** `Perception +8` wird nicht als
  Bonus gespeichert, sondern als Multiplikator plus Restbonus, weil Foundry
  es so führt. Geprüft gegen die Riesen-Eule: `+5` bei WIS 13 und UB 2
  ergibt Multiplikator 2, genau wie im Original-Export.
- **Schadensbonus abzüglich Attributsmodifikator.** Foundry addiert den
  Modifikator bei Waffenschaden selbst dazu. Gespeichert wird deshalb nur
  der Rest. Welches Attribut Foundry nimmt, wurde im echten Import gemessen,
  nicht geraten – siehe unten.

## Zauberwirker

Zum Ausprobieren: [TESTEN.md](TESTEN.md) führt Schritt für Schritt durch
vier Testfälle, vom Normalfall bis zum Homebrew mit fehlenden Zaubern.

Erkannt werden beide Schreibweisen, als Eigenschaft wie als Aktion:

- **Vorbereitet (2014)** – `Cantrips (at will):`, `3rd level (3 slots):`
- **Angeboren** – `At will:`, `1/day each:`
- **2024** – `At Will:`, `2/Day Each:`

Aus dem Kopfsatz kommen Zauberattribut, Schwierigkeitsgrad, Angriffsbonus,
Zauberwirkergrad und Klasse. Über mehrere Zeilen umgebrochene Zauberlisten
werden zusammengeführt, Zusätze wie `mage armor (self only)` bleiben als
Notiz neben dem Namen stehen statt im Namen zu kleben.

Im Actor landen daraus:

| Feld | Inhalt |
| --- | --- |
| `system.attributes.spellcasting` | Zauberattribut, z. B. `int` |
| `system.spells.spellN` | `{value, override}` für jeden Grad mit Plätzen |
| `system.attributes.spell.level` | Zauberwirkergrad – **Foundry skaliert Zaubertricks daran** |
| `system.bonuses.spell.dc` | nur gesetzt, wenn der gedruckte SG von der Rechnung abweicht |
| `flags.statblock2foundry` | die gelesene Zauberliste, für das Makro |

### Zauber auf das Blatt holen

Die Zauber kommen **nicht** als Items aus dem Konverter – dazu unten mehr.
Stattdessen liegt dem Projekt ein Makro bei:

`foundry/zauber-nachladen.js`

In Foundry als Skript-Makro anlegen, NPC-Token wählen, ausführen. Es liest die
Zauberliste, die der Konverter unter `flags.statblock2foundry` mitgibt, sucht
jeden Zauber **über seinen Namen** in allen Kompendien der Welt und legt die
echten Zauber auf dem Blatt ab – mit Schule, Komponenten, Reichweite und
Schadensformel. Zaubertricks werden als immer vorbereitet eingetragen,
angeborene Zauber als solche, „X/Tag" bekommt seine Verwendungen.

#### Lücken schließen

Was in keinem Kompendium steht, legt das Makro selbst an – in einem eigenen
Welt-Kompendium **Eigene Zauber**, das beim ersten Bedarf entsteht. Eingetragen
wird nur, was der Statblock wirklich hergibt: der Name und der Grad aus seiner
Gruppenüberschrift. Die Beschreibung bleibt leer und sagt das auch, denn eine
plausible Wirkung zu erfinden hieße, dem Buch Worte in den Mund zu legen.

Der Nutzen liegt im zweiten Durchlauf: Der Eintrag steht ab sofort im Index,
also findet ihn dasselbe Makro beim nächsten Monster ganz normal über den Namen
und legt ihn nicht erneut an. Live geprüft an *Death* – erster Lauf 21
eingetragen, davon 6 neu angelegt; zweiter Lauf 21 eingetragen, 0 neu, das
Kompendium blieb bei 6 Einträgen.

Warum ein eigenes Paket und nicht ein vorhandenes: Kauft man den Band später
doch, liegt der gekaufte Zauber woanders, und die Eigenbauten lassen sich
aussortieren, ohne das Gekaufte mitzunehmen.

Abschalten über `EIGENE_ANLEGEN = false` im Kopf des Makros; dann meldet es
fehlende Zauber nur noch namentlich, wie zuvor. Angelegt wird ohnehin nichts,
solange alles gefunden wird – ein leeres Kompendium bleibt nicht zurück.

Nennt ein angeborener Zauberblock keinen Grad – Statblöcke tun das nie –, wird
der 1. Grad angenommen und der Eintrag sagt, dass er angenommen ist.

Warum über den Namen und nicht über die Adresse: Die Dokument-IDs sind von
Paket zu Paket verschieden. Dieselbe Welt führt *Acid Splash* im SRD-Paket als
`phbsplAcidSplash` und im DDB-Paket als `AcidSplash14IIII`. *Chromatic Orb*
heißt dort `ChromatOrb24IIII` – willkürlich gekürzt und nicht herleitbar. Der
Name ist das einzig Verlässliche.

### Warum keine Zauber-Items

Die Zauber werden **bewusst nicht** als Items angelegt. Ein Statblock nennt
nur den Namen – Schule, Komponenten, Wirkungsdauer, Reichweite und
Schadensformel stehen nicht darin. Ein daraus gebautes Item wäre eine hohle
Hülle, die nichts würfelt und nebenbei einen falschen Grad behauptet.

Genau das ist in `test/reference/lich-spellcaster.json` zu besichtigen:
*Melf's Acid Arrow* und *Evard's Black Tentacles* stehen dort als Grad 1 ohne
Schule, weil der Apostroph den Kompendium-Abgleich scheitern ließ. Richtig
wären Grad 2 und Grad 4.

Stattdessen schreibt der Konverter die Zauberliste als **Kompendium-Verweise**
in die Beschreibung. Ein Klick schlägt den Zauber nach, ein Zug auf das Blatt
übernimmt ihn vollständig.

### Die Kompendium-Adresse

Die Dokument-ID im 2024er Zauberkompendium folgt einer Regel, die gegen alle
21 Kompendium-Zauber des Referenz-Exports geprüft ist:

```
phbspl + Name ohne Sonderzeichen, auf 16 Zeichen aufgefüllt oder gekürzt
```

| Name | ID |
| --- | --- |
| Acid Splash | `phbsplAcidSplash` |
| Mage Hand | `phbsplMageHand00` |
| Web | `phbsplWeb0000000` |
| Poison Spray | `phbsplPoisonSpra` |
| Ray of Sickness | `phbsplRayofSickn` |

Zwei Fallstricke stecken darin. Die IDs sind **groß-/kleinschreibungsabhängig**,
Statblocks schreiben Zaubernamen aber klein – deshalb wird jeder Name erst in
die Schreibweise des Kompendiums gebracht. Und dabei bleiben kleine Wörter
klein: `RayofSickn` beweist, dass „of" nicht groß geschrieben wird.

## Blatt-Optionen unter *Special Traits*

Das NPC-Blatt bietet Schalter, die als `flags.dnd5e.*` gespeichert werden.
Die Namen stammen aus `test/reference/orc-all-options.json` – einem Export,
in dem jede Option von Hand eingeschaltet wurde:

| Blatt | Flag | aus Statblock ableitbar |
|---|---|---|
| Diamond Soul | `diamondSoul` | ja, als Eigenschaft |
| Enhanced Dual Wielding | `enhancedDualWielding` | ja |
| Alert Feat | `initiativeAlert` | ja |
| Jack of All Trades | `jackOfAllTrades` | ja |
| Observant Feat | `observantFeat` | ja |
| Tavern Brawler Feat | `tavernBrawlerFeat` | ja |
| Reliable Talent | `reliableTalent` | ja |
| Remarkable Athlete | `remarkableAthlete` | ja |
| Tool Expertise | `toolExpertise` | ja |
| Elven Accuracy | `elvenAccuracy` | ja |
| Halfling Lucky | `halflingLucky` | ja |
| Halfling Nimbleness | `halflingNimbleness` | ja |
| Powerful Build | `powerfulBuild` | ja |
| Weapon Critical Hit Threshold | `weaponCriticalThreshold` | ja, aus dem Text |
| Spell Critical Hit Threshold | `spellCriticalThreshold` | ja, aus dem Text |
| Melee Critical Damage Dice | `meleeCriticalDamageDice` | nein |

Trägt ein Statblock eine Eigenschaft mit passendem Namen, setzt der
Konverter das Flag **und** legt den Text weiterhin als Item an – damit die
Regel wirkt und trotzdem auf dem Blatt lesbar bleibt.

Nicht gesetzt werden:

- **Global Bonuses** (12 Felder) – alle vorhanden und leer, wie in deinen
  eigenen Actors. Ein Statblock nennt keine pauschalen Zuschläge.
- **Damage Modification** (`traits.dm.amount`) – bleibt leer; selbst im
  Export mit allen Optionen ist der Block leer.
- **Cost** – `attributes.price` bleibt auf dem Standardwert.

`traits.important` wird auf `true` gesetzt, sobald eine Kreatur legendäre
Aktionen oder legendäre Widerstandskraft hat: bei Endgegnern will man
Trefferwürfel und Rettungswürfe gegen den Tod mitgeführt haben.

## Deutsche Statblöcke

Deutsch und Englisch laufen durch denselben Code. Die deutschen Wörter sind
Alternativen neben den englischen, nicht statt ihrer — ein Statblock, der
beide mischt, liest sich trotzdem sauber. Der offizielle deutsche Gnoll tut
genau das und druckt `STR GES KON INT WEI CHA` in einer Zeile.

Alle Begriffe stehen in `src/vocab.js`, nicht in den Mustern. Gebaut wurde
gegen zwei echte Vorlagen, die sich in fast allem widersprechen:

| | Ulisses-Buch | mythical.ink |
|---|---|---|
| Etikett | `Rüstungsklasse 15` | `Rüstungsklasse: 17` |
| Würfel | `5w8` | `18W10` |
| Entfernung | `9 m` | `3` (ohne Einheit) |
| Attribute | `STR GES KON INT WEI CHA` | `ST GE KO IN WE CH` |
| Werte | `14 (+2)` | `+21` |
| Einträge | `Biss. Nahkampf…` | Name auf eigener Zeile |
| Erfahrung | `100 EP` | `XP: 5900` |

### Meter

Deutsche Statblöcke rechnen in Metern, Foundry speichert Fuß. Umgerechnet
wird mit der Zahl aus den Regeln, nicht der physikalischen: 5 ft sind 1,5 m.
Damit geht jede gedruckte Entfernung glatt auf — 9 m werden 30 ft, 45/180 m
werden 150/600 ft. Mit dem physikalischen Wert käme aus 9 m krummes 29,5 ft.

Eine Zahl ohne Einheit ist in einem deutschen Statblock ein Meterwert.
mythical.ink schreibt `Geschwindigkeit: 3`, und als Fuß gelesen würde der
Aboleth mit einem Drittel seines Tempos kriechen. Ob ein Text deutsch ist,
wird am ganzen Statblock entschieden, bevor das Lesen beginnt — die
Geschwindigkeitszeile kann vor jedem anderen deutschen Wort stehen.

### Was beim Bauen auffiel

Drei Fehler, die beide Sprachen betrafen und erst durch die deutschen
Vorlagen sichtbar wurden:

**Rettungswürfe wurden zu Attributswerten.** `Rettungswürfe: KO: 6, IN: 8,
WE: 6` sieht aus wie ein Attributsblock mit einem Wert je Zeile und wurde
als solcher gelesen. Der Aboleth kam mit Konstitution 6 statt 15 an. Jetzt
werden Zeilen mit Etikett zuerst geprüft; kein Etikett beginnt mit einem
Attributsnamen, also ist die Reihenfolge sicher.

**Vielseitige Waffen schlugen doppelt zu.** Der zweihändige Schaden ersetzt
den Grundwurf, er kommt nicht obendrauf. Als zweiter Schadensteil gelesen
trug jeder Speer, jedes Langschwert und jeder Kriegshammer beides zugleich.
Keiner unserer englischen Statblöcke hatte eine vielseitige Waffe — deshalb
fiel es erst beim Gnoll auf.

**Fernkampfwaffen bekamen einen Punkt zu viel.** Der Konverter zog bei
Fernkampf den Geschicklichkeitsbonus ab, Foundry rechnete aber den besseren
von Stärke und Geschicklichkeit drauf — jede Waffe wird als Naturwaffe
gespeichert, und dort gilt diese Regel immer. Die erste Sonde konnte das
nicht sehen: Sie hatte Stärke +0 und Geschicklichkeit +5, da sind „der
bessere von beiden" und „Geschicklichkeit" dieselbe Zahl. Der Gnoll mit
Stärke +2 und Geschicklichkeit +1 hat es entschieden — sein Langbogen kam
mit `1d8 + 2` an, wo das Buch `1d8 + 1` druckt.

## Zauber

Derselbe Konverter liest auch einzelne Zauber und baut daraus ein
dnd5e-Zauber-Item — für Homebrew, das in keinem Kompendium steht.

```
node bin/convert.js moorlicht.txt
node bin/convert.js zauberliste.txt -o out/grad3
```

Ob ein Text Kreaturen oder Zauber enthält, wird einmal für den ganzen Text
entschieden, nicht Block für Block. Ein Textblock ist eine Buchseite oder
eine Homebrew-Datei, und die mischt beides nicht. Pro Block entschieden
käme ein Statblock, dessen Eigenschaft einen Zauber zitiert, als Zauber
heraus.

Getrennt werden mehrere Zauber an der Zeile mit Grad und Schule — dieselbe
Idee wie die Typzeile beim Statblock: eine Zeile, die genau einmal je Block
vorkommt. Die Überschrift steht darüber.

### Was gelesen wird

| | |
|---|---|
| Kopfzeile | Grad und Schule, auch `Zaubertrick`, `(ritual)` |
| Zeitaufwand | Aktion, Bonusaktion, Reaktion, Minuten, Stunden |
| Reichweite | Fuß, Meter, `Selbst`, `Berührung`, `Selbst (6 m Radius)` |
| Komponenten | V, S/G, M mit dem Material in Klammern |
| Wirkungsdauer | Konzentration, `bis zu 1 Minute`, `Augenblicklich` |
| Aus der Prosa | Angriffswurf, Rettungswurf, Schaden, Heilung, Fläche |

Die Mechanik steht bei einem Zauber im Fließtext, nicht in beschrifteten
Zeilen. Dafür braucht es eigene Leser: die des Statblocks verlangen ein
`Treffer:` vor dem Schaden und einen gedruckten SG beim Rettungswurf.
Ein Zauber druckt keinen SG — er ist der des Zaubernden, weshalb dnd5e
`calculation: "spellcasting"` speichert und das Feld leer lässt. Eine Zahl
dort würde den SG dessen festschreiben, der den Statblock gesetzt hat.

Der Absatz `Auf höheren Graden` wird abgetrennt und landet in einem eigenen
Block der Beschreibung. Er zählt ausdrücklich **nicht** als Schaden des
Zaubers — sonst würde aus dem `1W6 pro Grad` ein zweiter Schadenswurf.

### Gegengeprüft am Kompendium

Der aus dem **deutschen** Feuerball-Text gebaute Zauber wurde in eine echte
Welt importiert und Feld für Feld gegen den offiziellen englischen Feuerball
aus `dnd5e.spells` gehalten: Grad, Schule, Eigenschaften, Zeitaufwand,
Wirkungsdauer, Reichweite, Fläche, Aktivitätstyp, Rettungswurf,
SG-Berechnung, Schadensteile. **Keine Abweichung.**

## Das Foundry-Modul

Statt JSON-Dateien hin und her zu schieben: Text in Foundry einfügen, lesen
lassen, anlegen. Derselbe Parser, dieselben Prüfungen.

```
node tools/build-module.js
```

Danach liegt alles in `module/`. Diesen Ordner nach
`Data/modules/mob-konverter/` auf den Foundry-Server kopieren, Foundry neu
starten und das Modul in der Welt aktivieren. Über die Foundry-Oberfläche
geht das **nicht**: Uploads nach `modules/` sperrt Foundry, weil das
Paketsystem diesen Ordner verwaltet.

Der Knopf **Statblock einfügen** sitzt dann unten im Actors- und im
Items-Reiter — dort, wo die anderen Importer ihre Knöpfe auch hinhängen.

### Was der Dialog kann

- Kreaturen **und** Zauber, selbst erkannt
- Mehrere auf einmal, jede einzeln an- und abwählbar
- Ampel je Zeile: grün, gelb mit Anzahl, rot mit Anzahl
- Die Befunde der Prüfung und nicht zugeordnete Zeilen im Klartext
- Zielordner wählbar — Actor-Ordner bei Kreaturen, Item-Ordner bei Zaubern
- Einen NPC würfeln, wenn gerade keiner zur Hand ist

Die erzeugten IDs werden vor dem Anlegen verworfen. Sie sind für eine Datei
auf der Platte gedacht; in einer laufenden Welt vergibt Foundry eigene, und
eine mitgebrachte ID würde mit dem kollidieren, was sie dort schon trägt.

Nach dem Anlegen werden die Haken der angelegten Einträge entfernt. Sonst
macht ein zweiter Druck auf denselben Knopf eine zweite Kopie, und das
fällt erst im Actors-Reiter auf.

### Zufalls-NPC

Oben im Dialog sitzt ein Kasten mit drei Auswahlfeldern und dem Knopf
**Würfeln**. Was auf *Zufall* steht, wird ausgewürfelt:

| Feld | Auswahl |
|---|---|
| Art | Monster, Händler, Stadtvolk, Wache |
| Volk | 16 Völker, nach *Völker* und *Monster* gruppiert |
| HG | 0 bis 5 |

Heraus kommt kein fertiger Actor, sondern **Statblock-Text** im Eingabefeld
— schon gelesen, mit Ampel und Prüfung darunter. Das ist Absicht: Der
gewürfelte NPC läuft durch denselben Parser, dieselbe Prüfung und denselben
Anlegen-Knopf wie ein eingefügter. Es gibt keinen zweiten Weg in die Welt,
der eigene Fehler haben könnte, und vor dem Anlegen lässt sich der Text noch
von Hand ändern.

Der Generator rechnet alles aus, was zusammenpassen muss: Trefferpunkte aus
Trefferwürfeln und Konstitution, passive Wahrnehmung aus der Fertigkeit oder
dem Weisheitsmodifikator, Angriffsbonus aus Attribut und Übungsbonus für den
Herausforderungsgrad. Dass das stimmt, prüft nicht der Generator selbst,
sondern `checks.js` — der Test fährt jede Kombination aus Art und Volk durch
die Prüfung und verlangt, dass sie schweigt. Ein Rechenfehler im Generator
fällt damit beim Testlauf auf und nicht am Spieltisch.

Dazu kommt das, was auf dem Blatt eigentlich zählt: Auftreten, Eigenart,
Antrieb und ein Geheimnis, bei Händlern zusätzlich der Laden mit Ware und
Feilsch-Eigenart, bei Monstern statt der Biografie ein Grund, warum sie hier
sind. Alles als Eigenschaften, also als Items auf dem Blatt.

`window.MobKonverter.generateNpc({ role, race, cr, seed })` gibt dasselbe auf
der Konsole. Mit `seed` kommt zweimal derselbe NPC heraus — dafür ist er da:
Ohne ihn würde ein Test mal bestehen und mal nicht, und ein Durchlauf, der
fehlschlägt, ließe sich nicht noch einmal ansehen.

Die Webseite hat den Generator **nicht**. Sie bekommt denselben Code über das
Bündel mitgeliefert, nur keine Oberfläche dafür.

### Ein Bündel, drei Oberflächen

`tools/bundle.js` packt `src/` zu einem Stück Code zusammen. Die Webseite
und das Modul werden beide daraus gebaut, die Kommandozeile und die Tests
lesen dieselben Dateien direkt. Es gibt den Parser also genau einmal.

Vier Tests sichern das Bündel ab: Es muss gültiges JavaScript sein, jede
Datei aus `src/` muss in der Liste stehen, die Reihenfolge muss stimmen
(kein Modul darf ein späteres verlangen), und das Ganze muss laufen. Ohne
die beiden mittleren baut ein vergessenes Modul eine Datei, die klaglos
lädt und erst beim ersten Klick auseinanderfällt — genau so ist es beim
Bauen der Zauber-Unterstützung passiert.

## Zustände als ActiveEffects

Legt ein Angriff oder Zauber einen Zustand auf — vergiftet, liegend,
gelähmt —, bekommt das Item einen ActiveEffect, und die Aktivität einen
Verweis darauf. Im Spiel reicht dann ein Klick.

Die Form stammt von dnd5e selbst, abgelesen an *Hold Person* und
*Invisibility*: Der Effekt sitzt am Item, **ausgeschaltet** und **ohne
Übertragung**. Beides muss so sein — sonst wäre die Kreatur mit dem
Giftbiss selbst vergiftet. Beim Anwenden kopiert Foundry ihn auf das Ziel,
wo er anspringt.

Bei einem Rettungswurf trägt der Verweis `onSave: false`: Wer den Wurf
schafft, bekommt den Zustand nicht. Ohne Rettungswurf fehlt das Feld ganz,
genau wie dnd5e es bei *Invisibility* weglässt.

Zustände, die andere mitbringen, kommen mit: gelähmt, betäubt und
versteinert bringen kampfunfähig, bewusstlos zusätzlich liegend.

### Nicht Wolf rufen

Das ist die eigentliche Arbeit. Ein Statblock nennt einen Zustand viel
öfter, als er ihn auferlegt — er ist immun dagegen, der Zustand endet, oder
er gibt einen Vorteil beim Rettungswurf dagegen. Ein Wort allein genügt also
nie: Es muss hinter einem Wort stehen, das den Zustand jemandem gibt, und
der Satz darf ihn nicht gerade wegnehmen.

Ein schlichtes `nicht` steht ausdrücklich **nicht** auf der Verneinungsliste.
Deutsch setzt es in den gewöhnlichsten dieser Sätze — „wer den Rettungswurf
**nicht** besteht, ist vergiftet" — wo es den Wurf verneint, nicht den
Zustand. Es zählt nur, wenn es direkt vor dem Zustand selbst steht.

Ein Test lässt alle vorhandenen Statblöcke durchlaufen und verlangt, dass
genau die Zustände herauskommen, die wirklich auferlegt werden — bei den
sieben Buch-Vorlagen keiner, beim Aboleth `charmed`. Zwei Sätze, die einen
Zustand nennen, bleiben dabei richtig stumm: *Fey Ancestry* gibt nur einen
Vorteil **gegen** bezaubert, und die *Psychische Auszehrung* des Aboleth
beschreibt ein Ziel, das bereits bezaubert **ist**.

### Ein Altfehler, dabei gefunden

Beim Bauen der Testkreatur bekam sie eine Waffe namens **„Ziel"**. Ein
umbrochener Eintrag hatte `Ziel.` an den Anfang einer Zeile gesetzt, und das
sieht aus wie eine Eintragsüberschrift. Ein neuer Eintrag darf jetzt nur
dort beginnen, wo die Zeile davor einen Satz beendet hat.

Die Regel gilt aber nur, solange ein Eintrag offen ist. Ohne diese
Einschränkung verschluckte eine einzelne unlesbare Zeile den Eintrag
dahinter — ein vorhandener Test hat das sofort gemeldet.

Deutsch trifft es härter als Englisch, weil es seine Hauptwörter groß
schreibt. Ein `Target.` am Zeilenanfang täte dasselbe.

## Gegenprobe am Kompendium

Viele Statblöcke sind ein offizielles Monster mit ein paar geänderten
Zahlen. Steht eine Kreatur gleichen Namens in einem Kompendium, hält der
Dialog beide gegeneinander und zeigt, was abweicht: Rüstungsklasse,
Trefferpunkte, Herausforderungsgrad, die sechs Attribute, Bewegungsrate,
und für jede gleichnamige Waffe Angriffsbonus, Schadensformel und
Reichweite.

Abweichungen sind dabei kein Fehler — der Text kann den Wert wirklich
geändert haben. Es ist eine Einladung zum Nachsehen, mehr nicht. Kennt kein
Kompendium den Namen, bleibt der Abschnitt weg; bei Homebrew ist das die
Regel.

Das gibt es nur im Foundry-Modul. Kommandozeile und Weboberfläche haben
kein Kompendium, das sie fragen könnten.

### Was die Gegenprobe gefunden hat

Acht Vorlagen gegen `dnd5e.monsters` und `dnd5e.actors24`, Feld für Feld.
Zwei echte Fehler kamen heraus, beide am Mage der 2024er Fassung:

**Eine Waffe, die beides kann, verlor ihre Fernkampf-Reichweite.** Die
2024er Bücher schreiben „reach 5 ft. or range 120 ft." in eine Zeile.
Gelesen wurde nur die erste Entfernung, die 120 Fuß fielen weg. Jetzt zählt
jede Entfernungsangabe, nicht nur die erste.

**Der Schaden stand als `3d10 + -2` da.** Das war das Ende einer langen
Geschichte. Jede Waffe wird als `natural` gespeichert, und auf solche legt
Foundry von sich aus den besseren Wert aus Stärke und Geschicklichkeit —
auch bei Fernkampf. Der gedruckte Bonus musste deshalb als Differenz
geschrieben werden. Eine erste Sonde konnte die Regeln nicht unterscheiden
(Stärke +0, Geschicklichkeit +5 ergibt beidesmal 5), und der Langbogen des
Gnolls war eine Zeitlang einen Punkt zu hoch.

Die Lösung stand die ganze Zeit im Schema: `attack.ability: "none"`. An
einem Probe-Item gemessen — `""` ergibt +2, `"int"` ergibt +3, `"none"`
ergibt gar nichts. Damit kann der gedruckte Schaden einfach so
dastehen, wie er gedruckt ist. Die Funktion, die den Zuschlag mühsam
gegenrechnete, ist ersatzlos entfallen.

Nach beiden Korrekturen: **acht Kreaturen, 37 Felder, keine Abweichung.**
Eine dritte vermeintliche Abweichung war mein eigener Testtext — ich hatte
`3d10` statt `3d8 + 3` abgeschrieben, beides Durchschnitt 16,5.

### Was keine Abweichung war

Drei Unterschiede sahen erst nach Fehlern aus und waren keine:

| Sah aus wie | War in Wahrheit |
| --- | --- |
| Rüstungsklasse flach statt berechnet | Die Bücher rechnen aus Rüstungs-Items, hier steht der gedruckte Wert. Beide zeigen 15 — und ohne Rüstungsteile zeigte die Rechnung 11. |
| `"fly": "0"` statt leer | Die 2014er SRD-Daten machen es wörtlich genauso. Nur die 2024er lassen es weg. |
| Goblin Boss mit Geschicklichkeit 14 | Der Testtext ist die 2014er Fassung, das Kompendium kennt nur die 2024er mit 15. |

### Einbauen ohne Manifest-URL

Der übliche Weg steht oben. Wer das Modul selbst gebaut hat und es nicht über
GitHub beziehen will, hat zwei Möglichkeiten — denn von innen heraus lässt
Foundry niemanden in den Ordner `modules/` schreiben: das verwaltet das
Paketsystem, und der Upload wird abgewiesen.

**Von Hand.** Den Inhalt von `module/` nach
`Data/modules/mob-konverter/` auf den Server legen (FTP, SFTP, Dateimanager
des Hosters), danach Foundry neu starten und das Modul in der Welt
aktivieren. Es muss so aussehen:

```
Data/modules/mob-konverter/
  module.json
  scripts/mob-konverter.js
  styles/mob-konverter.css
```

Dann hängt der Knopf *Statblock einfügen* dauerhaft in der Fußzeile der
Actors- und Items-Leiste.

**Als Makro, ohne Serverzugriff.** Die beiden Dateien aus `module/` als
`.txt` in einen Weltordner hochladen (`.js` lehnt Foundry ab, `.txt` nicht)
und ein Makro anlegen, das sie beim ersten Klick nachlädt. Das Makro hängt
den Knopf genauso an, nur eben erst nach dem ersten Klick — nach jedem
Neuladen der Seite einmal. Der Aufbau:

```
worlds/<welt>/mob-konverter/
  mob-konverter-skript.txt   (= scripts/mob-konverter.js)
  mob-konverter-stil.txt     (= styles/mob-konverter.css)
```

## Was hier nicht liegt

`test/fixtures/` und `test/reference/` sind nicht Teil dieses Repos. Dort
liegen abgetippte Statblöcke und aus einer laufenden Welt exportierte Actors
— SRD-Material, fremde Übersetzungen, Homebrew ungeklärter Herkunft und
Kompendiumsinhalte des dnd5e-Systems. Nichts davon ist unseres, also wird
nichts davon weitergegeben.

Die Tests lesen daraus und laufen deshalb nur dort, wo diese Dateien liegen.
Der Code, den sie prüfen, ist vollständig hier.

## Die Prüfung

Der Parser lehnt nie eine Zeile ab. Was er nicht lesen kann, lässt er leer —
und ein leeres Feld sieht genauso aus wie eine Kreatur, die diesen Wert
wirklich nicht hat. Jeder ernste Fehler dieses Werkzeugs hatte diese Form:
eine Sense ohne Schaden, eine Resistenz, die still zur Immunität wurde.
Gefunden hat sie jedes Mal ein Mensch, der hinterher das Blatt las.

Deshalb stellt `src/checks.js` zwei Fragen, die der Parser sich selbst nicht
stellen kann:

1. **Fehlt etwas, das ein Eintrag dieser Art haben muss?** Ein Angriff ohne
   Schadenswurf, ein angekündigtes Zauberwirken ohne Zauberliste, ein halb
   gelesener Attributsblock.
2. **Stimmen die gedruckten Zahlen untereinander?** Trefferpunkte gegen
   Trefferwürfel, Übungsbonus gegen Herausforderungsgrad, passive Wahrnehmung
   gegen Attribut und Fertigkeit. Diese Proben finden Abtipp- und Lesefehler
   in der Vorlage, an denen kein Parser etwas ändern kann.

Befunde haben zwei Stufen. **Schwerwiegend** heißt: So sollte das nicht nach
Foundry. **Zum Nachsehen** heißt: Kann Absicht sein, schau es dir an. Nichts
davon hält die Umwandlung auf — der Sinn ist allein, dass niemand eine
kaputte Kreatur importiert, ohne es gesagt bekommen zu haben.

Die Befunde hängen an `convert()`, nicht an einer Oberfläche. Kommandozeile
und Browser zeigen dieselbe Liste, und jede weitere Oberfläche bekommt sie
von selbst.

### Kein Fehlalarm

Ein Prüfer, der bei sauberen Vorlagen anschlägt, wird nach dem dritten Mal
überlesen. Deshalb hält ein Test alle sieben Statblöcke aus Büchern gegen die
Prüfung: Meldet sie dort auch nur einen Befund, schlägt der Test fehl. In der
Entwicklung hat das zwei Prüfungen gekippt, die zu laut waren — die Kontrolle,
ob ein Mehrfachangriff die Aktionen namentlich nennt (»makes three attacks«
ist völlig normal), und die Warnung über Würfel in Eigenschaftstexten, die
längst in der Waffe stecken.

## Gemessenes Verhalten

Foundry addiert zum Grundschaden einer Waffe von sich aus einen
Attributsmodifikator. Welchen, klärt `tools/probe.js`: es baut einen NPC mit
Stärke +0 und Geschicklichkeit +5, dessen Waffen als blankes `1d4` ohne
jeden Bonus gespeichert sind. Was das Blatt dahinter anzeigt, ist damit genau
Foundrys eigener Beitrag.

Ergebnis des Imports (Foundry v14.363, dnd5e 5.3.3):

| Waffe | gespeichert | angezeigt | Folgerung |
|---|---|---|---|
| Nahkampf | `1d4` | `1d4 + 5` | nimmt den **besseren** von STR und DEX |
| Fernkampf | `1d4` | `1d4 + 5` | nimmt DEX |

Naturwaffen werden also wie Finesse-Waffen behandelt. Gegenprobe an echten
Monstern: Goblin Boss (STR +0, DEX +2) zeigt `1d6 + 2`, Junger roter Drache
(STR +6, DEX +0) zeigt `2d10 + 6`.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `bin/convert.js` | Kommandozeile |
| `src/convert.js` | Einstieg: Text rein, Actor raus |
| `src/parser.js` | Abschnittserkennung, Normalisierung |
| `src/header.js` | Alles oberhalb der ersten Aktion |
| `src/actions.js` | Einträge, Angriffe, Schaden, Aufladungen |
| `src/area.js` | Flächen und Rettungswurf-Ausgang |
| `src/actor.js` | Statblock → Foundry-Actor |
| `src/items.js` | Statblock-Einträge → Items und Activities |
| `src/spells.js` | Zauberwirken: Kopfsatz und Zaubergruppen |
| `src/compendium.js` | Kompendium-Adressen aus Zaubernamen |
| `src/flags.js` | Blatt-Schalter unter `flags.dnd5e` |
| `src/foundry.js` | Schema-Konstanten, IDs, Umrechnungen |
| `tools/probe.js` | Sonden-NPC zum Nachmessen von Foundry-Verhalten |
| `tools/build-web.js` | Packt `src/` in `web/index.html` |
| `tools/template.html` | Vorlage der Oberfläche |
| `src/checks.js` | Plausibilitätsprüfung vor dem Import |
| `src/split.js` | Trennt mehrere Statblöcke in einem Text |
| `src/vocab.js` | Deutsche und englische Begriffe |
| `src/units.js` | Meter, Fuß und deutsche Kommazahlen |
| `src/spelltext.js` | Liest einen Zauber als Text |
| `src/spellitem.js` | Baut daraus das Foundry-Item |
| `src/spellsplit.js` | Erkennt und trennt Zauber |
| `src/effects.js` | Zustände als ActiveEffects |
| `tools/bundle.js` | Packt `src/` für Browser und Foundry |
| `tools/module/` | Der Foundry-Dialog und sein Manifest |
| `src/constants.js` | Foundry-Schlüssel, CR-Tabelle |
| `src/npcgen.js` | Zufalls-NPC: Völker, Rollen, Beiwerk, Statblock-Text |

## Tests

`npm test` prüft Parser und Mapping, unter anderem durch einen
Strukturvergleich: jedes Feld, das echte Foundry-Exporte in `system` und in
den Items führen, muss auch im erzeugten Actor vorkommen.
