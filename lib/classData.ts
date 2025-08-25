// Unified class data loader sourcing from data/Classes/*.json
// We statically require each per-class JSON file (Metro bundler limitation on dynamic requires).
// From each file we extract a single SimpleClass entry (name + hit die faces). If a file
// contains multiple "class" variants (e.g. PHB vs XPHB) we choose the first unique name
// and use its hit die.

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

export type SimpleClass = { index: string; name: string; hit_die?: number; spellcastingAbility?: string };

let cache: SimpleClass[] | null = null;

function build(): SimpleClass[] {
  if (cache) return cache;
  const list: SimpleClass[] = [];
  const seen = new Set<string>();
  for (const file of CLASS_FILES) {
    const classes = Array.isArray(file.class) ? file.class : [];
    for (const entry of classes) {
      const name: string | undefined = entry?.name;
      if (!name || seen.has(name.toLowerCase())) continue;
  const hdFaces: number | undefined = entry?.hd?.faces;
  const sca: string | undefined = entry?.spellcastingAbility ? String(entry.spellcastingAbility).toUpperCase() : undefined;
  list.push({ index: name.toLowerCase(), name, hit_die: hdFaces, spellcastingAbility: sca });
      seen.add(name.toLowerCase());
      break; // only need one variant per class
    }
  }
  list.sort((a,b)=> a.name.localeCompare(b.name));
  cache = list;
  return list;
}

export function getAllClasses(): SimpleClass[] { return build(); }

export function findClassByName(name: string): SimpleClass | undefined {
  return build().find(c => c.name.toLowerCase() === name.toLowerCase());
}

export function getHitDieByClass(name: string): number | undefined {
  return findClassByName(name)?.hit_die;
}

export function getSpellcastingAbilityByClass(name: string): string | undefined {
  return findClassByName(name)?.spellcastingAbility;
}
