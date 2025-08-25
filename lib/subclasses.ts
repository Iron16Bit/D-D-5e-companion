// Build subclass data out of the unified per-class JSON files in data/Classes.
// Each per-class JSON contains arrays: class, subclass, classFeature, subclassFeature, etc.
// We derive for every class: earliest subclass level (by scanning classFeatures entries with gainSubclassFeature or
// by conventional fallback) and list of distinct subclass short names (or names) per source group.

// eslint-disable-next-line @typescript-eslint/no-var-requires
const CLASS_FILES: any[] = [
  require('../data/Classes/class-artificer.json'),
  require('../data/Classes/class-barbarian.json'),
  require('../data/Classes/class-bard.json'),
  require('../data/Classes/class-cleric.json'),
  require('../data/Classes/class-druid.json'),
  require('../data/Classes/class-fighter.json'),
  require('../data/Classes/class-monk.json'),
  require('../data/Classes/class-paladin.json'),
  require('../data/Classes/class-ranger.json'),
  require('../data/Classes/class-rogue.json'),
  require('../data/Classes/class-sorcerer.json'),
  require('../data/Classes/class-warlock.json'),
  require('../data/Classes/class-wizard.json'),
];

export type SubclassInfo = { name: string; index: string };
export type ClassSubclassConfig = { level: number; subclasses: SubclassInfo[] };

let cache: Record<string, ClassSubclassConfig> | null = null;

function detectEarliestLevel(clsName: string, file: any): number {
  // Scan classFeatures array for entries with gainSubclassFeature true.
  const features = Array.isArray(file.class?.[0]?.classFeatures) ? file.class[0].classFeatures : file.classFeatures;
  // Many files store classFeatures at root as array of strings/objects (5etools format) under first class entry.
  // Instead, we can search the first class entry's classFeatures if present in each class object in file.class.
  let earliest: number | undefined;
  const classes = Array.isArray(file.class) ? file.class : [];
  for (const variant of classes) {
    const cfs = Array.isArray(variant.classFeatures) ? variant.classFeatures : [];
    for (const cf of cfs) {
      if (typeof cf === 'object' && cf.gainSubclassFeature) {
        // Pattern: cf.classFeature like "Primal Path|Barbarian||3" or similar; extract trailing level number
        const raw = cf.classFeature;
        if (typeof raw === 'string') {
          const parts = raw.split('|');
          const lvlStr = parts[3];
          const lvl = parseInt(lvlStr || '',10);
          if (!isNaN(lvl)) earliest = earliest == null ? lvl : Math.min(earliest, lvl);
        }
      }
    }
  }
  if (earliest != null) return earliest;
  // Fallback heuristics (standard 5e defaults). Artificer & many at 3; Cleric/Warlock/Sorcerer at 1; Druid/Wizard at 2.
  const fallback: Record<string, number> = { Cleric:1, Warlock:1, Sorcerer:1, Druid:2, Wizard:2 };
  return fallback[clsName] ?? 3;
}

function buildCache(): Record<string, ClassSubclassConfig> {
  if (cache) return cache;
  const result: Record<string, ClassSubclassConfig> = {};
  for (const file of CLASS_FILES) {
    const subclasses = Array.isArray(file.subclass) ? file.subclass : [];
    // Group by className (there may be multiple classes inside file, but typically same name across variants)
    const byClass: Record<string, { subs: Record<string, SubclassInfo>; earliest: number | undefined }> = {};
    for (const sc of subclasses) {
      const clsName: string | undefined = sc.className;
      if (!clsName) continue;
      if (!byClass[clsName]) byClass[clsName] = { subs: {}, earliest: undefined };
      const name: string = sc.shortName || sc.name;
      if (!byClass[clsName].subs[name]) {
        byClass[clsName].subs[name] = { name, index: name.toLowerCase().replace(/\s+/g,'-') };
      }
    }
    Object.keys(byClass).forEach(clsName => {
      // Determine earliest level once per class using helper
      const earliest = detectEarliestLevel(clsName, file);
      result[clsName] = {
        level: earliest,
        subclasses: Object.values(byClass[clsName].subs).sort((a,b)=>a.name.localeCompare(b.name))
      };
    });
  }
  cache = result;
  return result;
}

export function subclassRequirementForClass(className: string): ClassSubclassConfig | undefined {
  return buildCache()[className];
}

export function needsSubclassSelection(className: string, level: number, currentSubclass?: string): boolean {
  const cfg = subclassRequirementForClass(className);
  if (!cfg) return false;
  return level >= cfg.level && !currentSubclass;
}

export function getAvailableSubclasses(className: string): SubclassInfo[] {
  return subclassRequirementForClass(className)?.subclasses || [];
}
