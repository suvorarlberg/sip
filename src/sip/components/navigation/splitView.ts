import { useEffect, useState } from 'react';

/**
 * Split Screen: zwei Bereiche nebeneinander. Gemerkt wird pro Gerät, was rechts offen ist und wie
 * breit die linke Seite ist. Links steht immer der Bereich aus der Reiterleiste.
 */

const KEY = 'sip_split_v1';
/** Jede Seite braucht so viel Platz, sonst gibt es nur einen Bereich */
export const MIN_PANE_WIDTH = 360;
export const DIVIDER_WIDTH = 12;
export const MIN_RATIO = 0.25;
export const MAX_RATIO = 0.75;

/** Rechts steht ein Reiter, die Auswahl („pick“) oder nichts */
export interface SplitState<T extends string> {
  right: T | 'pick' | null;
  ratio: number;
}

export function clampRatio(ratio: number, width: number): number {
  const min = Math.max(MIN_RATIO, MIN_PANE_WIDTH / Math.max(width, 1));
  const max = Math.min(MAX_RATIO, 1 - MIN_PANE_WIDTH / Math.max(width, 1));
  if (min > max) return 0.5;
  return Math.min(max, Math.max(min, Number.isFinite(ratio) ? ratio : 0.5));
}

export function canSplit(width: number): boolean {
  return width >= MIN_PANE_WIDTH * 2 + DIVIDER_WIDTH;
}

export function loadSplit<T extends string>(isValid: (tab: string) => tab is T): SplitState<T> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    const right = typeof saved?.right === 'string' && isValid(saved.right) ? saved.right : null;
    const ratio = typeof saved?.ratio === 'number' ? saved.ratio : 0.55;
    return { right, ratio: Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio)) };
  } catch {
    return { right: null, ratio: 0.55 };
  }
}

export function saveSplit<T extends string>(state: SplitState<T>): void {
  try {
    // Die Auswahl wird nicht gemerkt, nur ein echter Reiter
    const right = state.right === 'pick' ? null : state.right;
    localStorage.setItem(KEY, JSON.stringify({ right, ratio: state.ratio }));
  } catch {
    // Browser-Speicher gesperrt: gilt dann nur bis zum Neuladen
  }
}

/** Breite eines Elements, aktualisiert bei jeder Größenänderung */
export function useElementWidth(element: HTMLElement | null): number {
  const [width, setWidth] = useState(() => element?.clientWidth ?? 0);
  useEffect(() => {
    if (!element) return;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

/** Höhe der festen Kopfzeile der App, damit beide Bereiche genau darunter passen */
export function useStickyHeaderHeight(): number {
  const [height, setHeight] = useState(64);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const update = () => setHeight(header.getBoundingClientRect().height);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return height;
}
