# Formeln des Spiels

Stand: 15. 11. 2026 (Version 1.3, umgesetzt im 58. Playtest: Wiederbelebung im Tempel nach Heldenlevel, 5.3; Nachträge in `bug_fix_59`: Ring-Schadenszuwachs 2.2/2.3/2.4, Training 5.5, Belohnungsfaktoren 7.6). Diese Datei sammelt **alle Rechenregeln** des Spiels an einer Stelle: wie Werte entstehen, wie Schaden, Preise, Zeiten und Chancen berechnet werden. Sie beschreibt den Code, sie ersetzt ihn nicht: Bei jeder Änderung an einer Formel gehört die Zeile hier mit hinein (Quelle jeweils in Klammern).

**Schreibweise:** `⌈x⌉` aufrunden, `⌊x⌋` abrunden, `trunc` Nachkommastellen abschneiden, `round` Rundung auf die nächste ganze Zahl (Pythons `round`: .5 geht zur geraden Nachbarzahl, `pyRound` in `sim/character.ts`), `Stufe` die Stufe des Helden, `Tier` die Stufe (1 bis 5) des Ortes. Alle Kampfzahlen stehen in `RULES.v4` (`sim/balance.ts`); der Zweig `legacy` ist die alte Rechnung und nur noch Rückweg (Abschnitt „Alte Formeln“ am Ende). Zufall kommt immer aus `core/rng.ts`, nie aus `Math.random`.

---

## 1\. Helden

### 1.1 Attribute

Es gibt sieben Attribute: Stärke (STÄ), Intelligenz (INT), Persönlichkeit (PER), Ausdauer (AUS), Tempo (TEM), Genauigkeit (GEN), Glück (GLÜ) (`ATTRIBUTES`).

- **Wert mit Ausrüstung** `attr(c, a)` = Grundwert (oder durch Zustände veränderter Wert) + Summe der Boni getragener Gegenstände + zeitweiliger Brunnen-/Schrein-Bonus (`mods.boon`).
- **Zustände verändern die Grundwerte** (`conditionAdjusted`, alle Werte mindestens 1):

| Zustand | Wirkung |
| --- | --- |
| Gesegnet (Blessed) | alle Attribute (STÄ, TEM, INT, PER, AUS, GEN, GLÜ) `+ Tier` des Tempels, der gesegnet hat (1 bis 5, `mods.blessing`; ohne Marke, etwa aus dem Debug-Menü, +1); Rüstungsbonus unverändert `max(1, 2 × Stufe)` |
| Wahnsinnig (Crazy) | STÄ +1, TEM +1; INT, PER, AUS, GEN, GLÜ je −3 |
| Verflucht (Cursed) | Glück `⌊GLÜ / 10⌋` |
| Krank (Diseased) | INT, PER, AUS je −5 |
| Betrunken (Drunk) | PER +3, GLÜ +3; STÄ, INT, AUS, TEM, GEN je −3 |
| Verliebt (Lovestruck) | alle Attribute +1 |
| Vergiftet (Poisoned) | STÄ, TEM, GEN je −5 |
| Schwach (Weak) | alle Attribute halbiert (`⌊x / 2⌋`) |

- **Steinhaut** halbiert das Tempo (`trunc(TEM / 2)`, mindestens 1) und gibt Rüstung (siehe 1.3).

### 1.2 Lebenspunkte (LP) – neu seit dem 55. Playtest

```
LP = round(Stufe × (AUS / 4 + Klassenwert_LP + Rassenwert_LP)) + 10        (+ Stufe, wenn der Party das Talent Body Builder gehört)
```

- `AUS` zählt mit Ausrüstung und Brunnen-Bonus (`attr(c, "end", true)`, mindestens 1); ist der Klammerwert ≤ 0, wird er 1.
- Der Teiler von AUS stand bis zum 54. Playtest bei **2**, jetzt **4** (`RULES.v4.healthEndDivisor`, `healthEndDivisor()` in `sim/balance.ts`; `legacy`: 2). Das „+ 10“ ist `healthFlat` (v4; legacy 0).
- Quelle: `recalcValues` in `sim/character.ts`. Ein Zuwachs an AUS (Kelch, Schrein, Brunnen) gibt dem Helden die gewonnenen LP sofort als aktuelle LP (`gainAttribute`).

### 1.3 Zauberpunkte (ZP)

Nur die Klassen mit Magie haben welche; `mana` = Klassenwert + Rassenwert, `lvl` = Stufe, Ergebnis `round(...)`, mindestens 0:

| Klasse | Zauberpunkte |
| --- | --- |
| Archer | `lvl × (10 − 90 / INT + mana)` + Prestidigitator |
| Cleric | `lvl × (25 − 250 / PER + mana)` + Prayer Master |
| Druid | `lvl × (25 − 500 / (PER + INT) + mana)` |
| Paladin | `lvl × (10 − 90 / PER + mana)` + Prayer Master |
| Ranger | `lvl × (10 − 180 / (PER + INT) + mana)` |
| Wizard | `lvl × (25 − 250 / INT + mana)` + Prestidigitator |
| alle anderen | 0 |

Prestidigitator und Prayer Master (Talente der Party) geben je `2 × Stufe` dazu. Der Orb gibt seit Balance v4 **keine** ZP mehr (legacy: ×1,2). Quelle: `recalcValues`.

### 1.4 Rüstung, Tempo, Widerstände

- **Rüstung** `armor(c)` = Summe `arm` der getragenen Gegenstände; **Rage** halbiert sie (`trunc(/2)`), **Steinhaut** addiert danach `Stufe des Zaubernden`.
- **Tempo im Kampf** `fightSpeed(c)` = TEM, mit Steinhaut `max(1, trunc(TEM / 2))`.
- **Widerstand** gegen ein Element (Feuer, Eis, Säure, Magie) in Prozent: Grundwert des Helden + Gegenstände + Brunnen-Bonus; wirksam höchstens **80 %** (`RESISTANCE_CAP`, `resistanceShare`).
- **Alter** in Jahren: `⌊(Minute − Geburtsminute) / 144 000⌋` (ein Jahr = 10 Wochen × 10 Tage × 24 h × 60 min) plus magisches Alter (Geister, Zauber, die 5 Jahre von Resurrect und Divine Intervention). **Ab 80 Jahren wirkt das Alter** (`sim/aging.ts`, seit 13. 11. 2026), siehe 1.7.

### 1.5 Erfahrung und Stufen

- **Schritt einer Stufe** (`xpStepV4(base, Stufe)`, `base` je Klasse 1000 bis 2000 aus `CONSTANTS.CHARACTER_XP`):
  - Stufe ≤ 10: `base × 2^(Stufe − 1)`
  - ab Stufe 11: `round(1 024 000 × 1,02^(Stufe − 10))`
- **Fehlende XP bis zur nächsten Stufe** `xpToNextLevel` = (Summe der Schritte 1 … Stufe) − bisherige XP, nie negativ.
- **Erfahrung verteilen** (`addXp`): jeder Held, der handeln kann, bekommt die **volle** Zahl (nicht aufgeteilt); Schlafende, Gelähmte, Versteinerte und Bewusstlose bekommen nichts.
- **Aufstieg** nur im Trainingslager (`train`): kostet Gold (siehe 5.5) und `TRAINING_MINUTES` = 120 Spielminuten je Held; danach volle LP und ZP.
- **Hinweis „kann aufsteigen“** (Toast): einmal je Held und Stufe, wenn die XP erstmals reichen (`Game.announceLevelUps`).

### 1.6 Diebesfertigkeit

```
Skill = max(1, ⌊((GLÜ + GEN) / 2 + Thievery) × Stufe × 0,1⌋)         (GLÜ, GEN mit Ausrüstung; Thievery = Klassen- + Rassenwert)
Wurf  = gleichverteilt zwischen ⌊Skill / 3⌋ und Skill
```

Quelle: `thieverySkill`, `thieveryRoll`. Schlösser: Abschnitt 8.1.

### 1.7 Alterung ab 80 Jahren (neu am 13. 11. 2026, `sim/aging.ts`)

- **Alterskurve** (Gesamtalter A = natürliches + magisches Alter): `p(A) = 0` für A < 80, sonst `p(A) = 1 / (1 + e^(−0,1874 × (A − 104,5)))`. Ergibt p(80) = 1,0 %, p(90) = 6,2 %, p(100) = 30 %, p(104,5) = 50 %, p(120) = 94,8 %. Im Code steht die Kurve als Tabelle in ppm (`TABLE_PPM`, 80 bis 150 Jahre, danach der letzte Wert), weil `Math.exp` in der Sim verboten ist.
- **Todeswurf**: bei jeder Alterserhöhung ab A ≥ 80 ein Wurf mit Wahrscheinlichkeit `p(A)`. **Geburtstag**: ein Wurf je vollendetem Jahr (`birthdays`, in `advanceTime`), jeweils mit dem Alter in diesem Jahr; **magisches Alter** (Geister, Resurrect, Divine Intervention): ein Wurf mit dem neuen Gesamtalter (`addMagicAge`). Es würfeln alle Helden außer „Dead (Age)“: Lebende, Tote, Verrottete, auch die Reserve. Zufall aus `seedFromString("old-age:<Name>:<Geburt>:<Alter>:<Zähler>")`, der Zähler `ageRolls` zählt jeden Wurf: ein Neuladen gibt dasselbe Ergebnis.
- **Verlust** → „Dead (Age)“ (`Character.diedOfAge`, der Zustand bleibt `Dead`): alle anderen Zustände und Zauberwirkungen am Helden fallen weg, kein Tempel (`templeRevive`), kein Raise Dead / Resurrect (Text „<Name> died of old age and can not be resurrected.“) und keine Divine Intervention holen ihn zurück, er altert nicht mehr (auch nicht magisch) und würfelt nicht mehr.
- **Grundwerte**: `ageShare = p(A)`. Angezeigter Grundwert = `round(Rohwert × (1 − p(A)))` (Attribute mindestens 1; Resistenzen in Prozent ohne Untergrenze). Der Rohwert (`c.str`, `c.resFire` …) bleibt unverändert und wächst bei Steigerungen voll; angezeigt wächst er anteilig (bei 100 Jahren sind +10 Punkte nur +7). Alle Formeln lesen den gealterten Wert (`baseValue`, `baseResistance`, `attr`, `resistance`, `fightSpeed`), LP und ZP werden bei jeder Änderung des Alters neu berechnet (`refreshAge`). Wird das magische Alter entfernt, kommen die Werte zurück. Gegenstände, Brunnen-Boni und die Fee werden nicht gemindert. Auf dem Charakterblatt stehen die Grundwerte ab A ≥ 80 in Dunkelgrau (Tooltip: Rohwert und Minderung).
- **Hinweis**: das erste Mal, dass ein Held A ≥ 80 erreicht, zeigt das Spiel einmal pro Spielstand ein Fenster (`Party.oldAgeShown`, `Game.checkOldAge`).
- **Tempel Stufe 5, „Cure Magical Age“** (`templeCureAge`): setzt das magische Alter auf 0, Preis `100 000 × magische Jahre` (`CURE_AGE_GOLD_PER_YEAR`, unabhängig von der Stufe). Der Zustand ändert sich nicht, nur „Dead (Age)“ wird zu „Dead“ (danach normale Wiederbelebung). Ein Held, der nur natürlich über 80 ist (kein magisches Alter), ist nach dem Alterstod endgültig tot.

---

## 2\. Kampf

Alle Zahlen: `RULES.v4` in `sim/balance.ts`.

### 2.1 Reihenfolge und Reichweiten

- **Aktionsradius der Monster** und **Schussreichweite der Gruppe**: 7 Felder (Chebyshev, ein Quadrat), `MONSTER_ACTION_RADIUS = SHOT_RANGE = 7`. Ein Monster, auf das die Gruppe schießen darf, ist wach.
- **Nahkampfmodus** (`battleMode`): ein Monster steht neben der Gruppe. Die Helden handeln dann einer nach dem anderen nach Tempo, danach antworten die Monster; die Gruppe hält ihr Feld.
- **Weg der Monster** `wayToPlayer`: A\* auf dem Gitter, höchstens 30 Knoten (Wecken, Altes) bzw. `MOVE_STEP_LIMIT` = 80 (Bewegung und Scan), nur im Quadrat um die Gruppe; andere Monster sind Hindernisse.
- **Zielwahl der Gruppe** (Optionen → Controls → „Range attack targets“, `Game.focusMonster`):
  - *closest* (seit dem 55. Playtest): unter allen Monstern im 45°-Kegel vor der Gruppe, die sie sieht, das mit den **wenigsten Schritten bis zur Gruppe** (`closestInCone`, `stepsToParty` = Länge von `wayToPlayer`, 9999 ohne Weg); bei Gleichstand das nähere (Luftlinie), dann das mehr vorn liegende.
  - *weakest*: das Monster mit den wenigsten LP im Kegel; ein Monster direkt neben der Gruppe wird immer zuerst bekämpft.

### 2.2 Nahkampfschaden der Helden (`meleeDamage`)

```
Basis   = STÄ / 10 + Klassenwert_Nahkampf + Rassenwert_Nahkampf
Waffe   = gleichverteilt zwischen dam_min und dam_max der getragenen Gegenstände (0 zählt als 1)
Gesamt  = ⌈Waffe + Basis × Stufe / 3⌉ + Rage
         × (1 − Abwehrstellung 0,5), falls die Abwehrstellung an ist (STANCE_MODIFIER)
         − Rüstung des Monsters
         × (1 − res_physical des Monsters)
Ergebnis = max(0, trunc(Gesamt))
         × (1 + Σ dam_pct der getragenen Gegenstände / 100), gerundet     (Schadenszuwachs der Ringe, bug_fix_59)
```

`/ 3` ist `meleeLevelDivisor` (legacy: 1, also `Basis × Stufe + Waffe`). Der Nahkampf trifft immer. **Schadenszuwachs der Ringe** (`dam_pct`, `damageIncreased` in `sim/combat.ts`, bug_fix_59, Punkt 3): erst wird der Schlag wie oben bis zum Ergebnis ermittelt (Rüstung und Widerstand eingerechnet), danach mit `1 + Σ Prozent / 100` multipliziert und auf eine ganze Zahl gerundet (`round`; 2 % bringen einen Punkt ab einem Schlag von 25, −1 % nimmt einen ab 51). Die Prozente aller getragenen Ringe **addieren** sich (2 % + 2 % = 4 %, nicht 4,04 %). Die Ring-Affixe: +2 % (Präfix Stufe 3, Suffix Stufe 2), +5 % mit −10 Rüstung, −1 % mit +10 Rüstung. Ringe tragen **kein** flaches `dam_min/max` mehr; ein alter Ring aus einem Spielstand behält es (er zählt weiter flach).

### 2.3 Fernkampfschaden der Helden (`rangedDamage`)

```
Trefferchance = min(1, max(0, GEN / (Tempo_Monster × Abstand × 1)))        legacy: Faktor 0,5 im Nenner
              × 0,5, wenn der Abstand 1 ist (rangedPointBlank)
Basis   = GEN / 10 + 0,8 × (Klassenwert_Fernkampf + Rassenwert_Fernkampf)  (0,8 = rangedClassShare; legacy 1)
Waffe   = gleichverteilt zwischen ranged_dam_min + Ring-dam_min und ranged_dam_max + Ring-dam_max   (nur alte Ringe)
Gesamt  = ⌈Basis × Stufe / 1,5 + Waffe⌉ + Rage                             (1,5 = rangedLevelDivisor; legacy 1)
         × (1 − Abwehrstellung), − trunc(Rüstung des Monsters × 2/3), × (1 − res_physical)        (2/3 = rangedArmorShare; legacy 1/2)
         × (1 + Σ dam_pct / 100), gerundet                                    (Schadenszuwachs der Ringe, wie beim Nahkampf)
```

Jeder Held mit Fernwaffe schießt in der freien Bewegung; Pfeile je Schütze `shots`.

### 2.4 Durchschnittsschaden im Gegenstands-Tooltip (`averageHit`, `averageDamageLines`)

Dieselbe Formel (auch der Schadenszuwachs der Ringe, ohne die Rundung) mit der **Mitte** der Waffe statt des Wurfs, ohne Monster (keine Rüstung, kein Widerstand) und ohne Trefferchance. Die Zeile „Average … damage per hit“ zeigt den Wert **mit** dem Gegenstand; die farbige Zahl in Klammern ist die Änderung gegenüber dem, was der Held jetzt austeilt (grün besser, rot schlechter; bei einem getragenen Gegenstand keine Klammer). Ein Ring von STÄ/GEN wird über `attrChange` im Stufenanteil mitgerechnet.

### 2.5 Monsterschaden gegen Helden (`monsterDamage`)

```
Wurf = gleichverteilt zwischen damage_min und damage_max
Fernangriff: Trefferchance = min(1, max(0, Tempo_Monster / (fightSpeed(Ziel) × Abstand × 0,5)))     (Ninja: × 0,75 statt 0,5)
Frühe Fehlchance gegen Helden der Stufe 1 / 2 / 3: 50 % / 30 % / 15 % (earlyMiss), die Zahl wird für jeden Angriff gezogen
Physisch:  trunc(Wurf × 30 / (30 + Rüstung))        (monsterArmorK = 30; legacy: Wurf − Rüstung, Schüsse zusätzlich − ⌊Rüstung/2⌋)
Element:   round(Wurf × (1 − Widerstand%/100)) − Schutz (Protection from Elements: Stufe des Zaubernden); nie unter 0
           (Widerstand% = Wert des Helden + Gegenstände + Boon + Fee 15, höchstens 80; legacy: zusätzlich − 20 mit der Fee)
Gift:      wird nicht verringert
Ninja:     weicht einem Nahangriff mit 10 % aus (Schaden 0)
Abwehrstellung: Fernangriffe × 0,5
```

Ein Monster mit Fernangriff schießt aus der Ferne `min(2, ⌈Angriffe / 2⌉)` Schüsse je Zug (`monsterShots`), im Nahkampf macht es alle Angriffe (`no_of_attacks`).

Erzielt ein Monster keinen Schaden, hat es trotzdem eine 10% Chance die Sonderwirkung auszulösen. Diese wird wie in 2.6 beschrieben abgehandelt (`specialWithoutDamage`; ein Wurf je Angriff, nur bei Monstern mit Sonderwirkung; legacy: 0). Die Sonderwirkung gilt auch für Fernangriffe (der Terminator schießt nur).

### 2.6 Treffer auf einen Helden (`applyHit`)

- Power Shield: Schaden × (1 − 0,1). Schlafende erwachen bei Schaden.
- **Sonderwirkung** (Zustand der Monstertabelle) wirkt mit Wahrscheinlichkeit `10 / (GLÜ² × 0,05)`; **Dead** und **Rotten** nur halb so oft (`5 / …`).
- Mana-Raub: `min(ZP, ⌈Mana × steal_mana⌉)`; Altern: `+aging_years` magisches Alter.
- Bei LP ≤ 0: **tot**, wenn der Treffer mehr als `⌊Maximum-LP / 2⌋` war oder LP ≤ −`⌊Maximum-LP / 3⌋`, sonst **bewusstlos**. Das gilt für jedes Monster, auch den Terminator. **Verrottet** (Rotten, Eradication, „causes_status_eradication“ der Monstertabelle) ist ein Held nur, wenn die Sonderwirkung oben gelingt; ein verrotteter Held wird nicht zusätzlich tot.
- Ein Held im Dimensional Rift ist unverwundbar.

### 2.7 Maskottchen

- **Wolf**: tötet jedes Monster unter 10 % LP (`wolfBelow`; legacy 90 %).
- **Fee**: erhöht die Resistenzen (Feuer, Eis, Säure, Magie) **aller** Helden um **+15 %** (`fairyResistance`, wirkt wie ein Gegenstandsbonus; die Obergrenze von 80 % gilt weiter; auf dem Charakterbogen zählt sie zum aktuellen Wert, nicht zum Basiswert). Vorher (bis 11. 11. 2026): −30 Punkte je Elementartreffer. Legacy: −20 Punkte je Treffer.
- **Orb**: Angriffszauber +20 % Schaden (`orbSpellBonus`), keine ZP mehr.

### 2.8 Monster-XP

`XP = ⌊def.xp × xpPercent / 100⌋` (`monsterXp`); `xpPercent` ist 100, bei Hüttenmonstern 150 / 100 / 75 / 60 % für kleine / normale / große / riesige Welten (`hutXpPercent`). Die Werte `def.xp` sind die Spalte „entity 23: XP\_new“ der Monstertabelle.

---

## 3\. Zauber

- **Kosten** (`spellCost`): `mana` des Zaubers; skaliert der Zauber mit der Stufe, `max(1, ⌈mana × Stufe × 0,5⌉)` (`SCALING_COST_SHARE`).
- **Angriffsschaden** (`attackDamage`): gleichverteilt `dam_min … dam_max`, mal Stufe, wenn der Zauber skaliert; Abwehrstellung × 0,5; Orb × 1,2. Dann Widerstand des Monsters: `Schaden − trunc(Schaden × res_<Element>)` (`spellDamageToMonster`).
- **Schadensart**: bei mehreren möglichen Arten wird gezogen; **Dragon Breath** nimmt die vom Spieler gewählte Art (Säure, Feuer, Eis, Magie – nie physisch), ohne Wahl eine gezogene.
- **Zahlen aus `docs/SPELLS.md`** (seit `bug_fix_79`, `npm run data:spells` → `spell-sheet.json`): Mana, Skalierung, Schaden, Schadensarten und „Penetrating“ jedes Zaubers stehen dort und überschreiben `raw/SPELLS.json`; Stufe, Preis, Schulen und Heilung kommen weiter aus `raw/SPELLS.json` (sind dieselben).
- **Flächenzauber** (kein Ziel nötig, `isAreaSpell`, `areaSpell`): Meteor Shower und Elemental Storm treffen jedes Monster, das die Gruppe **in alle vier Richtungen** sehen könnte (`Game.monsterSeen(true)`, innerhalb des Aktionsradius); Prismatic Light, **Acid Spray** und **Dancing Sword** jedes Monster **in der Blickrichtung** (Sichtkegel, keine Wand dazwischen); Dragon Breath jedes im Aktionsradius; Star Burst jedes im Umkreis von 3 Feldern. Je Monster eigene Schadensart bei Storm und Prisma.
- **Acid Spray**: 15 Säureschaden; jeder Treffer nimmt dem Monster **10 % seiner ursprünglichen Rüstung** (`ACID_SPRAY_ARMOR_SHARE`, `MonsterInstance.armorCuts`, `monsterArmor`; nicht unter 0, bis zum Tod des Monsters). Nahkampf und Pfeile der Helden rechnen gegen die verbliebene Rüstung (`armoredDef` in `partyAttack`), Identify Monster zeigt sie.
- **Toxic Cloud**: Gift auf jedes Monster im Umkreis von 5 Feldern (Kreis, auch ohne Sicht und durch Wände). Jede Dosis (`MonsterInstance.poison`, Schaden = Wurf des Zaubers, 10) richtet am Ende von **3 Zügen der Monster** je 10 Säureschaden an (Säurewiderstand zählt; die Runde des Zaubers ist der erste Zug); Dosen **addieren sich** bei erneutem Wirken, jede läuft genau 3 Züge. Ein Monster in einer anderen Dimension (Phasing) nimmt nichts, sein Gift wartet. Tod durch Gift gibt XP und Beute wie jeder Tod.
- **Pain** (nur Gruppen `beast`, `humanoid`, `monster_humanoid` des Monsterblatts, `isPainable`): skaliert mit der Stufe, trifft alle solchen Monster auf der Linie durch das Ziel (andere werden übersprungen); ein anderes Ziel lehnt `Game.spellRefusal` ab. **Fireball**: Ziel und alle Monster daneben (auch diagonal, Chebyshev-Abstand 1 zum Ziel), nie die Gruppe. **Acid Stream, Summon Snakes** (Säure, vorher Lightning Bolt/magisch), Sparks, Cold Ray, Deadly Swarm, Fantastic Freeze, Moon Ray, Mega Volts: alle Monster auf der Linie durch das Ziel.
- **Heilung**: gleichverteilt `heal_min … heal_max` der Zaubertabelle; Moon Ray heilt jeden Helden um bis zu 50; Half For Me: die Zaubernden zahlen `⌈fehlende LP / 2⌉` (mindestens 1 LP bleibt), der andere bekommt das Doppelte.
- **Dauer**: Light, Protection, Detect Monster, Wizard's Eye je 8 Stunden (Light 8, Levitate und Walk on Water 4); Stone Skin und Rage 12 Stunden; Protection gibt `Stufe des Zaubernden` Punkte.
- **Schutz-/Phasenzauber** zählen in Zügen der Monster: Dimensional Phasing 5, Immobilize 3, Dimensional Rift 5. **Dimensional Phasing** verschiebt jedes Monster nur einmal (`MonsterInstance.wasPhased`, Roboter nie; sind alle Monster im Radius verbraucht oder Roboter, lehnt der Zauber vor dem Bezahlen ab, `PHASE_USED_TEXT`).
- **Pandora's Box**: dreimal je Spieltag; Wurf 1–100: 1–30 Gold (1–100), 31–60 Gegenstand Stufe 1, 61–80 Monster Stufe 1, 81–85 Gold (101–200), 86–90 Gegenstand Stufe 2, 91–95 Monster Stufe 2, 96–99 Gold (1000–10 000), 100 Dragon Lord.
- **Raise Dead / Resurrect** (+5 Jahre Alter für die Zaubernden, −1 Ausdauer für den Geholten) holen mit 1 LP zurück (nicht, wer an Altersschwäche starb, siehe 1.7); **Divine Intervention** macht alle ganz (ohne „Dead (Age)“). Die 5 Jahre sind ab 80 Jahren ein Todeswurf der Zaubernden (1.7).
- **Teleport**: 2 bis 9 Felder vorwärts (Spieler wählt). **Turn Undead**: 100 Schaden an einem Untoten, ignoriert Widerstand. **Holy Word**: Untote mit mehr als 600 LP verlieren 25 % ihrer LP, sonst 150. **Mass Distortion**: jedes Monster auf der Linie mit 20 % halbe LP (nicht ab Treasure-Level 5). **Finger of Death**: 50 % Tod, nur Monster bis Treasure-Level 2.
- **Preise der Rollen** (`spellPrice`): `max(10, round(Wert × bargain))`. Lernen nur Zauber der Schule der Klasse und ab der Stufe des Zaubers (`learnBlock`).

---

## 4\. Gegenstände

- **Material** (`generateItem`): gleichverteilt von 1 bis `Treasure-Level + 3` (1 Holz, 2 Kupfer, 3 Eisen, 4 Stahl, 5 Gold, 6 Rubin, 7 Diamant, 8 Obsidian). Obsidian braucht also Treasure-Level ≥ 5.
- **Art**: Wurf 1–100: ≤ 30 Waffe, ≤ 80 Rüstung (je zur Hälfte Körperpanzer – Eintrag zwischen `Level` und `Level + 3` – oder Stiefel/Gürtel/Helm/Schild/Tiara), sonst Ring der Stufe 1 bis `Level`.
- **Waffenbonus** je Material (Holz … Obsidian): 0, 3, 6, 8, 11, 15, 30, 50 (Fernwaffen die Hälfte, abgerundet); **Rüstungsbonus**: 0, 2, 4, 6, 8, 10, 15, 20.
- **Wert** = ⌊Grundwert × Faktor + 0,9999⌋ mit Faktor je Material 0,5 / 1 / 3 / 10 / 30 / 60 / 90 / 100.
- **Obsidian-Ausrüstung** braucht das Talent Arms Master.
- **Treasure-Level in Orten**: Kisten der Regeln tragen `Tier` bzw. `min(8, Tier + 1)` (Boss-, Schrank- und Königskammer-Kisten). Die tiefere Hälfte eines Ortes ist nicht mehr eine Stufe härter (`tierAt` in `actions/rules.ts` gibt in jeder Tiefe den Tier des Ortes zurück).

## 5\. Wirtschaft

`bargain` (Preisfaktor der Party): Talent Merchant 0,5; Bargainer 0,75; sonst 1 (`bargainFactor`).

### 5.1 Herberge, Taverne

- **Zimmer** `max(10, round(20 × Tier × Anzahl Helden × bargain))`; heilt alle Lebenspunkte, beendet Schlaf und Bewusstlosigkeit, Uhr auf 8:00 des nächsten Morgens (die Zeit läuft wirklich: Zauber enden, Gift kann in der Nacht töten; der Vorrat bleibt unberührt). Schwäche, Rausch, Gift, Krankheit und Wahnsinn heilt nur noch der Tempel oder die Zeit.
- **Verpflegung** je Tier der Taverne: 5 Tage für 10, 10 für 50, 15 für 250, 20 für 1000, 40 für 5000 Gold; wird nur gekauft, wenn weniger Vorrat da ist (und mehr Gold als der Preis).

### 5.2 Schmied

- **Sortiment** je Tag aus Welt-Seed, Laden und Tag: 8 Rüstungen, 8 Waffen, 8 Ringe mit Items des Laden-Tiers (Material 1 bis Tier + 3).
- **Kaufpreis** `max(1, round(Wert × 2 × bargain))` (20. 11. 2026, Entscheidung des Nutzers; vorher `Wert × bargain`): Wert 100 kostet ohne Talent 200, mit Bargainer 150, mit Merchant 100. **Verkaufspreis** `max(1, ⌊Wert × (1,5 − bargain)⌋)`: 50, 75 und 100 (vorher `⌊Wert / 2⌋`, mit Merchant × 1,5, was mit dem alten Kaufpreis einen Gewinn beim Kaufen und Verkaufen ergab). Spruchrollen verkaufen immer zu `⌊Wert / 2⌋`. Quest-Items sind unverkäuflich. Zurückkaufen zum gezahlten Preis.

### 5.3 Tempel

- **Heilung** `round(fehlende LP × 2 × Stufe des Helden)` (seit dem 55. Playtest mit der Stufe; vorher ohne).
- **Zustand heilen** `round(Preis × Stufe des Helden)` mit Preisen Poisoned 40, Diseased 80, Cursed 120, Crazy 100, Weak 30, Drunk 10, Sleeping 5, Paralyzed 150, Petrified 400, (Unconscious wird über die normale Heilung abgehandelt)
- **Wiederbelebung (tot)** `round(300 × Heldenlevel)`; der Held kommt mit der Hälfte der LP (mindestens 1) zurück.
- **Wiederbelebung (verrottet)**  `round(1000 × Heldenlevel)`; der Held kommt mit der Hälfte der LP (mindestens 1) zurück.
- **Cure Magical Age** (nur Tempel der Stufe 5): `100 000 × magische Jahre` Gold, siehe 1.7. Wer „Dead (Age)“ ist, kann erst danach als „Dead“ wiederbelebt werden.
- **Spenden** (`templeDonate`): kostet `round(10 × Tier)`, das Gold ist in jedem Fall weg; mit 20 % Chance (`DONATION_BLESSING_CHANCE`) erhält der Held den Zustand „Blessed“ für 24 Stunden (`BLESSING_MINUTES`), dessen Stärke der Tier des Tempels ist (1.1). Der Button ist nur sichtbar, wenn der Held lebt und nicht gesegnet ist; eine laufende Segnung wird nie gestapelt.

### 5.4 Bank

- Einzahlen/Abheben ohne Gebühr; **Zinsen**: 0,5 % je Woche (jeden siebten Tag der Spielzeit, auf den Tresor inklusive der Wochen davor, abgerundet; `bankInterest`). Das Log zeigt je Wochenwechsel eine eigene Zeile (`bankInterestPayments`); zehn Tage Arbeit überschreiten eine oder zwei Wochengrenzen, eine Summenzeile sah nach wechselndem Zinssatz aus.
- **Schieber**: linear, `Betrag = round(Maximum × Position / 1000)`, mindestens 1 sobald der Schieber den Anfang verlassen hat (`bankSliderAmount`).

### 5.5 Training

- Kosten je Held `100 × Stufe × (Stufe + 1)` mit der **aktuellen** Stufe (L1 → L2 = 200, L99 → L100 = 990 000; ein Held von 1 auf 100: 33,33 Mio, vier Helden 133,32 Mio), **ohne Rabatt** (Bargainer und Merchant gelten nicht; bug_fix_59, Punkt 5; `RULES.v4.trainingStep`). Legacy: `round(250 × Stufe × bargain)`; „Train all“: niedrigste Stufe zuerst, je Held eine Stufe, hört beim ersten unbezahlbaren auf.

### 5.6 Gilde

- Zauberrollen: alle Zauber der Schule, deren Stufe im Band der Gilde liegt (Gilde 1: 2–5, 2: 6–10, 3: 11–15, 4: 16–20, 5: ab 21).
- Mitgliedschaft `round(Preis des Talents × bargain)`.

### 5.7 Quartiermeister (neu im 55. Playtest)

- Einlagern kostet **1 000 Gold je Stück** (`STORAGE_FEE`), unbegrenzt Platz, normale und Quest-Gegenstände; Abholen kostenlos (`sim/quartermaster.ts`).

### 5.8 Dienststufe

Die Stufe richtet sich nach dem Level (Tier) der Stadt, in der der Laden steht (`ctx.tier`, in den erzeugten Städten immer so). Hat ein Laden kein eigenes Level, gilt der mittlere Level der Party: `< 8` → 1, `< 18` → 2, `< 28` → 3, `< 38` → 4, sonst 5 (`serviceLevel`).

---

## 6\. Zeit, Reisen, Rast

- Ein Schritt kostet in Orten **1 Minute**, in der offenen Welt **10 Minuten** (mit Pathfinder **7**); jede Aktion (Angriff, Zauber, Objekt) 1 Minute.
- **Nahrung**: eine Ration je vollen Spieltag (`advanceTime`); Rast braucht mindestens eine Ration. **Rast** (8 Stunden): heilt alle (außer Tote, Verrottete, Versteinerte), nimmt Schlaf und Bewusstlosigkeit.
- **Nacht** von 20:00 bis 6:00. Zeit: 1440 Minuten je Tag, 7 Tage je Woche.
- **Zustände laufen über Timer** (`sim/conditions.ts`): Vergiftet 2 Tage, Krank 3, Wahnsinnig 4 (dann tot, jeder weitere Treffer nimmt 2 Stunden), Betrunken 12 Stunden (dann schwach), Schwach 1 Tag, Schlafend 8 Stunden (jeder Treffer +2 Stunden), Verliebt 2 Tage.
- **Wasser**: Flachwasser betritt nur, wer schwimmen kann (Swimmer, Seafarer, Zauber), Tiefwasser nur mit Seafarer oder Walk on Water. Rasten geht nie auf Wasser.
- **Lava**: jeder Schritt `25` Feuerschaden je lebendem Helden, verringert wie jeder Elementartreffer (Widerstand, Protection, Fee); Rasten dort nicht möglich.

---

## 7\. Schlösser, Fallen, Belohnungen

### 7.1 Schlösser (`data/locks.ts`)

```
Schwierigkeit = max(1, round(Härte × refSkill(L) × lockEase(L) × lockGear(L)))
Härte:    Kiste 0,52 · Königstruhe 0,76 · Tür 0,39
refSkill(L) = L × (3,8 + 0,055 × L)
lockEase(L) = min(1, 0,2 + 0,2 × L)                      (Stufe 1–3 leichter: 0,4 / 0,6 / 0,8)
lockGear(L) = 1 + 0,3 × min(1, max(0, (L − 10) / 2))     (ab Stufe 10 bis +30 %)
L = Durchschnittsstufe der aktiven Helden, mindestens Eintritt des Tiers (1/5/11/19/33), höchstens Austritt des NÄCHSTEN Tiers (4/10/18/32/50; Tier 5 ohne Grenze)
```

Es würfelt nur der beste aktive Dieb (höchster Skill). Gelingt `Wurf ≥ Schwierigkeit`, geht das Schloss auf; ein Fehlschlag löst mit 20 % die Falle der Kiste aus (`LOCK_FUMBLE_CHANCE`).

- **Gitter der Nebenräume einer Burg** (55. Playtest): wie eine Tür, aber für `Tier + 1` gerechnet (`harder: 1`, höchstens Tier 5); Schatz dahinter `Level = min(8, Tier + 1)`. Seit dem 56. Playtest hängt das Gitter am Alarm: wer es aufbricht, ruft (beim ersten Mal je Burg) die leichten Wachen, wie die Truhen in den Nischen (`warn: "alarm"`, Merker `<Karte>@light`).

### 7.2 Fallen

- **Fallenschaden** `trunc/round(Grundschaden × (1 + Fallen-Level / 10))`, mindestens 1 (`trapDamageFor`).
- **Kistenfalle**: unverschlossene Kisten tragen mit 20 % eine Falle; Ausweichen `GLÜ / (20 × Stufe)`.
- **Generic-Falle** (Feuer, Eis, Säure, Magie) läuft über `elementalDamage`; Speer und Beil laden 8 Schritte nach (`TRAP_RELOAD_STEPS`).

### 7.3 Brunnen, Schreine, Brunnen-Boni

- **Boon** (Brunnen, Steinköpfe der Überwelt): `+5 × Tier` Punkte Attribut bzw. `+10 × Tier` Prozent Widerstand, 12 Stunden, je Stat nicht stapelbar.
- **Heilbrunnen** (nur Städte der Stufe 1): stellt LP/ZP wieder her, nur Helden bis Stufe 10.
- **Schrein**: Resistenz `3 + Tier`, Attribut 1, Heilung `Tier × 25` (Regeln `dungeon.json`/`fortress.json`).

### 7.4 Hütten (Monster Huts)

- Monster je Hütte 4 / 6 / 8 / 10 (kleine / normale / große / riesige Welt), im Umkreis von 5 Feldern.
- **Niederbrennen**: XP `10 × XP des Monsters` (`HUT_XP_FACTOR`), Gold `⌈13 × Gold des Monsters / 1000⌉ × 1000`, 7 Gegenstände nach Treasure-Level.

### 7.5 Beutegegenstände der Quests

- **Schädel** 1 000 Gold und 1 000 XP je Stück (Skull Miser), ab 5 ein Ring der Stufe 2.
- **Perlen** 50 000 Gold und 100 000 XP je Stück (Piratenkönigin), 20 in der Welt.
- **Artefakte** (neu im 55. Playtest): 200 000 XP je Stück an jeden Helden, der handeln kann (`ARTIFACT_XP`); je Art (gut, neutral, böse) 5 in der Welt (`ARTIFACTS_PER_KIND`), eines je Ort (auf einer kleinen Welt mit wenigen Dungeons auch zwei, damit die Zahl bleibt), in verschlossenen Kisten von Höhlen und Dungeons ab Stufe 2.
- **Orbs**: 11 für den König; **Quatloo-Münzen**: 25 in der Welt, eine kauft 3 Punkte eines Attributs (`COIN_POINTS`; in kleinen Welten mehr, siehe 7.6).

### 7.6 Belohnungsfaktoren der Welt (neu in `bug_fix_59`, `actions/rewardScale.ts`, `actions/rewardMeasure.ts`)

Jede Welt zahlt dieselben Summen wie die Default-Welt, gleich welche Größe und welcher Seed (Entscheidung des Nutzers vom 14. 11. 2026: Gold, XP, Attribute und Resistenzen sind konstant, in kleinen Welten bekommt jede Belohnung mehr, in großen weniger). Beim **Anlegen eines neuen Spiels vom Titel aus** misst `measureWorld` die Welt einmal (alle Orte, wilde Monster, Hütten, jeder Behälter mit dem echten Handler; etwa 2 bis 9 Sekunden hinter dem Ladebild), `rewardScaleOf` rechnet fünf Faktoren aus, `GameState.scale` hält sie im Spielstand (fehlt er: alle 1, ein alter Stand zahlt wie die Tabellen).

```
gold = (Ziel_Gold − Gold der Quests) / (Gold der Monster + Gold der Behälter, Endräume und Hütten)    Ziel_Gold = 125 000 000
xp   = (Ziel_XP − XP der Quests)     / (XP der Monster, Hütten, Schreine und Kelche)                  Ziel_XP   = 850 000 000 je Held (seit 16. 11. 2026, vorher 950 Mio)
attr = min(4, (Ziel_Attr − Münzpunkte) / Attributpunkte der Behälter)                                  Ziel_Attr = 190 je Held mit den Münzen
coin = min(4, max(1, (Ziel_Attr − attr × Behälterpunkte) / Münzpunkte))                                (die Münze gibt 3 × coin Punkte, höchstens 12)
res  = min(4, Ziel_Res / Resistenzpunkte der Behälter)                                                 Ziel_Res  = 295 Punkte (alle vier Elemente) je Held
```

Angewendet wird zur Spielzeit (kein `GEN_VERSION`, keine Zufallszahl): **Gold** eines Monsters (`Game`, `scaledGold`), einer Truhe, eines Endraums, einer Rätselstatue und einer niedergebrannten Hütte (`scaleAction` am Eingang von `resolveAction`; ab 1 000 Gold auf drei gültige Stellen gerundet, `niceAmount`); **XP** eines Monsters (`Encounter.xpScale`, `monsterXp`), einer Hütte und eines Schreins oder Kelchs; **Punkte** eines Kelchs, Fasses, Schreins (`amount` nach `bonus` bzw. `effect`; Brüche rundet die uid des Gegenstands, mindestens 1). **Nie** skaliert: Gold, XP und Perlen der Quests (Orbs 1 Mio, Schädel, Perlen), der Heilbrunnen, Stufenaufstiege der Kelche und der Kristall `floor`. Tools und Tests, die ein Spiel ohne Titel starten (`?autostart=1`, `newGame(…, scaled = false)`), zahlen nach den Tabellen. Prüfung: `tools/dev/reward-survey.ts` (Spalten `scale`, `paid`), `tests/unit/bugfix59.test.ts`.

---

## 8\. Welt und Generator (Auszug der Zahlen)

- **Weltgrößen**: klein 100 × 70, normal 200 × 140, groß 300 × 210, riesig 400 × 280 Kacheln; Landanteil 50 / 46 / 43 / 40 %; eine Kachel hinter der Kante ist die gegenüberliegende.
- **Chunk** 10 × 10 Kacheln. Sichtweite 10 / 18 / 25 Kacheln (nah/mittel/weit).
- **Monster der Überwelt**: je Insel `max(1, round(Fläche / 90))` wilde Gruppen; Hüttenmonster nach `levelAt` (Stufe der Insel + Weg zur nächsten Stadt); Gruppen über Stufe 1 halten 12 Kacheln Abstand zu Starthaven.
- **Orte**: eine Stadt/Burg/Höhle/Dungeon je 60 Landkacheln einer Insel (`LAND_PER_PLACE`); Dungeon-Dichte few 0,5 / default 0,75 / maximum 1 (seit bug_fix_59 nicht mehr im Hauptmenü: ein neues Spiel nimmt `default`; die Adresse `?dungeons=` und alte Stände mit `few` oder `maximum` laden ihre Welt weiter).
- **Stufen der Inseln** (`buildLayout`): Insel 0 Stufe 1 und 2, Insel 1 Stufe 3, die fernere der beiden Hauptinseln Stufe 5, die andere Stufe 4; **jede weitere Insel** nach ihrer Entfernung von Starthaven geordnet, die fernsten Stufe 5, und die Grenze zwischen 4 und 5 liegt dort, wo beide Stufen **etwa gleich viel Land** haben (bug_fix_59, `GEN_VERSION` 67; vorher entschied die Entfernung zur Mitte, das Land der Stufe 5 schwankte von 2263 bis 4670 Kacheln).
- **Innenräume**: Wandhöhe Dungeon/Cyber 4,5, Festung 4,2, Stadt/Höhle 3. Kein gerader Gang über 8 Zellen. Labyrinth 25 / 33 / 39 / 47 / 55 Zellen für Stufe 1–5.
- **Burgen**: 17 bis 21 Zellen je Seite; Nebenräume (2×2-Blöcke außerhalb von Tor, Thron und Statuen) bekommen immer ein Banner und einen Gegenstand; unter Stufe 5 mit 50 % hinter einem Gitter.
- **Quartiermeister** steht in genau einer Stadt der Stufe 3, die Städte der Stufe 2 nennen den Dungeon von Seth Squirm (`townHints`).

---

## 9\. Alte Formeln (Rückweg)

`BALANCE.mode = "legacy"` in `sim/balance.ts` schaltet auf die alten Formeln zurück: LP `(AUS / 2 + …) × Stufe`, Nahkampf `Basis × Stufe + Waffe`, Fernkampf ohne Faktor 0,8 und ohne Teiler 1,5, Monsterrüstung als flacher Abzug, Wolf 90 %, Fee 20, Orb +20 % ZP, Training `250 × Stufe`, Stufentabelle mit flachen 1 024 000 ab Stufe 11. Das Zurückstellen ist eine Zeile; die Umsetzung von Balance v4 (25./26. 10. 2026) ist sonst nur noch in Git dokumentiert.

### 9.1 Rückweg und Nachändern

- **Zurücksetzen:** in `src/sim/balance.ts` `export const BALANCE = { mode: "v4" }` auf `"legacy"` setzen. Prüfung: `npx tsx tools/balance/verify.ts 5000 legacy` und die Tests, die alte Zahlen im Modus `legacy` festschreiben (`legacyRules` in `sim.test.ts`, `playtest13.test.ts`, `combatFixes.test.ts`).
- **Nachändern:** alle Zahlen stehen in `RULES.v4` (`healthFlat`, `meleeLevelDivisor`, `rangedClassShare`, `rangedHitFactor`, `wolfBelow`, `fairyReduction`, `orbSpellBonus`, `monsterArmorK`, `earlyMiss`, `rangedArmorShare`, `trainingStep`, die XP-Parameter …). Danach `npx tsx tools/balance/verify.ts 5000` (muss „OK“ melden; das Werkzeug liest dieselben Formeln aus `tools/balance/proposals.ts`, `PROPOSALS.v4 = makeV5("v4", V4_RANGED)`; die Formeln vor dem Fernkampf-Paket heißen `v4pre`) und `tests/unit/balanceV4.test.ts` anpassen.
- **Beobachtungen aus dem Spiel** (zu schwer, zu leicht) legt man gegen die Simulation: `npx tsx tools/balance/challenge.ts --formulas=v4 --cells=1:1,1:10,2:10,2:20,3:20,3:30,4:30,4:40,5:40,5:50 --runs=300` (Erklärung im Kopf der Datei, weitere Befehle in `tools/balance/README.md`).
- **Jede geänderte Stelle trägt im Code den Kommentar `BALANCE v4`**, die alte Fassung steht daneben als `LEGACY (balance v4)`: `grep -rn "BALANCE v4" src tools tests docs`.
- **Neue Kampfformeln nie am Modus vorbei** in `combat.ts` oder `character.ts` einstreuen: Zahl nach `RULES`, beide Zweige, Test in `balanceV4.test.ts`.

### 9.2 Offene Frage für das Clean-up

> **Es gibt noch die alten Kampfformeln im Code. Sollen diese beim Clean-up endgültig gelöscht werden?**

Die Frage ist dem Nutzer zu stellen, nicht von selbst zu entscheiden. Löschen hieße: `BALANCE`, `isV4`, `setBalanceMode` und `RULES.legacy` in `src/sim/balance.ts`, alle `LEGACY (balance v4)`-Zweige in `character.ts`, `combat.ts`, `economy.ts`, `encounter.ts`, `panels.ts`, `spells.ts` und `campaign/engine.ts`, `ORB_MANA_BONUS`, in `tools/balance/` `CURRENT`/`PARAM` und der Legacy-Zweig von `verify.ts`, dazu die Legacy-Tests (`legacyRules`, `inMode("legacy", …)`).

## 10\. Herleitung der Zahlen (Balance)

Der Stand der Formeln steht oben. Dieser Abschnitt hält fest, **warum** sie so liegen und wie man sie wieder misst. Die Berichte mit den damaligen Tabellen (Oktober und November 2026) sind gelöscht; sie stehen in der Git-Historie (`docs/KAMPF_BALANCE*.md`, `docs/BALANCE_V4_UMSETZUNG.md`).

### 10.1 Das Werkzeug

`tools/balance/` rechnet Kämpfe, Aufstiege und die Welt ohne das Spiel durch (`npx tsx tools/balance/<Datei>`, nicht in `package.json`; Befehle und Annahmen in `tools/balance/README.md`). `verify.ts` vergleicht die Formeln des Werkzeugs mit den echten Spielfunktionen (`recalcValues`, `meleeDamage`, `rangedDamage`, `monsterDamage`, `xpToNextLevel`) auf Tausenden zufälliger Helden und Monster und **muss nach jeder Formeländerung „OK“ melden** (beide Modi). `crosscheck.ts` lässt Gruppen durch die echte Engine und den Simulator laufen: bei ein bis zwei Monstern liegen Siegquoten wenige Prozentpunkte auseinander, bei drei ist der Simulator etwas strenger. Annahmen, die man kennen muss: Attribute steigen in der Rechnung linear auf 40 bei Stufe 50 (das Spiel hat kein automatisches Wachstum), die Gruppe rastet nach jedem Kampf, Buffs, Schutz- und Zustandszauber sind nicht modelliert (die Gruppe ist in der Rechnung eher etwas zu schwach).

### 10.2 Zielbild

Bänder, in denen ein Tier „dran“ ist: Tier 1 ab Stufe 1, Tier 2 ab 5, Tier 3 ab 11, Tier 4 ab 19, Tier 5 ab 33 (`TIER_ENTRY` in `data/locks.ts`; Austritt `TIER_EXIT` 4 / 10 / 18 / 32 / 50). Ab Tier 3 kostet ein Kampf beim Betreten des Bandes etwa 40 % der Lebenspunkte der Gruppe, am Ende etwa 12 %, geometrisch dazwischen. Tier 1 und 2 sind Aufwärm-Tiers; auf Stufe 1 bis 4 soll höchstens 0,1 Held je Kampf sterben. In den Bändern Siegquote mindestens 90 %, höchstens 0,2 Tote je Kampf (Tier 5: 0,25). Ohne Bogen darf der Verlust das 1,15- bis 1,6-fache sein („stark, aber nicht übermächtig“).

### 10.3 Was die Balance bestimmt

- **Die Ausrüstung ist der stärkste Hebel** (Faktor 4 bis 5 zwischen typischer und bester Ausrüstung des Tiers), weil Rüstung und Waffenbonus flach gelten. Sie ist Itemtabelle, nicht Formel.
- **Das Wachstum der Attribute** (Schreine, Tränke, Ringe) ist Teil der Balance: ohne es verdoppeln bis vervierfachen sich die Toten in Tier 4 und 5.
- **Leben mit Grundwert** (`+10`, LP-Formel 1.2): ohne ihn sterben Helden auf Stufe 1 bis 4 und in den Eintrittsstufen; ein Magier hatte vorher auf Stufe 1 zwei Lebenspunkte.
- **Ein Nahkampf gegen Rüstung als flachen Abzug** schluckt den Nahkampf (daher der Divisor 3 und `res_physical`); Terminator, Skelette und Geister sind nahkampfresistent. Der Terminator (`res_physical` 1) entscheidet die Toten in Tier 5.
- **Der Bogen** war ohne Faktor 0,8, Teiler 1,5, Nahschussfaktor 0,5 und `res_physical` die stärkste Waffe (gegen den Zombie war die Salve 8-mal so stark wie die Nahkampfrunde). Physische Fernschützen der Monster richteten gegen die Ausrüstung ihres Tiers 0 an, daher `monsterShots` und der Mindestanteil (2.5).

### 10.4 Die vier Korrekturen am Spielcode (23. 10. 2026, `tests/unit/combatFixes.test.ts`)

1. **Ein negativer Schlag heilte Monster ohne Rüstung** (Magier, Druide): `meleeDamage` und `rangedDamage` enden in `Math.max(0, …)`.
2. **Ein verfehlter Fernschuss eines Monsters richtete vollen Schaden an** (bei `physical` wurde die Trefferchance nicht angewandt): `monsterDamage` kehrt bei einem Fehlschuss sofort mit 0 zurück.
3. **Die Attribute und Resistenzen der Ausrüstung wirkten im Kampf nicht**, und Ringe mit Schaden zählten nur im Nahkampf: Kampfformeln lesen `attr(c, …)` und `resistance(c, element)`, nie `c.str`, `c.acc`, `c.lck`, `c.resFire` allein; `ringDamage` zählt auch im Fernkampf.
4. **Die Sonderangriffs-Chance war bei Glück ≤ 14 gleich 100 %** (`10 / (GLÜ² × 0,05)`): „Causes Dead“ und „Eradication“ treffen mit der halben Chance (`5 / (GLÜ² × 0,05)`), alle anderen Zustände bleiben bei der vollen.

### 10.5 Stufen 1 bis 3 und Fallen (45. Playtest, Versuch vom 7. 11. 2026)

- **Befund:** Gegen die 18 Landmonster der Klasse 1 (10 körperlich, 8 elementar) macht die Rüstung der Gruppe (15 bis 21 auf Stufe 1 bis 5, 24 bis 32 auf Stufe 7 bis 10, 42 bis 66 ab 12) alles Körperliche früh harmlos; die Monster haben keine Stufe, ihr Schaden ist fest. Die Schwierigkeit auf Stufe 1 bis 3 tragen wenige elementare Monster, deren Fernschüsse und Fluch die Rüstung umgehen (Candle Creep: 70 Leben, 2 × 2–10 Feuer; Wicked Witch, Sprite, Scorpia, Cryo Spore). Drei Candle Creeps schlagen eine frische Gruppe immer.
- **Fallen** wachsen als `Wert × (1 + Stufe / 10)` (`trapDamageFor`) langsamer als das Leben: auf Stufe 1 nimmt eine Falle 37 % eines Helden, auf Stufe 3 20 %, auf Stufe 10 9 %, auf Stufe 20 6 %.
- **Im Spiel** (Entscheidung des Nutzers, 2.5): körperlicher Schaden `Wurf × 30 / (30 + Rüstung)` und 50 / 30 / 15 % zusätzliche Fehlchance gegen Helden der Stufe 1 / 2 / 3. Messung: Stufe 1 wurde schwerer statt leichter (3er-Gruppen 21 → 36 % Verlust, 2er-Gruppen 14 → 18 %), Stufe 2 und 3 auch (3er-Gruppen Stufe 3: 9 → 17 %), ab Stufe 7 bleibt der Verlust unter 2 %. Kein Level-1-Monster ist mehr harmlos (auch auf Stufe 30 verletzen 17 bis 18 von 18 Arten). Ein kleineres K hilft kaum, weil die 8 Elementaren die Hälfte des Schadens liefern.
- **Nicht umgesetzt (Idee):** ein „Stufenfenster“ für den Monsterschaden (Schaden mal Faktor, der über die ersten Heldenstufen ansteigt, wie bei den Fallen) und kleinere Wertkorrekturen von Candle Creep und Wicked Witch. Das Werkzeug `tools/balance/l1curve.ts` (`curve`, `pass`, `hit`; Formelsatz `v6`, `makeV6`) rechnet es nach. Wer Stufe 1 bis 3 leichter will, braucht eine größere Fehlchance (etwa 65 / 50 / 35 %) oder dieses Fenster. Messwerte und Text des Vorschlags: `git log -- docs/KAMPF_BALANCE_L1.md`.

### 10.6 Bekannte Balance-Lücken

- Tier 5 ist auf den Stufen 40 und 50 noch hart (Messung von Ende Oktober: Verlust 46 % bei Stufe 40, 31 % bei 50, 22 % bei 60); die Nahkampfgruppe (Ritter, Barbar, Paladin, Kleriker) ist am schwächsten. Der Terminator ist für Helden der Stufe 60 keine Herausforderung mehr (Stufe 40: 35 % Sieg, Stufe 50: 99 %).
- In Dungeons sind die Monster gemischt; die harte Wand liegt in der Überwelt und bei den Hütten.
- Wolf (Tötung unter 10 %), Orb (+20 % Zauberschaden) und die Gesamtkurve der Stufen ab 11 (2 % je Stufe) sind Designwerte des Nutzers, keine Messergebnisse.

## 11\. Versionskontrolle

- | Version | Änderung |
  | --- | --- |
  | 1.0 | Initiales Dokument |
  | 1.1 | \- 1.1:"Blessed" aktualisiert<br>2.3: Monsterrüstung bei Fernkampf zählt jetzt 2/3 (vorher 1/2)<br>\- 4: Den Bonus der "tieferen Ort" entfernt (Materiallevel jetzt max Dungeon Tier+1)<br>5.1: aktualisiert<br>\- 5.3: aktualisiert<br>\- 5.8: ergänzt (Ladenstufe = Stufe der Stadt) |
  | 1.2 | 2.5 Ergänzt: Sonderwirkung Monster auch wenn kein Schaden erzielt wird<br>2.5/2.7: Fee erhöht die Resistenzen aller Helden um 15 % statt 30 Punkte abzuziehen<br>2.6: Sonderwirkung (auch Eradication des Terminators) gilt auch bei Fernangriffen; ein tödlicher Treffer bleibt „tot“ |
  | 1.3 | 5.3 Tempel: Heilung von "Rotten" und "Dead" skaliert mit dem Heldenlevel, anstatt Tempel Tier |
  | 1.3 (Doku, 16. 11. 2026) | Keine Formeländerung: Abschnitt 9 (Rückweg und Löschliste des Legacy-Zweigs) und neuer Abschnitt 10 (Herleitung der Balance) aus den gelöschten Berichten `KAMPF_BALANCE*.md` und `BALANCE_V4_UMSETZUNG.md` |
