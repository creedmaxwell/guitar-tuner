import type {
  AccidentalPref,
  AppSettings,
  InstrumentId,
  SensitivityPreset,
  TunerMode,
  Tuning,
  TuningBackupPayload,
} from '../types/tuner';
import { clampA4Hz, clampMidi, DEFAULT_A4_HZ } from './music';
import { getDefaultTuningId } from './presets';

const STORAGE_KEYS = {
  settings: 'stagetune.v1.settings',
  customTunings: 'stagetune.v1.customTunings',
  favorites: 'stagetune.v1.favorites',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  a4Hz: DEFAULT_A4_HZ,
  accidentalPref: 'auto',
  inTuneChime: true,
  sensitivity: 'normal',
  instrument: 'electric',
  mode: 'auto',
  activeTuningIds: {
    guitar: getDefaultTuningId('guitar'),
    ukulele: getDefaultTuningId('ukulele'),
  },
  geminiApiKey: '',
};

export const DEFAULT_FAVORITES: string[] = [
  'guitar-standard',
  'guitar-drop-d',
  'guitar-eb-standard',
  'ukulele-standard',
];

export interface TunerRepository {
  loadSettings(): AppSettings;
  saveSettings(settings: AppSettings): void;
  loadCustomTunings(): Tuning[];
  saveCustomTunings(tunings: Tuning[]): void;
  loadFavorites(): string[];
  saveFavorites(favoriteIds: string[]): void;
  exportBackup(): TuningBackupPayload;
  importBackup(rawJson: string): TuningBackupPayload;
}

function isInstrumentId(v: unknown): v is InstrumentId {
  return v === 'electric' || v === 'acoustic' || v === 'ukulele';
}

function isTunerMode(v: unknown): v is TunerMode {
  return v === 'auto' || v === 'manual' || v === 'chromatic';
}

function isAccidentalPref(v: unknown): v is AccidentalPref {
  return v === 'auto' || v === 'sharp' || v === 'flat';
}

function isSensitivityPreset(v: unknown): v is SensitivityPreset {
  return v === 'quiet' || v === 'normal' || v === 'noisy';
}

export function sanitizeSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const activeIds =
    obj.activeTuningIds && typeof obj.activeTuningIds === 'object'
      ? (obj.activeTuningIds as Record<string, unknown>)
      : {};

  return {
    a4Hz: typeof obj.a4Hz === 'number' && Number.isFinite(obj.a4Hz) ? clampA4Hz(obj.a4Hz) : DEFAULT_SETTINGS.a4Hz,
    accidentalPref: isAccidentalPref(obj.accidentalPref) ? obj.accidentalPref : DEFAULT_SETTINGS.accidentalPref,
    inTuneChime: typeof obj.inTuneChime === 'boolean' ? obj.inTuneChime : DEFAULT_SETTINGS.inTuneChime,
    sensitivity: isSensitivityPreset(obj.sensitivity) ? obj.sensitivity : DEFAULT_SETTINGS.sensitivity,
    instrument: isInstrumentId(obj.instrument) ? obj.instrument : DEFAULT_SETTINGS.instrument,
    mode: isTunerMode(obj.mode) ? obj.mode : DEFAULT_SETTINGS.mode,
    activeTuningIds: {
      guitar: typeof activeIds.guitar === 'string' && activeIds.guitar ? activeIds.guitar : DEFAULT_SETTINGS.activeTuningIds.guitar,
      ukulele: typeof activeIds.ukulele === 'string' && activeIds.ukulele ? activeIds.ukulele : DEFAULT_SETTINGS.activeTuningIds.ukulele,
    },
    geminiApiKey:
      typeof obj.geminiApiKey === 'string'
        ? obj.geminiApiKey.trim().slice(0, 240)
        : DEFAULT_SETTINGS.geminiApiKey,
  };
}

export function sanitizeTuning(raw: unknown): Tuning | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  if (typeof obj.name !== 'string' || !obj.name.trim()) return null;
  if (obj.instrumentGroup !== 'guitar' && obj.instrumentGroup !== 'ukulele') return null;
  if (!Array.isArray(obj.strings)) return null;

  const expectedCount = obj.instrumentGroup === 'guitar' ? 6 : 4;
  if (obj.strings.length !== expectedCount) return null;

  const strings = obj.strings.map((entry, idx) => {
    const s = entry as Record<string, unknown>;
    const midi = typeof s?.midi === 'number' && Number.isFinite(s.midi) ? clampMidi(s.midi) : null;
    if (midi === null) return null;
    const pref =
      s.preferredAccidental === 'sharp' || s.preferredAccidental === 'flat'
        ? s.preferredAccidental
        : undefined;
    return {
      stringNumber: expectedCount - idx,
      midi,
      ...(pref ? { preferredAccidental: pref } : {}),
    };
  });

  if (strings.some((s) => s === null)) return null;

  return {
    id: obj.id.trim(),
    name: obj.name.trim().slice(0, 64),
    instrumentGroup: obj.instrumentGroup,
    category: 'custom',
    source: obj.source === 'gemini' || obj.source === 'ultimate-api' ? 'gemini' : 'custom',
    strings: strings as Tuning['strings'],
    preferredAccidental:
      obj.preferredAccidental === 'flat' ? 'flat' : 'sharp',
    description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 140) : undefined,
    artist: typeof obj.artist === 'string' && obj.artist.trim() ? obj.artist.trim().slice(0, 80) : undefined,
    songTitle: typeof obj.songTitle === 'string' && obj.songTitle.trim() ? obj.songTitle.trim().slice(0, 80) : undefined,
    capo: typeof obj.capo === 'number' && Number.isInteger(obj.capo) && obj.capo >= 0 && obj.capo <= 12 ? obj.capo : undefined,
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  };
}

function safeReadJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota/private-mode storage write failures gracefully
  }
}

export class LocalStorageTunerRepository implements TunerRepository {
  loadSettings(): AppSettings {
    return sanitizeSettings(safeReadJson(STORAGE_KEYS.settings));
  }

  saveSettings(settings: AppSettings): void {
    safeWriteJson(STORAGE_KEYS.settings, sanitizeSettings(settings));
  }

  loadCustomTunings(): Tuning[] {
    const raw = safeReadJson(STORAGE_KEYS.customTunings);
    if (!Array.isArray(raw)) return [];
    return raw.map(sanitizeTuning).filter((t): t is Tuning => t !== null);
  }

  saveCustomTunings(tunings: Tuning[]): void {
    const clean = tunings.map(sanitizeTuning).filter((t): t is Tuning => t !== null);
    safeWriteJson(STORAGE_KEYS.customTunings, clean);
  }

  loadFavorites(): string[] {
    const raw = safeReadJson(STORAGE_KEYS.favorites);
    if (!Array.isArray(raw)) return [...DEFAULT_FAVORITES];
    return Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)));
  }

  saveFavorites(favoriteIds: string[]): void {
    const clean = Array.from(new Set(favoriteIds.filter((id) => typeof id === 'string' && id.trim().length > 0)));
    safeWriteJson(STORAGE_KEYS.favorites, clean);
  }

  exportBackup(): TuningBackupPayload {
    const settings = this.loadSettings();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      // Never write secret API keys into portable backup JSON files
      settings: { ...settings, geminiApiKey: '' },
      favoriteIds: this.loadFavorites(),
      customTunings: this.loadCustomTunings(),
    };
  }

  importBackup(rawJson: string): TuningBackupPayload {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('Invalid JSON file. Please choose a valid StageTune backup.');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Backup file format is not recognized.');
    }

    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) {
      throw new Error(`Unsupported backup version: ${String(obj.version ?? 'unknown')}.`);
    }

    const existingSettings = this.loadSettings();
    const restoredSettings = sanitizeSettings(obj.settings);
    const settings: AppSettings = {
      ...restoredSettings,
      geminiApiKey: restoredSettings.geminiApiKey || existingSettings.geminiApiKey,
    };
    const favoriteIds = Array.isArray(obj.favoriteIds)
      ? Array.from(new Set(obj.favoriteIds.filter((id): id is string => typeof id === 'string' && id.length > 0)))
      : this.loadFavorites();
    const customTunings = Array.isArray(obj.customTunings)
      ? obj.customTunings.map(sanitizeTuning).filter((t): t is Tuning => t !== null)
      : [];

    this.saveSettings(settings);
    this.saveFavorites(favoriteIds);
    this.saveCustomTunings(customTunings);

    return {
      version: 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      settings,
      favoriteIds,
      customTunings,
    };
  }
}

export const tunerRepository: TunerRepository = new LocalStorageTunerRepository();
