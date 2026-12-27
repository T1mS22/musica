# MusicQuiz – Konzept

Ein kleines, anpassbares Song-Quiz im Browser für zwei (oder ein paar mehr) Leute.
Ein Clip läuft 15–20 Sekunden, währenddessen beantwortet man Fragen zu Titel und Interpret.
Wer schneller richtig antwortet, bekommt mehr Punkte.

Stand: 14.12.2026 – Läuft auf songquiz.t-s.dev: das Quiz (Auswahl oder Freitext) und der Spielmodus „Zeitstrahl“

---

## 1. Entscheidungen

| Thema | Entscheidung |
|---|---|
| Musikquelle | **Deezer-API**: 30-Sekunden-Vorschauen, ohne API-Key und Login |
| Ersatzquelle | iTunes Search API, falls bei Deezer eine Vorschau fehlt |
| Spotify | Nicht als Abspielquelle. Premium ist vorhanden, also später evtl. für den **Playlist-Import** (Entwicklermodus: max. 5 Nutzer, Besitzer braucht Premium) |
| Standard-Spielmodus | **Remote**: jeder an seinem eigenen Gerät im Browser, nebenbei im Discord-Sprachkanal |
| Spielmodi | **Quiz** (Fragen zu Interpret oder Titel) und **Zeitstrahl** (Songs nach Erscheinungsjahr ordnen, Version 4) und **Gemeinsam** (ein Zeitstrahl für alle, Version 5) |
| Standard-Fragetyp | **Multiple Choice**: Gefragt wird nach Interpret oder Titel, einstellbar: nur Interpret, nur Titel oder gemischt |
| Domain | `songquiz.t-s.dev` |
| Punkte | Nach Antwortzeit |
| Schwierigkeit | Über den Beliebtheitswert `rank` von Deezer, dazu Cliplänge und Startposition |
| Playlists | Kategorien (Top Deutschland/Global, Jahrzehnte, Deutsch), Deezer-Genres, Deezer-Playlist-Link; mehrere Quellen mischbar |
| Technik | Svelte 5 + Vite + TypeScript, Tailwind, PartyServer auf Cloudflare Durable Objects, alles als ein Cloudflare Worker (Details in Abschnitt 3) |

---

## 2. Erste Version: Remote-Multiplayer

### Ablauf
1. **Lobby:** Einer erstellt einen Raum und bekommt einen Link oder Code (z. B. `quiz.example/r/K7QF`). Die anderen öffnen den Link und geben einen Spitznamen ein. Keine Accounts.
2. **Einstellungen (macht der Host):**
   - Quellen (mehrere mischbar): Kategorie / Genre / Deezer-Playlist-Link
   - Rundenzahl: 5 / 10 / 15 / 20
   - Cliplänge: 10 / 15 / 20 / 30 s
   - Schwierigkeit: leicht / mittel / schwer
   - Fragenart: nur Interpret / nur Titel / **gemischt** (Standard)
3. **Runde:**
   - Der Server wählt einen Track aus und schickt allen Clients die Track-ID plus einen Startzeitpunkt („Start in 3 s“).
   - Jeder Client lädt die Vorschau vor und spielt sie **lokal** ab, zeitgleich mit den anderen. Die Musik läuft nicht über Discord.
   - Gleichzeitig erscheinen die Antwortmöglichkeiten. Wer geantwortet hat, sieht, dass die anderen noch überlegen („Partnerin hat geantwortet ✓“).
   - Die Runde endet, wenn alle geantwortet haben oder der Clip zu Ende ist.
4. **Auflösung:** Richtige Antwort, Albumcover, wer wie viele Punkte bekommen hat, Zwischenstand. Weiter geht es automatisch nach ein paar Sekunden oder per Klick.
5. **Ende:** Endstand, Highlights („schnellste Antwort: 1,4 s“), Revanche-Knopf.

### Multiple Choice
- Pro Clip gibt es **eine Frage mit 4 Antworten**. Gefragt wird entweder nach dem **Interpreten** oder nach dem **Titel**.
- Die Einstellung **Fragenart** legt fest, wonach gefragt wird:
  - **Nur Interpret:** „Wer singt das?“ mit 4 Interpreten
  - **Nur Titel:** „Wie heißt der Song?“ mit 4 Titeln (ohne Interpreten, sonst wäre es zu leicht)
  - **Gemischt** (Standard): pro Runde zufällig Interpret oder Titel, ungefähr halb und halb, höchstens 3-mal dieselbe Art hintereinander
- Die falschen Antworten sollen nicht zu offensichtlich sein:
  - **Interpret-Frage:** andere Interpreten aus derselben Quelle (Genre/Playlist) mit ähnlicher Beliebtheit, bei „schwer“ ähnliche Interpreten aus demselben Genre (Deezer `/artist/{id}/related`)
  - **Titel-Frage:** andere Titel aus derselben Quelle mit ähnlichem `rank`, bei „schwer“ andere Songs **desselben Interpreten** (Deezer `/artist/{id}/top`)
  - Keine doppelten Antworten, und Titelvarianten werden zusammengefasst („Song (Remastered)“ = „Song“)
- Bei der Auflösung werden immer Titel **und** Interpret angezeigt, mit Albumcover.
- Ein Song kommt pro Spiel nur einmal vor. Pro Spiel höchstens 2 Songs vom selben Interpreten.

### Punkte
- Richtige Antwort: **1000 Punkte**, sinken linear über die Cliplänge auf mindestens **100**.
- Falsche oder keine Antwort: 0.
- **Serienbonus:** ab der dritten richtigen Antwort am Stück **fest +50 Punkte** pro Song. Der Bonus wächst nicht (früher bis +50 %): Wer mal danebenliegt, konnte sonst kaum noch aufholen. Nach jeder Runde wird der Bonus getrennt angezeigt, sonst wirkt eine langsamere Antwort mit mehr Punkten wie ein Fehler.
- Die Antwortzeit wird ab dem lokalen Abspielstart des Clips gemessen. Fair genug für Freunde, gegen Schummeln ist das nicht abgesichert.

### Schwierigkeit
| Stufe | Track-Auswahl | Clip |
|---|---|---|
| leicht | höchster `rank` (Hits) | ab Sekunde 0 der Vorschau |
| mittel | mittlerer `rank` | zufällige Startposition |
| schwer | niedriger `rank` (Albumtracks) | zufällige Startposition, kürzerer Clip |

Die `rank`-Grenzen werden relativ zur gewählten Quelle bestimmt, z. B. über Perzentile innerhalb der Playlist.

### Musikquellen
- **Genre:** Deezer `/genre` → `/genre/{id}/artists` → Top-Tracks der Interpreten, oder passende Playlists zum Genre
- **Charts:** Deezer `/chart` (auch nach Genre)
- **Playlist-Link:** Deezer `/playlist/{id}/tracks` (öffentliche Playlists)
- Tracks ohne Vorschau werden übersprungen.

---

## 3. Technik

### Wichtige Punkte zu Deezer
- Die API sendet **keine CORS-Freigabe** für den Browser, deshalb laufen die Anfragen über einen kleinen Server-Proxy.
- Vorschau-Links (`cdnt-preview.dzcdn.net/...mp3?hdnea=exp=...`) **laufen ab**. Gespeichert wird daher nur die Track-ID, der Link wird kurz vor der Runde frisch geholt.
- Limit: etwa 50 Anfragen pro 5 Sekunden. Antworten zwischenspeichern, z. B. Playlists und Genres.

### Aufbau (entschieden)
Ein einziges Projekt, ein Deployment, alles auf **Cloudflare Workers**:

```
Browser (Svelte-App) ──HTTP──▶ Worker ──▶ statische Dateien (gebaute Svelte-App)
                    │                 └──▶ /api/deezer/*  → Deezer-Proxy (mit Cache)
                    └──WebSocket──▶ /parties/room/<code> → Durable Object „Room“ (PartyServer)
```

| Baustein | Wahl | Warum |
|---|---|---|
| Frontend | **Svelte 5 + Vite + TypeScript** (ohne SvelteKit) | Leicht zu lernen, wenig Code, eingebaute Übergänge und Animationen. SvelteKit wird nicht gebraucht: Es gibt keine Seiten, die auf dem Server gerendert werden, und so lässt sich der Worker mit dem Durable Object leichter einbinden. |
| Styling | **Tailwind CSS v4** (`@tailwindcss/vite`) | Schnell zu bauen, einheitlicher Look |
| Spielserver | **PartyServer** auf **Cloudflare Durable Objects** | Ein Objekt pro Raum hält Spielstand und WebSockets. Der Server ist die einzige Wahrheit: Er wählt Tracks aus, kennt die richtigen Antworten und berechnet die Punkte. |
| Build/Dev | **`@cloudflare/vite-plugin`** + `cloudflare.config.ts` (neues Cloudflare-Konfigurationsformat statt `wrangler.jsonc`) | Frontend und Worker in einem Vite-Projekt. `npm run dev` startet beides lokal (workerd), `npm run deploy` baut und veröffentlicht beides mit `cf deploy`. |
| Hosting | **Cloudflare Workers** (kostenloses Kontingent) unter `songquiz.t-s.dev` (eigene Domain des Workers) | Die DNS-Einträge der Domain liegen ohnehin bei Cloudflare. Eine neue Subdomain lässt die bestehenden Mail-Einträge unberührt. |
| Speicherung | **SQLite im Durable Object**, ein Objekt pro Gruppe | Beendete Spiele für Statistik und Verlauf (Version 6). Kein zusätzlicher Dienst. Gratis-Tarif (Dezember 2026): 100.000 geschriebene Zeilen pro Tag und 5 GB; ein Spiel schreibt grob 100 bis 300 Zeilen. Laufende Spiele liegen nur im Arbeitsspeicher des Raums. |

Warum nicht die anderen vorhandenen Plattformen:
- **Vercel:** Funktionen können keine dauerhaften WebSocket-Verbindungen halten. Man bräuchte also ohnehin einen zweiten Dienst für die Echtzeit.
- **Netcup-Webhosting:** Klassisches PHP-Shared-Hosting ohne dauerhafte Prozesse und ohne WebSockets.

Weitere technische Details:
- **Synchrones Abspielen:** Uhrzeitabgleich zwischen Client und Server (einige Pings, daraus der Zeitversatz). Der Server sagt „Start um T“, jeder Client spielt zu seiner lokalen Zeit T ab. Die Vorschau wird vorher geladen.
- **Gemeinsame Typen:** Nachrichtenformate (Client ↔ Raum) liegen in `src/shared/` und werden von Frontend und Worker genutzt.
- **Ordnerstruktur (geplant):**
  ```
  src/
    client/   Svelte-App (Screens: Start, Lobby, Runde, Auflösung, Endstand)
    worker/   Worker-Einstieg, Deezer-Proxy, Room (Durable Object)
    shared/   Typen für Nachrichten und Einstellungen, Punkteberechnung
  ```

---

## 4. Fahrplan

### Version 1: Remote-Spiel (Grundumfang) ✅
- Lobby mit Raumlink und Spitznamen
- Quellen: Kategorien aus Deezer-Redaktions-Playlists (Top Deutschland/Global, 60er bis 2020er, Deutschrap, Deutschpop, Schlager, NDW, Weihnachten), Genres, Deezer-Playlist-Link
- Mehrere Quellen gleichzeitig: Songs werden reihum gleichmäßig gezogen, falsche Antworten kommen aus derselben Quelle
- Weihnachtslieder werden bei Chart-Quellen automatisch rausgefiltert (im Dezember sind die Live-Charts voll davon), nicht bei eigenen Playlists und der Kategorie „Weihnachten“
- Multiple Choice nach Interpret oder Titel (nur Interpret / nur Titel / gemischt), Punkte nach Zeit, Serienbonus
- Rundenzahl, Cliplänge, Schwierigkeit und Fragenart einstellbar
- Auflösung nach jeder Runde, Endstand, Revanche

### Version 2: Mehr Fragen und Spotify
- ✅ Freitext-Antworten als Einstellung („Antworten: Auswahl / Freitext“), je nach Frage Interpret oder Titel. Toleriert Groß- und Kleinschreibung, Akzente, Satzzeichen, „(Remastered)“, „feat.“, ein führendes „The“, „&/und/and“ und ein paar Tippfehler (kurze Antworten müssen exakt sein). Bei Interpreten zählen auch Featured-Artists.
- ✅ Spielverlauf und Statistik (siehe Version 6)
- **Zurückgestellt: Spotify-Blend als Quelle.** Unsere gemeinsame Blend-Playlist (zu viert, täglich von Spotify aktualisiert) einmal am Tag einlesen und jeden Song über seine ISRC-Nummer bei Deezer finden (Deezer: `/track/isrc:{ISRC}`). Stand der Prüfung (Dezember 2026):
  - Spotify-eigene und algorithmische Playlists (Discover Weekly, Release Radar, sehr wahrscheinlich auch Blends) liefern für neue Apps im Entwicklermodus seit November 2024 einen 404. Die Erweiterung des Kontingents ist für Privatleute praktisch nicht zu bekommen.
  - Laut Forenberichten klappt es bei Blends höchstens mit dem Token eines Blend-Mitglieds (Authorization Code Flow), nicht mit Client Credentials. Offiziell bestätigt ist das nicht.
  - Vor dem Bauen: mit einer eigenen App im Spotify-Developer-Account (Premium vorhanden) einmal testen, ob `GET /playlists/{blend-id}/items` mit dem eigenen Login Songs liefert. Wenn nicht: Blend in der Spotify-App regelmäßig in eine eigene Playlist kopieren, die ist abrufbar, aber nicht mehr automatisch aktuell.
- **Zurückgestellt: Fragenart „Beides“** (Titel und Interpret im selben Clip, jeweils mit eigenen Punkten).
- **Verworfen: eigener Playlist-Editor.** Wer die Playlist zusammenstellt, kennt die Songs schon.

### Version 3: TV-Modus und Buzzer ✅
- `/tv` macht einen Fernseher oder Laptop zum **großen Bildschirm**: Er spielt die Musik und zeigt QR-Code, Fragen, Zeit, Auflösung und Stand. Er spielt nicht mit; Host ist das erste Handy.
- Die **Handys** treten per QR-Code bei, bleiben stumm und zeigen die Bedienung. Geht mit allen Spielmodi.
- Fällt der Bildschirm aus, läuft das Spiel weiter, die Handys bleiben stumm, und er kann sich neu verbinden.
- **Buzzer** (Einstellung im Quiz, auch ohne TV): Wer zuerst drückt, stoppt die Musik und antwortet. Zeit: 8 s bei Auswahl, 15 s bei Freitext, 20 s mündlich (inklusive Bestätigung). Falsch: raus für diese Runde, die Musik läuft an derselben Stelle weiter.
- **Mündlich:** Eine andere Person sieht die Lösung und tippt „Richtig“ oder „Falsch“. Wer entscheidet, kennt die Lösung und ist deshalb für die Runde raus. Bevorzugt wird jemand, der ohnehin raus ist, sonst der Host.
- **Fairness:** Der Server sammelt 250 ms lang alle Drücker und nimmt den frühesten Druck, nicht die früheste Ankunft.

### Version 4: Spielmodus „Zeitstrahl“ ✅
- In der Lobby wählbar: **Quiz** oder **Zeitstrahl**. Der Name ist bewusst eigenständig, die Spielidee (Songs nach Jahr ordnen) ist frei, „Hitster“ als Name nicht.
- Alle spielen gleichzeitig, jeder baut seinen **eigenen Zeitstrahl**. Jeder startet mit einer offenen Karte (Jahr, Titel, Interpret).
- Pro Runde läuft ein Song. Man klickt oder tippt einfach an die passende Stelle (die nächstgelegene Lücke wird markiert) oder zieht das „?“ dorthin; feinschieben geht mit ◀/▶ oder den Pfeiltasten. Die Karten selbst bewegen sich dabei nie, sonst geht bei vielen Karten der nächste Klick daneben. Auf dem Handy werden die Karten ab 8 Stück zu kleinen Kacheln, vier pro Reihe. Richtig eingeordnet: Die Karte bleibt. Falsch: Sie ist weg.
- Songs aus **demselben Jahr** dürfen davor oder dahinter liegen.
- **Bonus:** Zwei optionale Felder, erst Titel, dann Interpret (Enter springt vom Titel zum Interpreten, danach legt Enter fest). Nur wenn **beides** stimmt und die Karte richtig liegt, gibt es +1 ⭐ (eine per Joker gerettete Karte zählt nicht). Gleiche Toleranz wie beim Freitext. Zwei Felder statt einem, weil sich „Interpret – Titel“ in einem Feld nicht sicher trennen lässt (Leerzeichen und Bindestriche stecken oft in Namen und Titeln selbst).
- **Joker für 2 ⭐:** Vor dem Festlegen einsetzen, dann bleibt die Karte auch bei falscher Position (sie wird an die richtige Stelle sortiert). Die Kosten fallen an, sobald er eingesetzt ist.
- **Regenbogen:** Jedes Jahr hat eine feste Farbe, von Rot (1960 und früher) bis Violett (2026). Ein Zeitstrahl über viele Jahrzehnte ergibt so am Ende das ganze Spektrum (Idee aus dem Playtest).
- Auf dem Desktop läuft der Zeitstrahl als Kacheln von links nach rechts (in einer Zeile, die Kacheln schrumpfen mit), auf dem Handy von oben nach unten.
- Ziel einstellbar (5/8/10/12 Karten). Wer es zuerst erreicht, gewinnt; schaffen es mehrere in derselben Runde, entscheiden die Karten, dann die ⭐. Höchstens 3 Runden pro Zielkarte, damit das Spiel sicher endet.
- Läuft die Zeit ab, zählt eine schon gelegte Karte als festgelegt.
- **Erscheinungsjahre:** Deezer datiert Songs nach dem Album, oft eine Compilation oder ein Remaster („Billie Jean“ → 2009). Deshalb kommen die Jahre von **MusicBrainz**:
  - Für die Kategorien sind sie vorberechnet in `src/worker/years.json` (`node scripts/build-years.ts`). Erst über die ISRC (20 pro Suchanfrage, wenige Minuten), dann zusätzlich über Interpret + Titel, damit Remaster, Live-Versionen und Neuaufnahmen das Originaljahr bekommen (eine Anfrage pro Song, je nach MusicBrainz-Auslastung eine bis mehrere Stunden; der Fortschritt wird zwischengespeichert). Beim Titel-Abgleich zählen nur offizielle Releases mit Datum, weil Bootlegs und falsch zugeordnete Compilations sonst zu frühe Jahre liefern („Billie Jean“ → 1978). Das ISRC-Jahr wird nur vorgezogen, wenn mindestens zwei offizielle Releases das frühere Jahr belegen; ohne ISRC-Jahr gilt das früheste offizielle Release. Ein paar bekannte Ausreißer sind im Skript fest korrigiert.
  - Songs aus eigenen Playlists oder Genres, die nicht in der Tabelle stehen, werden beim Spielstart live über die ISRC nachgeschlagen (höchstens 20 Sekunden). Songs ohne gesichertes Jahr kommen nicht ins Spiel.
  - Stichprobe: Bei den Jahrzehnt-Playlists liegen ca. 97 % der Songs im passenden Jahrzehnt (nur ISRC: ca. 92 %); der Rest sind überwiegend tatsächlich ältere oder neuere Songs in der Playlist.
- **Später:** Die Jahrestabelle ab und zu neu bauen, wenn sich die Redaktions-Playlists ändern.
- **Verworfen:** Erscheinungsjahr nur schätzen (ohne Zeitstrahl).

### Version 5: Spielmodus „Gemeinsam“ ✅
- Alle bauen an **einem** Zeitstrahl. Reihum legt eine Person, die anderen sehen live, wo die Karte gerade liegt. Auch allein spielbar.
- **Kein Kartenziel:** Songs werden nachgeladen, keiner kommt doppelt. Schluss ist ohne Leben, wenn alle Songs gespielt sind oder wenn der Host beendet.
- **Leben:** 1, 3, 5 oder ∞. Eine falsche oder nicht gelegte Karte kostet eins.
- **Titel und Interpret** dürfen alle eintippen; hat jemand beides richtig und liegt die Karte richtig, gibt es +1 ⭐ fürs Team. Nach dem Festlegen haben die anderen noch 6 Sekunden.
- **Joker** für 2 ⭐ aus dem Teamtopf: Die Karte bleibt und kostet kein Leben. Einsetzen darf ihn, wer gerade legt.
- **Highscore:** Karten am Ende, je Leben und Schwierigkeit. ∞ zählt nicht. Braucht eine Gruppe (Version 6).
- Ab 12 Karten läuft der Zeitstrahl auf dem Desktop in gleich breiten Spalten über mehrere Zeilen.

### Version 6: Statistik und Spielverlauf ✅
- Der Host wählt in der Lobby eine **Gruppe**; nur dann wird gespeichert. Kein Login: Der geheime Link `/stats#…` ist der Schlüssel. Die ID steht hinter dem `#` und geht nur als Header an den Server, damit sie nicht in Protokollen landet. Mitspieler im Raum sehen nur den Namen der Gruppe.
- Wer den Link hat, darf alles sehen, Spiele löschen und Namen zusammenlegen.
- Personen werden am **Namen** erkannt (Groß-/Kleinschreibung egal).
- **Rekorde** (Gemeinsam, Quiz-Punkte je Songzahl, Serie, schnellste Antwort), **Quoten** pro Person nach Jahrzehnt und Kategorie, **Verlauf** mit allen Songs.
- Mit Buzzer zählen Punkte und Zeiten nicht als Rekord. Vorzeitig abgebrochene Spiele werden nicht gespeichert.

### Weitere Ideen
- Als **Discord-Activity** einbinden (Embedded App SDK): Das Spiel läuft dann direkt im Discord-Sprachkanal.
- Tages-Challenge (gleiche Songs für alle, Ergebnis vergleichen)
- Joker: 50:50, zweiter Versuch, Clip verlängern
- Themenrunden: „Nur Songs aus 2010“, „Deutschrap“, „Filmmusik“

---

## 5. Offene Fragen
- Name des Spiels 🙂
