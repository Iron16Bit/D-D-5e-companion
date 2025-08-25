import * as FileSystem from 'expo-file-system';

// When running on web, documentDirectory/cacheDirectory can be undefined. We fallback to localStorage.
const hasLocalStorage = () => {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch { return false; }
};

export type ClassLevel = { name: string; level: number; subclass?: string };
export type Character = {
  id: string; // uuid
  name: string;
  // Legacy single-class summary (kept for backward compatibility & quick display)
  class: string;
  level: number; // total level
  // New multi-class structure
  classes: ClassLevel[];
  // Known spells (array of spell keys name|source)
  knownSpells?: string[];
  // Ability scores keyed by abbreviation (STR, DEX, CON, INT, WIS, CHA)
  abilityScores?: Record<string, number>;
  // Persistent combat state
  currentHP?: number; // if absent, compute on load
  deathSaveSuccesses?: number;
  deathSaveFailures?: number;
  // Hit dice usage per class name (number of dice spent)
  hitDiceUsed?: Record<string, number>; // key: class name, value: dice spent
  // Spell slot usage per spell level (1-9). Value = slots consumed.
  spellSlotsUsed?: Record<string, number>;
  createdAt: string;
  updatedAt: string;
};

const FILE_NAME = 'characters.json';
const BASE_DIR = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? null;
const USE_FALLBACK = !BASE_DIR && hasLocalStorage();
const fileUri = (BASE_DIR ? BASE_DIR : '') + FILE_NAME;

async function ensureFile(): Promise<void> {
  if (USE_FALLBACK) {
    const existing = window.localStorage.getItem('characters');
    if (!existing) window.localStorage.setItem('characters', '[]');
    return;
  }
  if (!BASE_DIR) {
    // Neither filesystem nor localStorage available
    throw new Error('No writable directory available for character storage');
  }
  try {
    const info = await FileSystem.getInfoAsync(fileUri);
    if (!info.exists) {
      await FileSystem.writeAsStringAsync(fileUri, JSON.stringify([]));
    }
  } catch (e) {
    console.warn('ensureFile error', e);
    throw e;
  }
}

function migrate(raw: any): Character | null {
  if (!raw || typeof raw !== 'object') return null;
  // If already new format
  if (Array.isArray(raw.classes)) {
    const total = raw.classes.reduce((s: number, c: any) => s + (c?.level || 0), 0);
    const abilityScores: Record<string, number> | undefined = raw.abilityScores && typeof raw.abilityScores === 'object'
      ? Object.fromEntries(Object.entries(raw.abilityScores).map(([k,v]) => [k.toUpperCase(), Math.max(0, Number(v) || 0)]))
      : undefined;
    const migrated: Character = {
      id: String(raw.id),
      name: String(raw.name),
      class: raw.classes[0]?.name || String(raw.class || 'Unknown'),
      level: total || Number(raw.level) || 1,
      classes: raw.classes.map((c: any) => ({ name: String(c.name), level: Number(c.level) || 1, subclass: c.subclass ? String(c.subclass) : undefined })),
  knownSpells: Array.isArray(raw.knownSpells) ? raw.knownSpells.map((k:string)=>String(k)) : [],
      abilityScores,
      currentHP: typeof raw.currentHP === 'number' ? raw.currentHP : undefined,
      deathSaveSuccesses: typeof raw.deathSaveSuccesses === 'number' ? raw.deathSaveSuccesses : 0,
      deathSaveFailures: typeof raw.deathSaveFailures === 'number' ? raw.deathSaveFailures : 0,
      hitDiceUsed: raw.hitDiceUsed && typeof raw.hitDiceUsed === 'object' ? raw.hitDiceUsed : {},
  spellSlotsUsed: raw.spellSlotsUsed && typeof raw.spellSlotsUsed === 'object' ? raw.spellSlotsUsed : {},
      createdAt: raw.createdAt || new Date().toISOString(),
      updatedAt: raw.updatedAt || new Date().toISOString(),
    };
    return migrated;
  }
  // Legacy format with single class/level
  const legacyClass = String(raw.class || 'Adventurer');
  const legacyLevel = Number(raw.level) || 1;
  const abilityScores: Record<string, number> | undefined = raw.abilityScores && typeof raw.abilityScores === 'object'
    ? Object.fromEntries(Object.entries(raw.abilityScores).map(([k,v]) => [k.toUpperCase(), Math.max(0, Number(v) || 0)]))
    : undefined;
  const migrated: Character = {
    id: String(raw.id),
    name: String(raw.name || 'Unnamed'),
    class: legacyClass,
    level: legacyLevel,
    classes: [{ name: legacyClass, level: legacyLevel }],
  knownSpells: Array.isArray(raw.knownSpells) ? raw.knownSpells.map((k:string)=>String(k)) : [],
    abilityScores,
    currentHP: typeof raw.currentHP === 'number' ? raw.currentHP : undefined,
    deathSaveSuccesses: typeof raw.deathSaveSuccesses === 'number' ? raw.deathSaveSuccesses : 0,
    deathSaveFailures: typeof raw.deathSaveFailures === 'number' ? raw.deathSaveFailures : 0,
    hitDiceUsed: raw.hitDiceUsed && typeof raw.hitDiceUsed === 'object' ? raw.hitDiceUsed : {},
  spellSlotsUsed: raw.spellSlotsUsed && typeof raw.spellSlotsUsed === 'object' ? raw.spellSlotsUsed : {},
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
  return migrated;
}

export async function getCharacters(): Promise<Character[]> {
  await ensureFile();
  try {
    let raw: string | null = null;
    if (USE_FALLBACK) {
      raw = window.localStorage.getItem('characters');
      if (raw == null) raw = '[]';
    } else {
      raw = await FileSystem.readAsStringAsync(fileUri);
    }
    const data = JSON.parse(raw || '[]');
    if (Array.isArray(data)) return data.map(migrate).filter(Boolean) as Character[];
    return [];
  } catch (e) {
    console.warn('getCharacters error', e);
    return [];
  }
}

export async function saveCharacters(chars: Character[]): Promise<void> {
  await ensureFile();
  try {
    const serialized = JSON.stringify(chars, null, 2);
    if (USE_FALLBACK) {
      window.localStorage.setItem('characters', serialized);
    } else {
      await FileSystem.writeAsStringAsync(fileUri, serialized);
    }
  } catch (e) {
    console.warn('saveCharacters error', e);
    throw e;
  }
}

function uuid(): string {
  // Simple uuid v4-ish
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

type NewCharacterInput =
  | { name: string; classes: ClassLevel[]; abilityScores?: Record<string, number> }
  | { name: string; class: string; level: number; abilityScores?: Record<string, number> }; // legacy convenience

export async function addCharacter(partial: NewCharacterInput): Promise<Character> {
  const now = new Date().toISOString();
  let classes: ClassLevel[];
  let abilityScores: Record<string, number> | undefined = undefined;
  if ('classes' in partial) {
    classes = partial.classes.map(c => ({ name: c.name, level: c.level, subclass: c.subclass }));
    abilityScores = partial.abilityScores;
  } else {
    classes = [{ name: partial.class, level: partial.level }];
    abilityScores = partial.abilityScores;
  }
  // Normalize / aggregate duplicate class names into single entry
  const aggregated: Record<string, number> = {};
  classes.forEach(c => {
    if (!c.name) return;
    aggregated[c.name] = (aggregated[c.name] || 0) + (c.level || 0);
  });
  classes = Object.entries(aggregated).map(([name, level]) => ({ name, level }));
  const totalLevel = classes.reduce((s, c) => s + c.level, 0) || 1;
  const primaryClass = classes[0]?.name || 'Adventurer';
  const newChar: Character = {
    id: uuid(),
    name: partial.name,
    class: primaryClass,
    level: totalLevel,
    classes,
  knownSpells: [],
  abilityScores: abilityScores && Object.fromEntries(Object.entries(abilityScores).map(([k,v]) => [k.toUpperCase(), Math.max(0, Number(v) || 0)])),
    currentHP: undefined, // will compute on first load if needed
    deathSaveSuccesses: 0,
    deathSaveFailures: 0,
    hitDiceUsed: {},
  spellSlotsUsed: {},
    createdAt: now,
    updatedAt: now,
  };
  const existing = await getCharacters();
  existing.push(newChar);
  await saveCharacters(existing);
  return newChar;
}

export async function updateCharacter(id: string, update: Partial<Omit<Character, 'id' | 'createdAt'>> & { classes?: ClassLevel[] }): Promise<Character | null> {
  const chars = await getCharacters();
  const idx = chars.findIndex(c => c.id === id);
  if (idx === -1) return null;
  let updated: Character = { ...chars[idx], ...update } as Character;
  if (update.abilityScores) {
    updated.abilityScores = Object.fromEntries(Object.entries(update.abilityScores).map(([k,v]) => [k.toUpperCase(), Math.max(0, Number(v) || 0)]));
  }
  if (update.classes) {
    // Recalculate summary fields
    const classesAgg: Record<string, number> = {};
    const subclassMap: Record<string, string | undefined> = {};
    update.classes.forEach(c => {
      classesAgg[c.name] = (classesAgg[c.name] || 0) + c.level;
      if (c.subclass) subclassMap[c.name] = c.subclass; // last wins
    });
    const classes = Object.entries(classesAgg).map(([name, level]) => ({ name, level, subclass: subclassMap[name] }));
    updated.classes = classes;
    updated.level = classes.reduce((s, c) => s + c.level, 0) || 1;
    updated.class = classes[0]?.name || updated.class;
  }
  updated.updatedAt = new Date().toISOString();
  chars[idx] = updated;
  await saveCharacters(chars);
  return updated;
}

export async function deleteCharacter(id: string): Promise<boolean> {
  const chars = await getCharacters();
  const next = chars.filter(c => c.id !== id);
  if (next.length === chars.length) return false;
  await saveCharacters(next);
  return true;
}

export const _internal = { fileUri, USE_FALLBACK };

export function getStoragePath(): string | null {
  return BASE_DIR ? fileUri : null;
}

export function computeMaxHP(character: Character): number {
  // Need hit dice values per class – reuse classData indirectly would cause circular import if we import here.
  // To avoid that, caller can supply a function eventually; minimal placeholder returns stored currentHP or total level * 1 if unable.
  // For now this function will be replaced in the detail screen by its existing logic if needed.
  const con = character.abilityScores?.CON ?? 10;
  const conMod = Math.floor((con - 10) / 2);
  // We don't have hit die mapping here without importing classData; return existing if set
  if (character.currentHP && character.currentHP > 0) return character.currentHP; // fallback
  return Math.max(1, character.level + conMod * character.level);
}
