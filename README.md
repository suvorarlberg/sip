# SiP-App

Live-Tool für das Schüler:innenparlament der Schülerunion Vorarlberg: Anträge aufrufen, claimen,
abstimmen, Empfehlungen, Nachrichten an alle, Chats.

- App: https://sip.schuelerunion-vorarlberg.at (GitHub Pages)
- Server: PocketBase, Hooks und Migrationen in `server/`

Wie die App bedient wird und wie der Code aufgebaut ist, steht in der Anleitung für Nutzer:innen und
im Handbuch für Entwickler:innen. Beide gibt es bei der Projektleitung.

## Achtung vor dem Entwickeln

`npm run dev` verbindet sich mit dem **echten Server**. Jeder Klick landet in der laufenden Sitzung.
Getestet wird nur gegen eine lokale PocketBase (Ablauf im Handbuch, Abschnitt „Arbeiten am Code“).

## Befehle

```bash
npm install   # einmalig
npm test      # alle Tests, müssen vor jedem Commit bestehen
```

Ein Push auf `main` testet, baut und veröffentlicht die App automatisch. Server-Dateien werden von
Hand eingespielt, immer vor der App, die sie braucht.

Dieses Repository ist öffentlich: keine Passwörter, Sitzungsunterlagen oder internen Daten hinzufügen.

© Elias Mathis
