import './setup';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return statSync(file).isDirectory() ? listFiles(file) : [file];
  });
}

// Das Repo und alles in `src/` und `public/` sind öffentlich.
describe('Keine internen Daten veröffentlichen', () => {
  it('enthält in public/ nur Bilder, die Dateien für GitHub Pages und den Service Worker', () => {
    const unexpected = listFiles('public').filter(
      (f) =>
        !/\.(png|svg)$/.test(f) && !/(CNAME|\.nojekyll|\.DS_Store|\/notification-sw\.js)$/.test(f),
    );
    assert.deepEqual(unexpected, []);
  });

  it('enthält im Code keine Passwort-Hashes und keine Links zu Drive-Ordnern', () => {
    const found = listFiles('src')
      .filter((f) => /\.(ts|tsx|css)$/.test(f))
      .filter((f) =>
        /sha256:[0-9a-f]{64}|drive\.google\.com\/drive\/folders\/[\w-]{15,}/.test(
          readFileSync(f, 'utf8'),
        ),
      );
    assert.deepEqual(found, []);
  });

  it('startet ohne echte Anträge, Notizen oder Links', async () => {
    const { DEFAULT_SIP_SESSION: start } = await import('../src/sip/types');
    assert.deepEqual(start.antraege, []);
    assert.equal(start.strategyNotes, '');
    assert.equal(start.driveFolderUrl, '');
  });

  it('schützt den privaten Ordner vor dem Hochladen', () => {
    assert.match(readFileSync('.gitignore', 'utf8'), /^\/privat\/$/m);
    assert.equal(existsSync('docs'), false);
  });

  it('zeigt schon vor dem Laden der App Anthrazit statt Blau', () => {
    const html = readFileSync('index.html', 'utf8');
    assert.match(html, /body \{[^}]*background-color: #232426/);
    // Hell wird gesetzt, bevor die App lädt
    assert.match(html, /data-theme='light'\] body \{[^}]*background-color: #f5f4f0/);
    assert.ok(html.indexOf('sip_theme_v1') < html.indexOf('src="/src/main.tsx"'));
    assert.doesNotMatch(html, /user-scalable=no|maximum-scale/);
    assert.doesNotMatch(html, /slate-/);
  });
});

import { normalizeRoleTabAccess } from '../src/utils/sharedSettings';
import { defaultRoleTabAccess } from '../src/types';

describe('Sichtbare Bereiche vom Server', () => {
  it('ergänzt Fehlendes und ignoriert Ungültiges', () => {
    assert.equal(normalizeRoleTabAccess(null), null);
    assert.equal(normalizeRoleTabAccess({ gast: { memes: { visible: 'ja' } } }), null);
    const result = normalizeRoleTabAccess({ gast: { memes: { visible: true, editable: true } } })!;
    assert.deepEqual(result.gast.memes, { visible: true, editable: true });
    assert.deepEqual(result.mitglied, defaultRoleTabAccess.mitglied);
  });

  it('erlaubt Bearbeiten nur, wenn der Bereich sichtbar ist', () => {
    const result = normalizeRoleTabAccess({
      mitglied: { go: { visible: false, editable: true } },
    })!;
    assert.deepEqual(result.mitglied.go, { visible: false, editable: false });
  });
});
