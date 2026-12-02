import { useSyncExternalStore } from 'react';

/** UI text scale in percent, persisted locally and applied through the `--ui-font-size` CSS variable. */
export const FONT_SCALE_MIN = 85;
export const FONT_SCALE_MAX = 130;
export const FONT_SCALE_DEFAULT = 100;
const FONT_SCALE_STEP = 5;
const BASE_FONT_PX = 14.25;
const STORAGE_KEY = 'heterarchy.ui.fontScale';

const listeners = new Set<() => void>();

/** Clamps to the supported range and snaps to the step grid so stepping never lands off-grid. */
function clampScale(value: number): number {
  const snapped = Math.round(value / FONT_SCALE_STEP) * FONT_SCALE_STEP;
  return Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, snapped));
}

function readStoredScale(): number {
  try {
    const parsed = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(parsed) && parsed > 0 ? clampScale(parsed) : FONT_SCALE_DEFAULT;
  } catch {
    return FONT_SCALE_DEFAULT;
  }
}

function applyScale(value: number): void {
  if (typeof document === 'undefined') return;
  const px = ((BASE_FONT_PX * value) / 100).toFixed(2);
  document.documentElement.style.setProperty('--ui-font-size', `${px}px`);
}

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

let currentScale = readStoredScale();
applyScale(currentScale);

export function setFontScale(value: number): void {
  const next = clampScale(value);
  if (next === currentScale) return;
  currentScale = next;
  applyScale(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // Storage can be unavailable (private mode); the scale still applies for this session.
  }
  notifyListeners();
}

// Other windows of the app share localStorage; follow their changes so every window stays in sync.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    const next = readStoredScale();
    if (next === currentScale) return;
    currentScale = next;
    applyScale(next);
    notifyListeners();
  });
}

export function stepFontScale(direction: 1 | -1): void {
  setFontScale(currentScale + direction * FONT_SCALE_STEP);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFontScale(): number {
  return useSyncExternalStore(subscribe, () => currentScale);
}
