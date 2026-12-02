import './setup';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isGoFileName,
  parseAntragsmappeText,
  parseStrategieSubMotions,
} from '../src/sip/utils/sipAutoImporter';

const motion = (n: number, label: string) =>
  `Antrag ${n}: Titel Nummer ${n}\n${label} Person ${n}\nText zu Antrag ${n}, etwas länger.\n` +
  `Daher fordert das Vorarlberger Schüler:innenparlament:\n1. Forderung ${n}\n`;

const parse = (line: string) =>
  parseStrategieSubMotions(`--- Strategie: 1_Titel.docx ---\nTitel eins\n${line}\nText\nSA: danach`)
    .subMotions;

describe('Import', () => {
  it('verschiedene Schreibweisen von „Antragsteller“ verschlucken keinen Hauptantrag', () => {
    for (const label of [
      'Antragsteller:in:',
      'Antragsteller*in:',
      'Antragsteller*innen:',
      'Antragsteller/in:',
      'Antragsteller/-innen:',
      'Antragsteller_innen:',
      'AntragstellerIn:',
      'Antragstellende:',
      'Eingebracht von:',
      'Eingereicht von:',
    ]) {
      const text =
        motion(1, 'Antragsteller:in:') + motion(2, label) + motion(3, 'Antragsteller:in:');
      const found = parseAntragsmappeText(text).hauptAntraege;
      assert.deepEqual(
        found.map((m) => m.author),
        ['Person 1', 'Person 2', 'Person 3'],
        label,
      );
      assert.equal(found[1].cleanTitle, 'Antrag 2: Titel Nummer 2', label);
    }
  });

  it('erkennt Antragsteller-Zeilen mit Leerzeichen mitten im Wort', () => {
    for (const label of [
      'Antragsteller _in :',
      'Antragsteller _ in:',
      'Antragsste ller_in:',
      'A ntragstellerin:',
    ]) {
      const text =
        motion(1, 'Antragsteller_in:') + motion(2, label) + motion(3, 'Antragsteller_in:');
      const found = parseAntragsmappeText(text).hauptAntraege;
      assert.deepEqual(
        found.map((m) => m.author),
        ['Person 1', 'Person 2', 'Person 3'],
        label,
      );
    }
  });

  it('„Antrag:“ beginnt auch ohne Antragsteller-Zeile einen Antrag, und lange Titel bleiben ganz', () => {
    const text = [
      'Antrag:',
      'Erster Titel',
      'Antragsteller_in: Person 1',
      'Text eins ist lang genug.',
      'Antrag:',
      'Zweiter Titel',
      'Text zwei ist lang genug.',
      'Antrag:',
      'Langer Titel mit',
      'einer zweiten und',
      'einer dritten Zeile',
      'Antragsteller_in: Person 3',
      'Text drei ist lang genug.',
    ].join('\n');
    const found = parseAntragsmappeText(text).hauptAntraege;
    assert.deepEqual(
      found.map((m) => m.cleanTitle),
      [
        'Antrag 1: Erster Titel',
        'Antrag 2: Zweiter Titel',
        'Antrag 3: Langer Titel mit einer zweiten und einer dritten Zeile',
      ],
    );
    assert.equal(found[1].content, 'Text zwei ist lang genug.');
  });

  it('trennt die Geschäftsordnung ab, auch wenn ihr Titel nur ein Bild ist', () => {
    const page = (n: number, text: string) => `\n\n--- SEITE ${n} ---\n${text}\n`;
    const body =
      page(2, `2\n${motion(1, 'Antragsteller_in:')}`) +
      page(3, `3\n${motion(2, 'Antragsteller_in:')}`) +
      page(4, '4\n2. Forderung auf der zweiten Seite') +
      page(5, 'des Vorarlberger\nSchüler_innenparlaments') +
      page(6, '§ 1\n§ 2\nDelegierte 4\n(1) Regel der GO.\nGeschäftsordnung\n(2) Noch eine Regel.');
    const toc = page(1, 'Inhaltsverzeichnis:\nGESCHÄFTSORDNUNG DES PARLAMENTS ........ 5');
    for (const text of [toc + body, body]) {
      const { hauptAntraege, goExcluded } = parseAntragsmappeText(text);
      assert.equal(goExcluded, true);
      assert.equal(hauptAntraege.length, 2);
      assert.deepEqual(hauptAntraege[1].forderungspunkte, [
        'Forderung 2',
        'Forderung auf der zweiten Seite',
      ]);
      assert.doesNotMatch(JSON.stringify(hauptAntraege), /Regel|des Vorarlberger\\n/);
    }
  });

  it('erkennt ausgeschriebene und nummerierte Nebenanträge', () => {
    for (const [line, type] of [
      ['Abänderungsantrag: Text', 'AAA'],
      ['Änderungsantrag (Max): Text', 'AAA'],
      ['Erweiterungsantrag 2 zu FP 3: Text', 'EA'],
      ['Streichungsantrag FP 2: Text', 'SA'],
      ['Wortmeldung: Text', 'WM'],
      ['1. EA: Text', 'EA'],
      ['2) WM (Max): Text', 'WM'],
    ]) {
      const found = parse(line);
      assert.deepEqual(
        found.map((m) => m.type),
        [type, 'SA'],
        line,
      );
      // Der nächste Eintrag muss beim selben Hauptantrag bleiben
      assert.deepEqual(
        found.map((m) => m.targetMotionTitle),
        ['Titel eins', 'Titel eins'],
        line,
      );
    }
  });

  it('macht aus normalen Sätzen und Überschriften keine Nebenanträge', () => {
    for (const line of [
      'Wortmeldung vorbereiten wir noch',
      '1. Wortmeldungen stärken',
      '1. EA Projekte',
    ]) {
      assert.deepEqual(
        parse(line).map((m) => m.type),
        ['SA'],
        line,
      );
    }
  });

  it('erkennt GO-Dateien am Namen', () => {
    for (const name of [
      'GO.pdf',
      'SiP_GO_2026.pdf',
      'go-neu.PDF',
      'Geschäftsordnung.pdf',
      'Geschaeftsordnung SiP.pdf',
    ]) {
      assert.equal(isGoFileName(name), true, name);
    }
    for (const name of ['Logo.pdf', 'LOGO.pdf', 'Antragsmappe mit GO.pdf', 'GO.docx', 'Gold.pdf']) {
      assert.equal(isGoFileName(name), false, name);
    }
  });
});
