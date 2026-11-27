import { SipAntrag } from './types';

export const REAL_SIP_STRATEGY_NOTES: string =
  '### 🎯 HOW TO SiP – Strategie & Team-Leitfaden Schülerunion\n\n' +
  '**Genereller Ablauf:**\n' +
  '• **Treffpunkt:** Pünktlich um 6:45 Uhr vor dem Landhaus für den Verpflegungsstand (Frühstück, Getränke)\n' +
  '• **Aufbau:** LSV baut ab 7:00 Uhr drinnen auf\n' +
  '• **Check-In:** 7:30 Uhr Beginn Check-In (wir teilen uns auf, wer wann mit wem in den Raum geht)\n' +
  '• **Dresscode:** Gewisser Kleidungsstil wird erwartet (muss kein Anzug sein) – *smart / business casual*\n' +
  '• **Mitbewerber:** Es gibt Mitbewerber, die versuchen, euch von den anderen Delegierten wegzuhalten -> konzentriert euch bitte auf unsere Leute!\n\n' +
  '**Während dem SiP:**\n' +
  '• **Wortmeldungen:** Bitte auf keinen Fall ablesen, am besten nur Stichworte mit nach vorne nehmen!\n' +
  '• **Auftreten:** „Man muss dem Hund mit Feuer in die Augen schauen“ -> sachlich, professionell und respektvoll bleiben.\n' +
  '• **Proaktiv sein:** Gerade wenn die Redner:innenliste eröffnet wird (Aufzeigen gilt nur mit Delegiertenkarte!).\n' +
  '• **Bildschirm-Schutz:** Niemand darf in eure Bildschirme sehen! Keine Geräte offen liegen lassen!\n' +
  '• **Zusammenhalt:** An Absprachen halten – zusammenhalten als Team Schülerunion ❤️\n' +
  '• **Antrags-Zettel:** Stapel Zettel für Anträge gleich am Morgen mitnehmen (ÄA / EA gleich vorschreiben).\n' +
  '• **Schlussminute:** @Antragsteller:innen die Minute vor der Abstimmung in Anspruch nehmen und 1 Minute darüber reden, warum der Antrag wichtig ist -> vor allem um positive Abstimmung werben!\n';

/**
 * Die 400 Vorab-Anträge liegen aus Performance-Gründen nicht mehr als 6.200 Zeilen
 * im Haupt-JavaScript-Bundle, sondern in `public/data/initialSipData.json` und werden
 * bei Bedarf asynchron nachgeladen.
 */
export const REAL_SIP_ANTRAEGE: SipAntrag[] = [];

let loadPromise: Promise<{ strategyNotes: string; antraege: SipAntrag[] }> | null = null;

export async function loadInitialSipData(): Promise<{
  strategyNotes: string;
  antraege: SipAntrag[];
}> {
  if (REAL_SIP_ANTRAEGE.length > 0) {
    return { strategyNotes: REAL_SIP_STRATEGY_NOTES, antraege: REAL_SIP_ANTRAEGE };
  }
  if (!loadPromise) {
    const baseUrl = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/';
    const url = `${baseUrl.replace(/\/$/, '')}/data/initialSipData.json`;
    loadPromise = fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (Array.isArray(data.antraege) && REAL_SIP_ANTRAEGE.length === 0) {
          REAL_SIP_ANTRAEGE.push(...data.antraege);
        }
        return {
          strategyNotes: data.strategyNotes || REAL_SIP_STRATEGY_NOTES,
          antraege: REAL_SIP_ANTRAEGE,
        };
      })
      .catch(() => ({
        strategyNotes: REAL_SIP_STRATEGY_NOTES,
        antraege: REAL_SIP_ANTRAEGE,
      }));
  }
  return loadPromise;
}
