# ATC-Calibrate

Web-Bluetooth-Seite (Nachbau der Messfunktionen von pvvx `TelinkMiFlasher.html`), die Thermometer mit
pvvx-Custom-Firmware (`ATC_*`) angleicht:

1. **Runde 1:** verbindet nacheinander mit allen ATC_*-Geräten, liest Temperatur/Luftfeuchte, bildet den Durchschnitt.
2. **Runde 2:** verbindet erneut und setzt je Gerät den Offset so, dass es den Durchschnitt anzeigt (mit Read-back).
3. **Prüfen:** liest nochmals aus und zeigt die Spreizung.

## Benutzen
Web Bluetooth braucht Chrome/Edge (Android ok, iOS nicht) und `https` oder `localhost`:

    python -m http.server 8000     # dann http://localhost:8000

Auf dem Handy am einfachsten über GitHub Pages (HTTPS).
Einstellbar: Verbindungsversuche, Verbindungs-/Antwort-Timeout, Pause zwischen Versuchen, Messungen pro Gerät.

## Optionen für viele Geräte (alle einzeln ein-/ausschaltbar)
- **Messzeit & Warnung:** Messzeit pro Gerät, Messzeitraum von Runde 1, Warnung ab X Minuten (Standard 5).
- **Drift-Korrektur:** Das erste Gerät wird am Ende von Runde 1 nochmals gelesen; aus der Änderung wird die Drift berechnet und alle Werte werden auf den Zeitpunkt der ersten Messung umgerechnet. Die Werte sind bis zu einem Mess-Intervall alt, das begrenzt die Genauigkeit.
- **Kalibriermodus:** Vor Runde 1 werden Advertising- und Mess-Intervall heruntergesetzt (Standard 1 s / ×2). Die Originalwerte werden im Browser (localStorage) gespeichert; **„Originalwerte wiederherstellen“** schreibt sie zurück. Ändert die Config der Thermometer und kostet Batterie, solange aktiv.
- **Intervalle für alle Geräte setzen:** Ein Button schreibt Advertising-Intervall (ms) und Mess-Intervall (× Advertising) einheitlich in alle Geräte der Liste (Standard 5000 ms / ×25, in der Anzeige änderbar). Gespeicherte Originale des Kalibriermodus werden dabei verworfen.
- Abfrage-Kommandos werden bei ausbleibender Antwort in derselben Verbindung wiederholt (bei den Geräten wurde das erste Kommando nach dem Verbinden mehrfach ignoriert).

## Protokoll (aus dem Original-Flasher)
Service `0x1f10`, Characteristic `0x1f1f`: `0x55` Config, `0x33` Messwerte,
`0x25` Sensor-Config (`temp_z`/`humi_z`, 0,01-Einheiten).
Offset: Firmware < 0x47 im `0x55`-Block (int8, 0,1-Schritte, max ±12,7), ab 0x47 über `0x25`.

## Tests
    node tests/sim.js          # simulierte Geräte, beide Firmware-Zweige
    node tests/sim-flaky.js    # zusätzlich: Verbindungsfehler und ausbleibende Antworten
    node tests/sim-abort.js    # Abbrechen-Button bei hängender Verbindung
    node tests/sim-resend.js   # Gerät ignoriert das erste Mess-Kommando: wird in derselben Verbindung wiederholt
    node tests/sim-copy.js     # Button „Log kopieren“ (simulierte Zwischenablage)
    node tests/sim-adv.js      # Verbinden erst nach Werbepaket; Fallback wenn der Browser es nicht erlaubt
    node tests/sim-drift.js    # Drift-Korrektur über Referenz-Gerät (virtuelle Uhr, driftende Umgebung)
    node tests/sim-fast.js     # Kalibriermodus: Intervalle setzen, Originale speichern, wiederherstellen
    node tests/sim-r2once.js   # Runde 2 wirkt nur einmal pro Runde 1 (kein doppeltes Aufaddieren)
    node tests/sim-setall.js   # Button „Intervalle für alle Geräte setzen“
    node tests/sim-nocfg.js    # Gerät antwortet nie auf 0x55: Messwerte gehen, Offsets werden nicht geschrieben

**Stand:** nur mit simulierten Geräten getestet, **nicht mit echter Hardware**.
Der `0x25`-Zweig (Firmware ab 0x47) ist nur aus dem Quelltext des Original-Flashers abgeleitet.
