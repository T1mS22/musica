# Plan: Gemeinsam-Modus, Statistik, TV-Modus

Stand: 22.12.2026 – Entwurf, noch nichts davon gebaut. Reihenfolge wie unten; jeder Teil wird einzeln fertig, getestet und committet.

## 1. Spielmodus „Gemeinsam“

Alle bauen an **einem** Zeitstrahl und versuchen, möglichst viele Karten zu schaffen.

**Regeln**
- Dritter Spielmodus in der Lobby neben Quiz und Zeitstrahl, auch allein spielbar.
- **Reihum legt eine Person.** Alle anderen sehen live, wo die Karte gerade liegt, und können im Discord mitreden. Ist die Person nicht verbunden, ist die nächste dran.
- **Titel und Interpret** dürfen alle eintippen. Liegt die Karte richtig und hat mindestens eine Person beides richtig, gibt es +1 ⭐ für das Team.
- **Joker:** kostet 2 ⭐ aus dem Teamtopf, die Karte bleibt auch falsch gelegt liegen und kostet kein Leben. Einsetzen darf ihn, wer gerade legt.
- **Leben:** 1, 3 (Standard), 5 oder ∞. Eine falsche oder nicht gelegte Karte kostet ein Leben. Bei 0 ist Schluss.
- Kein Kartenziel. Der Host kann jederzeit „Spiel beenden“.
- **Highscore:** Zahl der Karten am Ende, getrennt nach Leben und Schwierigkeit. Mit ∞ Leben zählt das Spiel nicht, sonst wäre der Rekord nur eine Frage der Geduld.

**Technik**
- Gemeinsamer Zeitstrahl, ⭐, Leben und aktive Person im Raum; Zwischenposition der Karte als eigene, leichte Nachricht.
- Songs werden im Hintergrund nachgeladen, ohne Wiederholungen. Bisher stehen höchstens 36 Runden vorab fest. Sind alle Songs der Auswahl gespielt, endet das Spiel („alles geschafft“).
- Ab 13 Karten passt der Zeitstrahl nicht mehr lesbar in eine Zeile: Dann läuft er bewusst in gleich breiten Spalten über mehrere Zeilen.

## 2. Statistik und Spielverlauf

**Gruppe statt Konto**
- Kein Login. Der Host legt einmal eine **Gruppe** an und bekommt einen geheimen Link. Spiele in Räumen mit dieser Gruppe werden gespeichert, ohne Gruppe wird nichts gespeichert.
- Die Seite ist öffentlich, deshalb sieht man Statistiken nur mit dem Gruppenlink.
- Personen werden in der Gruppe am **Namen** erkannt (Groß-/Kleinschreibung egal), das klappt auch auf einem anderen Gerät. Wer sich anders nennt, zählt als neue Person; zwei Namen lassen sich zusammenlegen.

**Was man sieht**
- **Rekorde:** Gemeinsam-Highscores, höchste Quiz-Punktzahl, längste Serie, schnellste richtige Antwort.
- **Pro Person:** Spiele, Siege, Trefferquote, Quote nach Jahrzehnt und Kategorie („kennt sich am besten aus mit …“).
- **Verlauf:** alle Spiele mit Datum, Modus und Ergebnis; aufgeklappt jede Runde mit Song und wer richtig lag. Einzelne Spiele löschbar.

**Technik**
- Eigenes Durable Object mit SQLite je Gruppe. Das nutzt den vorhandenen Worker: kein neuer Dienst, keine DNS-Änderung. Vor dem Deploy werden die Limits des aktuellen Cloudflare-Tarifs geprüft.
- Jede Runde merkt sich zusätzlich, aus welcher Kategorie der Song kam.
- Gespeichert wird am Spielende. Spiele von früher lassen sich nicht nachtragen.

## 3. TV-Modus

**Ablauf**
- Fernseher oder Laptop öffnet `/tv`, zeigt Raumcode und **QR-Code**. Die Handys treten darüber bei.
- Der große Bildschirm spielt die Musik und zeigt Frage, Zeit, Antworten, Auflösung und Stand. Er spielt nicht mit.
- Handys sind stumm und zeigen nur die Bedienung: Antwortfelder, Zeitstrahl oder Buzzer.
- Funktioniert mit Quiz, Zeitstrahl und Gemeinsam.
- Bricht die Verbindung des Bildschirms ab, läuft das Spiel weiter; er kann sich neu verbinden.

**Buzzer** (Einstellung im Quiz, auch ohne TV nutzbar)
- Wer zuerst drückt, stoppt die Musik und hat 8 Sekunden für die Antwort.
- Antwort über die vier Felder, als Freitext oder **mündlich** (der Host tippt „richtig“ oder „falsch“).
- Falsch: Die Person ist für die Runde raus, die Musik läuft weiter, die anderen dürfen buzzern.
- Fairness: Der Server vergleicht die Drückzeiten innerhalb eines kurzen Fensters, damit nicht das schnellere WLAN gewinnt.

**Technik**
- Neue Rolle „Bildschirm“ in der Raumverbindung, eigene große Ansichten.
- QR-Code wird lokal erzeugt (eine kleine Bibliothek), kein externer Dienst.

## Tests

Je Teil: Unit-Tests für die Regeln, Bot-Spiele gegen den Dev-Server und Sichtprüfung auf Desktop und Handy. Den TV-Modus sollte man vor Ort mit echten Handys ausprobieren, Ton und Buzzer-Gefühl lassen sich nicht simulieren.
