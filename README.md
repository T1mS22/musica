# SongQuiz

Ein kleines Song-Quiz im Browser: Ein 30-Sekunden-Ausschnitt läuft bei allen gleichzeitig,
wer schneller den richtigen Interpreten oder Titel erkennt, bekommt mehr Punkte.
Jeder spielt auf seinem eigenen Gerät, z. B. nebenbei im Discord-Sprachkanal.
Im Modus **Zeitstrahl** ordnet jeder die Songs stattdessen nach Erscheinungsjahr in seinen
eigenen Zeitstrahl ein, im Modus **Gemeinsam** bauen alle an einem. Unter `/tv` wird ein Fernseher zum
gemeinsamen Bildschirm mit den Handys als Controller.

Konzept, Entscheidungen und Fahrplan: [docs/KONZEPT.md](docs/KONZEPT.md)

## Lokal starten

```bash
npm install
npm run dev
```

Dann <http://localhost:5173> öffnen. Zum Testen mit zwei Spielern einfach einen zweiten Tab
mit dem Raumlink öffnen (jeder Tab ist ein eigener Spieler).

## Befehle

| Befehl | Was passiert |
|---|---|
| `npm run dev` | Frontend und Spielserver lokal (Vite + workerd) |
| `npm test` | Unit-Tests (Punkte, Textabgleich, Fragenlogik) |
| `npm run check` | Typprüfung für Svelte-App und Worker |
| `npm run build` | Produktions-Build nach `.cloudflare/output` |
| `npm run deploy` | Build und Veröffentlichung auf Cloudflare (`cf deploy`, braucht Login) |
| `node scripts/build-years.ts` | Erscheinungsjahre der Kategorien neu von MusicBrainz holen (dauert, setzt nach Abbruch fort) |

## Aufbau

```
src/
  client/   Svelte-5-App (Start, Lobby, Runde, Auflösung, Endstand)
  worker/   Cloudflare Worker: Deezer-Proxy (/api) Spielraum (Durable Object "Room") und
            gespeicherte Spiele einer Gruppe (Durable Object "Group", SQLite)
  shared/   Nachrichtenformate, Punkteberechnung, Textabgleich, Zeitstrahl-Regeln
scripts/    build-years.ts: Jahrestabelle src/worker/years.json für den Zeitstrahl
cloudflare.config.ts   Worker-Konfiguration (Assets, Durable Objects)
```

- Musik: öffentliche Deezer-API (30-Sekunden-Vorschauen, kein API-Key).
- Erscheinungsjahre: MusicBrainz (über die ISRC), weil Deezer oft das Datum einer späteren
  Compilation oder eines Remasters liefert.
- Jeder Spielraum ist ein Durable Object, das per WebSocket (PartyServer/PartySocket) mit den
  Browsern spricht. Der Server wählt die Songs aus, kennt die richtigen Antworten und
  berechnet die Punkte. Die Browser spielen den Clip lokal und zeitgleich ab
  (Uhrzeitabgleich per Ping).
