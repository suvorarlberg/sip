import './setup';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { crc32, createZip } from '../src/sip/utils/export/zip';
import { createDocx, para } from '../src/sip/utils/export/docx';
import {
  admittedMains,
  motionBlocks,
  protocolBlocks,
  resultLabel,
} from '../src/sip/utils/export/protocolDocs';
import { fileSafe, mergeLogs, sessionDocuments } from '../src/sip/utils/export/sessionExport';
import type { SipAntrag, SipSession } from '../src/sip/types';

/** Liest die Dateien aus einem ZIP ohne Kompression */
function readZip(data: Uint8Array): Map<string, string> {
  const files = new Map<string, string>();
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let pos = 0;
  while (view.getUint32(pos, true) === 0x04034b50) {
    const size = view.getUint32(pos + 18, true);
    const nameLength = view.getUint16(pos + 26, true);
    const name = new TextDecoder().decode(data.subarray(pos + 30, pos + 30 + nameLength));
    const body = data.subarray(pos + 30 + nameLength, pos + 30 + nameLength + size);
    assert.equal(crc32(body), view.getUint32(pos + 14, true), `Prüfsumme von ${name}`);
    files.set(name, new TextDecoder().decode(body));
    pos += 30 + nameLength + size;
  }
  return files;
}

const hasUnzip = spawnSync('unzip', ['-v']).status === 0;

function unzipTest(data: Uint8Array): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'sip-zip-'));
  try {
    const file = path.join(dir, 'test.zip');
    writeFileSync(file, data);
    const r = spawnSync('unzip', ['-t', file], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return r.stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const iso = '2026-12-02T10:00:00.000Z';
function motion(id: string, extra: Partial<SipAntrag>): SipAntrag {
  return {
    id,
    type: 'HAUPTANTRAG',
    title: id,
    content: '',
    author: 'Org',
    isPreFab: true,
    status: 'approved',
    createdAt: iso,
    ...extra,
  } as SipAntrag;
}

const session: SipSession = {
  id: 'session_1',
  title: '3. SiP 2026',
  sessionDate: '2026-12-02',
  driveFolderUrl: '',
  strategyNotes: 'GEHEIM-Strategie',
  activeAntragId: null,
  voteRecommendation: { type: 'KEINE', note: '', updatedAt: iso, updatedBy: 'x' },
  antraege: [
    motion('a2', {
      title: 'Trinkbrunnen',
      orderIndex: 2,
      plenumResult: 'ABGELEHNT',
      plenumResultAt: iso,
    }),
    motion('a1', {
      title: 'Mehr Sitzbänke',
      orderIndex: 1,
      rede: 'Erster Absatz.\n\nZweiter & letzter <Absatz>.',
      forderungspunkte: ['Fünf Bänke', 'Mitbestimmung'],
      plenumResult: 'ANGENOMMEN',
      plenumResultAt: iso,
      claimedBy: 'Mia',
      adminNotes: 'GEHEIM-Anmerkung',
      strategyVoteType: 'JA',
    }),
    motion('a3', { title: 'Ohne Aufruf', orderIndex: 3, notCalled: true }),
    motion('n1', {
      type: 'AAA',
      title: 'Acht statt fünf',
      parentAntragId: 'a1',
      content: '„fünf“ durch „acht“ ersetzen',
      begruendung: 'Mehr Platz für alle.',
      lineOrParagraph: 'Zeile 3',
      plenumResult: 'ANGENOMMEN',
      isPreFab: false,
    }),
    motion('n2', {
      type: 'EA',
      title: 'Nicht zugelassen',
      parentAntragId: 'a1',
      content: 'GEHEIM-abgelehnt',
      status: 'rejected',
      isPreFab: false,
    }),
    motion('w1', {
      type: 'WM',
      title: 'Frage zur Finanzierung',
      parentAntragId: 'a1',
      content: 'Wer zahlt?',
    }),
    motion('g1', {
      type: 'ENDE_DEBATTE',
      title: 'Ende der Debatte',
      isPreFab: false,
      plenumResult: 'ANGENOMMEN',
    }),
  ],
  memes: [],
  activityLog: [
    {
      id: 'l2',
      timestamp: '2026-12-02T10:05:00.000Z',
      performedBy: 'Gustav',
      action: 'ANTRAG_CLAIMED',
      details: 'Gustav übernimmt die Rede',
    },
  ],
  updatedAt: iso,
};

function textOf(blocks: ReturnType<typeof protocolBlocks>): string {
  return JSON.stringify(blocks);
}

describe('ZIP', () => {
  it('rechnet die richtige Prüfsumme', () => {
    assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  });

  it('packt Dateien mit Umlauten im Namen', () => {
    const zip = createZip([
      { name: 'Anträge.txt', data: 'Grüße' },
      { name: 'Dateien/leer.bin', data: new Uint8Array([0, 1, 2, 255]) },
    ]);
    const files = readZip(zip);
    assert.equal(files.get('Anträge.txt'), 'Grüße');
    assert.equal(files.size, 2);
    if (hasUnzip) assert.match(unzipTest(zip), /No errors detected/);
  });
});

describe('Word-Datei', () => {
  it('ist ein gültiges Paket mit Text, Sonderzeichen und Zeilenumbrüchen', () => {
    const doc = createDocx(
      [{ kind: 'title', text: 'Protokoll' }, para('A & B < C\nneue Zeile\u0007')],
      {
        footer: 'SiP',
      },
    );
    const files = readZip(doc);
    for (const name of [
      '[Content_Types].xml',
      '_rels/.rels',
      'word/document.xml',
      'word/styles.xml',
      'word/footer1.xml',
    ]) {
      assert.ok(files.has(name), name);
    }
    const xml = files.get('word/document.xml')!;
    assert.match(xml, /A &amp; B &lt; C<\/w:t><w:br\/><w:t xml:space="preserve">neue Zeile<\/w:t>/);
    assert.doesNotMatch(xml, /\u0007/);
    if (hasUnzip) unzipTest(doc);
  });
});

describe('Protokoll', () => {
  const official = textOf(protocolBlocks(session, false, [], { sessionDate: session.sessionDate }));
  const internal = textOf(
    protocolBlocks(session, true, session.activityLog, { sessionDate: session.sessionDate }),
  );

  it('nennt Ergebnisse, Datum, Begründungen und die Reihenfolge der Anträge', () => {
    assert.equal(resultLabel(session.antraege[0]), 'abgelehnt');
    assert.equal(resultLabel(session.antraege[2]), 'nicht aufgerufen');
    assert.match(official, /Datum der Sitzung: [^"]*2026/);
    assert.match(
      official,
      /\["1","Mehr Sitzbänke","angenommen"\],\["2","Trinkbrunnen","abgelehnt"\],\["3","Ohne Aufruf","nicht aufgerufen"\]/,
    );
    assert.match(official, /Mehr Platz für alle/);
    assert.match(official, /Fünf Bänke/);
    assert.match(official, /Ende der Debatte/);
    // Hauptanträge: 3, angenommen 1, abgelehnt 1, ohne Ergebnis 1
    assert.match(official, /\["Hauptanträge","3","1","1","1"\]/);
  });

  it('lässt Internes im offiziellen Protokoll weg', () => {
    assert.doesNotMatch(official, /GEHEIM|Mia|Gustav|Empfehlung der Strategie/);
  });

  it('zeigt im internen Protokoll Reden, Strategie, nicht zugelassene Anträge und den Ablauf', () => {
    for (const text of [
      'GEHEIM-Strategie',
      'GEHEIM-Anmerkung',
      'GEHEIM-abgelehnt',
      'nicht zugelassen',
      'Mia',
      'Gustav übernimmt die Rede',
      'Empfehlung der Strategie',
    ]) {
      assert.ok(internal.includes(text), text);
    }
  });

  it('hat in den Anträgen nur Zugelassenes, mit Text und Begründung', () => {
    const text = admittedMains(session)
      .map((m, i) => textOf(motionBlocks(session, m, i + 1, { sessionDate: session.sessionDate })))
      .join('');
    assert.match(text, /Zweiter & letzter <Absatz>/);
    assert.match(text, /Mehr Platz für alle/);
    assert.doesNotMatch(text, /GEHEIM/);
  });

  it('erzeugt die Protokolle und jeden Antrag als eigene Datei mit seinem Titel', () => {
    const twin = {
      ...session,
      antraege: [...session.antraege, motion('a4', { title: 'Mehr Sitzbänke', orderIndex: 4 })],
    };
    const entries = sessionDocuments(twin, session.sessionDate);
    assert.deepEqual(
      entries.map((e) => e.name),
      [
        'Protokoll.docx',
        'Protokoll intern.docx',
        'Anträge/Mehr Sitzbänke.docx',
        'Anträge/Trinkbrunnen.docx',
        'Anträge/Ohne Aufruf.docx',
        'Anträge/Mehr Sitzbänke (2).docx',
      ],
    );
    entries.forEach((e) => readZip(e.data as Uint8Array));
  });

  it('führt den Ablauf vom Server und aus der Sitzung zusammen', () => {
    const a = {
      id: 'x',
      timestamp: '2026-01-01T10:00:00Z',
      performedBy: 'A',
      action: 'NOTE_UPDATED' as const,
      details: '1',
    };
    const b = { ...a, id: 'y', timestamp: '2026-01-01T11:00:00Z' };
    assert.deepEqual(
      mergeLogs([a], [b, a]).map((e) => e.id),
      ['y', 'x'],
    );
  });

  it('macht sichere Dateinamen', () => {
    assert.equal(fileSafe('3. SiP: Wien/Graz?'), '3. SiP Wien Graz');
    assert.equal(fileSafe('   '), 'Sitzung');
  });
});

describe('Ablauf auf dem Server', () => {
  const module = { exports: {} as any };
  new Function('module', readFileSync('server/pb_hooks/sip_activity_lib.js', 'utf8'))(module);
  const lib = module.exports;

  it('liest Einträge aus der Sitzung und aus dem Live-Stand', () => {
    const live = lib.entriesOf({
      sessionId: 's1',
      activityLog: [
        { id: 'a', timestamp: iso, performedBy: 'Mia', action: 'ANTRAG_CLAIMED', details: 'x' },
        { id: '', timestamp: iso },
        null,
      ],
    });
    assert.equal(live.sessionId, 's1');
    assert.equal(live.entries.length, 1);
    assert.equal(live.entries[0].performedBy, 'Mia');
    assert.equal(lib.entriesOf({ id: 's2', activityLog: [] }).sessionId, 's2');
    assert.equal(lib.entriesOf(null).entries.length, 0);
  });

  it('prüft Sitzungsnummern', () => {
    assert.equal(lib.isSessionId('session_1796'), true);
    assert.equal(lib.isSessionId("x' || 1=1"), false);
    assert.equal(lib.isSessionId(''), false);
  });
});
