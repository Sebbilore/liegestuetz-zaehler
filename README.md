# Liegestütz-Zähler

Zählt Liegestütze live über die Handykamera. Die Pose-Erkennung (MediaPipe Pose) läuft komplett auf dem Gerät, es wird kein Bild hochgeladen.

- **Handy liegt unter dir** (Standard): Handy flach unter Gesicht oder Brust, Display nach oben. Gezählt wird über deine Größe im Bild und die Abdunklung ganz unten.
- **Handy steht daneben**: gezählt wird über Ellbogenwinkel und Schulterhöhe.
- Tiefe Locker / Normal / Streng oder per Kalibrierung, Ton pro Wiederholung, optional Zahl ansagen, Sätze pro Tag.

Online über GitHub Pages: https://sebbilore.github.io/liegestuetz-zaehler/

## Erkennung nachjustieren (v17)
`tools/tune.js` liest die hochgeladenen Satz-Logs (Branch `logs`, nur Sätze mit „Wirklich gemacht“), sucht je Einstellung (Modus × Kamera) die Zählwerte mit dem kleinsten Fehler und schreibt `params.json` auf den Branch `logs`. Die App lädt die Datei und nutzt sie nur, wenn ≥ 5 bestätigte Sätze vorliegen und die Verbesserung in der Kreuzvalidierung klar ist. Das ist Feinjustieren von ein paar Zahlen, kein Training des Pose-Modells. Lauf lokal: `node tools/tune.js <logs-ordner> params.json`.
