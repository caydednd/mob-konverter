# Zauberwirker testen

Vier Testfälle, vom einfachen zum unangenehmen. Nach jedem Schritt steht,
was stimmen muss – so siehst du sofort, an welcher Stelle es klemmt.

## Vorbereitung: das Makro anlegen

Einmalig, gilt für alle Testfälle.

1. In Foundry unten auf einen **leeren Platz der Makroleiste** klicken.
2. Im Dialog **Typ: Skript** wählen (nicht „Chat").
3. Name: `Zauber nachladen`
4. Den gesamten Inhalt von `foundry/zauber-nachladen.js` in das Feld einfügen.
5. **Makro speichern.**

*Stimmt, wenn:* das Makro als Symbol in der Leiste liegt.

---

## Testfall 1: Mage – der Normalfall

`out/Mage.json` – 16 Zauber über sechs Grade, alle aus dem Grundregelwerk.

1. Datei importieren (Actors-Reiter, Rechtsklick, *Import Data*).
2. Blatt öffnen, Reiter **Zauber**.

*Stimmt, wenn:* oben `Intelligence`, Angriff `+6`, SG `14`, und – anders als
bisher – **Grad 9** statt 0. Rechts an den Gradzeilen die Platz-Punkte
4 / 3 / 3 / 3 / 1. Die Zeilen selbst sind noch leer.

3. Token auf die Karte ziehen, **Token anklicken**, Makro ausführen.

Das Makro schreibt dabei immer in den Actor in der **Seitenleiste**, nicht
in den Token. NPC-Token sind unverknüpft und tragen eine eigene Kopie –
wer dort hineinschreibt, ändert das Blatt aus der Seitenleiste nicht. Ein
Token, der vor dem Makro auf der Karte lag, bekommt die Zauber daher nicht
nachträglich: einmal löschen und neu herausziehen.

*Stimmt, wenn:* die Chat-Meldung `16 Zauber eingetragen` sagt und nichts
vermisst. Im Blatt stehen jetzt alle Zauber unter ihrem Grad.

4. Einen Zaubertrick anklicken, z. B. **Fire Bolt**.

*Stimmt, wenn:* er `2d10` würfelt, nicht `1d10`. Daran hängt der
Zauberwirkergrad aus Schritt 2 – bei Grad 0 wäre es nur 1d10.

Geprüft: Im Kompendium liegt der Zauber als `1d10`, das Blatt würfelt
`2d10 Fire` mit `+6` zum Treffen.

5. **Fireball** anklicken.

*Stimmt, wenn:* Foundry einen 20-Fuß-Radius zum Platzieren anbietet und der
Rettungswurf gegen **SG 14** geht.

---

## Testfall 2: Drow – angeborenes Zaubern

`out/Drow.json` – kein Vorbereiten, keine Plätze, dafür „Nach Belieben"
und „1/Tag je".

Wie oben importieren und das Makro ausführen.

*Stimmt, wenn:* das Blatt **zwei getrennte Abschnitte** zeigt – „At-Will"
mit *Dancing Lights* ohne Begrenzung, „Innate Spellcasting" mit *Darkness*
und *Faerie Fire* zu je einer Verwendung, die sich bei langer Rast erholt.
Die Zauberplätze bleiben leer; ein angeborener Wirker hat keine.

Geprüft am 21.12.2026 in einer echten Welt (Foundry 14.363, dnd5e 5.3.3).

---

## Testfall 3: Hexe vom Moor – Homebrew mit Lücken

`out/Hexe vom Moor.json` – enthält absichtlich zwei erfundene Zauber,
`moorlicht` und `hexenkessel`.

*Stimmt, wenn:* die Chat-Meldung `8 Zauber eingetragen` sagt **und beide
Namen ausdrücklich als nicht gefunden nennt**. Genau darum geht es: Was
nicht geht, muss sichtbar sein, nicht stillschweigend fehlen.

Außerdem im Blatt: Der Statblock nennt **SG 15**, rechnerisch wären es 14
(8 + 3 Weisheit + 3 Übung). Der Konverter trägt die Differenz als Bonus
ein.

*Stimmt, wenn:* das Blatt SG **15** zeigt, nicht 14.

---

## Testfall 4: Zweimal ausführen

Das Makro am Mage **ein zweites Mal** ausführen.

*Stimmt, wenn:* `0 Zauber eingetragen` gemeldet wird und **keine
Dubletten** entstehen. Das Makro überspringt, was schon auf dem Blatt liegt.

---

## Testfall 5: Ein NPC ohne Zauberliste

Einen Mage nehmen, der vor dieser Fassung umgewandelt wurde.

*Stimmt, wenn:* das Makro „Zauberliste aus der Beschreibung gelesen"
meldet und trotzdem alle Zauber einträgt. Es liest die Verweise dann aus
dem Spellcasting-Eintrag statt aus den Flags.

---

## Testfall 6: Zauber, die es in der Welt nicht gibt

`test/fixtures/homebrew/death.txt` umwandeln und importieren. Death führt
21 Zauber, sechs davon aus Xanathar's und Tasha's.

*Stimmt, wenn:* der Chat `21 Zauber eingetragen, davon 6 neu angelegt`
meldet, ein Kompendium **Eigene Zauber** entstanden ist und die sechs darin
mit richtigem Grad stehen – *Toll the Dead* als Zaubertrick, *Time Ravage*
als 9. Grad. Auf dem Blatt stehen sie im passenden Abschnitt; die Infokarte
sagt offen, dass die Wirkung fehlt.

*Geprüft am 21.12.2026* in einer echten Welt (Foundry 14.363, dnd5e 5.3.3).

### Und gleich danach: derselbe Zauber ein zweites Mal

Denselben NPC nochmal importieren und das Makro erneut laufen lassen.

*Stimmt, wenn:* `21 Zauber eingetragen` gemeldet wird – **ohne** „davon
neu angelegt" – und das Kompendium bei sechs Einträgen bleibt. Das ist der
eigentliche Zweck: einmal angelegt, ab dann ganz normal gefunden.

*Geprüft am 21.12.2026,* beide Läufe.

---

## Testfall 7: Aufladung und Bewegung

`test/fixtures/young-dragon.txt` und `test/fixtures/homebrew/simikiel.txt`
umwandeln und importieren.

*Stimmt, wenn:* beim Drachen in der Spalte USES das Blitzsymbol steht und der
Mauszeiger darauf **Recharge [5+]** zeigt — auf einem W6 also 5 oder 6.
Bei Simikiel stehen oben links **SPEED | 150** und **FLY | 300**, und das
Sonderfeld ist leer.

*Geprüft am 21.12.2026* in einer echten Welt (Foundry 14.363, dnd5e 5.3.3).
Gegengeprüft am Adult Red Dragon aus `dnd5e.monsters`: dort steht dieselbe
`formula: "5"`, aus der das System `Recharge 5–6` macht.

---

## Testfall 8: Einen NPC würfeln

Im Actors-Reiter unten **Statblock einfügen** drücken. Oben im Dialog sitzt
der Kasten **Zufalls-NPC**.

1. Alles auf *Zufall* lassen und **Würfeln** drücken.

*Stimmt, wenn:* im Textfeld ein vollständiger deutscher Statblock steht, die
Zeile darunter *Gewürfelt: Name – Art, Volk, HG x* meldet, und in der Liste
**eine Kreatur mit grünem Punkt** erscheint. Gelb oder rot heißt: Der
Generator rechnet irgendwo falsch — dann bitte den Text schicken, die Befunde
stehen gleich darunter im Klartext.

2. **Art: Händler**, **Volk: Zwerg**, HG auf *Zufall*, würfeln.

*Stimmt, wenn:* der Statblock `Mittelgroßer Humanoid (Zwerg)` nennt und unter
den Eigenschaften **Laden** und **Feilschen** stehen, mit einem Ladennamen und
einer Ware.

3. Zehnmal hintereinander auf **Würfeln** drücken.

*Stimmt, wenn:* die Auswahlfelder ihre Einstellung behalten und jedes Mal ein
anderer NPC herauskommt — nicht zehnmal derselbe Zwerg.

4. Einen gewürfelten NPC anhaken und **Angehakte anlegen**.

*Stimmt, wenn:* er im Actors-Reiter liegt, auf dem Blatt die Werte aus dem
Text stehen und Auftreten, Antrieb und Geheimnis als Eigenschaften unter den
Features zu finden sind.

5. **Art: Monster**, **Volk: Oger**, **HG: 2**, würfeln und anlegen.

*Stimmt, wenn:* oben `Großer Riese (Oger)` steht, die Aktionen einen
**Mehrfachangriff** nennen und der Angriff auf dem Blatt wirklich würfelt.

Die Gegenprobe am Kompendium meldet bei gewürfelten NPCs nichts: Deren Namen
stehen in keinem Kompendium. Das ist richtig so und kein Fehler.

---

## Wenn etwas nicht klappt

Mit **F12** die Konsole öffnen und das Makro erneut ausführen. Fehler
stehen dort im Klartext. Schick mir die Meldung und, wenn möglich, den
Export des betroffenen NPCs – aus deinen Exporten kamen bisher alle
echten Erkenntnisse.

Das Makro läuft im Projekt gegen nachgebaute Foundry-Objekte
(`test/foundry/stub.js`, `test/macro.test.js`).
Das prüft seine Logik, **nicht** ob Foundry das Ergebnis akzeptiert –
dafür braucht es dich.

## Die Vorlagen fehlen im Repo

Die Tests lesen aus `test/fixtures/` und `test/reference/`. Beides ist
nicht Teil des Repos: abgetippte Statblöcke und exportierte Actors, die
uns nicht gehören. Ohne sie schlagen die Tests fehl, die daraus lesen —
das ist so gewollt und kein Fehler im Code.
