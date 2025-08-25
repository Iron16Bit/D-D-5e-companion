// Basic spell loader/normalizer.
// NOTE: Current spell JSON data does not include explicit class spell list metadata.
// We therefore (temporarily) filter only by maximum spell level the character can cast.
// TODO: When class-to-spell mapping data becomes available, refine filtering.

// Import each spell source JSON explicitly so Metro can bundle them.
// Large datasets: keep only needed fields to reduce runtime memory.
import aag from '../data/Spells/spells-aag.json';
import ai from '../data/Spells/spells-ai.json';
import aitfr from '../data/Spells/spells-aitfr-avt.json';
import bmt from '../data/Spells/spells-bmt.json';
import egw from '../data/Spells/spells-egw.json';
import ftd from '../data/Spells/spells-ftd.json';
import ggr from '../data/Spells/spells-ggr.json';
import idrotf from '../data/Spells/spells-idrotf.json';
import llk from '../data/Spells/spells-llk.json';
import phb from '../data/Spells/spells-phb.json';
import sato from '../data/Spells/spells-sato.json';
import scc from '../data/Spells/spells-scc.json';
import tce from '../data/Spells/spells-tce.json';
import tdcsr from '../data/Spells/spells-tdcsr.json';
import xge from '../data/Spells/spells-xge.json';
import xphb from '../data/Spells/spells-xphb.json';

export type RawSpell = any;
export type Spell = {
  name: string;
  source: string;
  level: number; // 0 = cantrip
  school?: string;
  entries?: any[];
  range?: any;
  components?: any;
  duration?: any;
  time?: any;
  savingThrow?: string[];
  cleanedEntries?: string[]; // plain text entries with inline tags simplified
};

let _cache: Spell[] | null = null;

function extract(listWrapper: any): Spell[] {
  if (!listWrapper || !Array.isArray(listWrapper.spell)) return [];
  return listWrapper.spell.map((s: RawSpell) => ({
    name: String(s.name),
    source: String(s.source || ''),
    level: typeof s.level === 'number' ? s.level : 0,
    school: s.school,
    entries: s.entries,
    range: s.range,
    components: s.components,
    duration: s.duration,
  time: s.time,
  savingThrow: s.savingThrow,
    cleanedEntries: (() => {
      const base: string[] = Array.isArray(s.entries) ? s.entries.map((e: any) => cleanEntry(e)).filter(Boolean) as string[] : [];
      // Append higher level entries (if any) at the end
      if (Array.isArray(s.entriesHigherLevel)) {
        for (const hl of s.entriesHigherLevel) {
          if (hl && typeof hl === 'object' && Array.isArray(hl.entries)) {
            const inner = hl.entries.map((x:any)=> typeof x === 'string' ? clean5eText(x) : (typeof x === 'object' && Array.isArray(x.entries) ? clean5eText(x.entries.filter((y:any)=> typeof y === 'string').join(' ')) : '')).filter(Boolean).join(' ');
            if (inner) {
              const prefix = hl.name ? `${clean5eText(String(hl.name))}: ` : '';
              base.push(prefix + inner);
            }
          }
        }
      }
      return base;
    })(),
  }));
}

// Clean a single entry (string or object). We only stringify strings; objects are flattened to JSON string for now.
function cleanEntry(entry: any): string | null {
  if (typeof entry === 'string') return clean5eText(entry);
  if (entry && typeof entry === 'object' && Array.isArray(entry.entries)) {
    return clean5eText(entry.entries.map((x:any)=> typeof x === 'string' ? x : '').join(' '));
  }
  return null;
}

// Replace 5etools inline tags like {@damage 1d6}, {@variantrule Sphere [Area of Effect]|XPHB|Sphere}
// Strategy: capture tag, keep the display text (last pipe segment) or remaining body.
function clean5eText(str: string): string {
  return str.replace(/\{@[^}]+}/g, tag => {
    const inner = tag.slice(2, -1); // remove '{@' and '}'
    const firstSpace = inner.indexOf(' ');
    if (firstSpace === -1) return ''; // malformed
    const rest = inner.slice(firstSpace + 1); // after tag name
    const segments = rest.split('|');
    let chosen = segments[segments.length - 1] || '';
    // Some tags have no display part; in that case chosen may still contain multiple words (e.g., '1d6').
    chosen = chosen.trim();
    // If chosen includes bracketed clarification like 'Sphere [Area of Effect]', prefer first token before space if last segment came from earlier part
    // but user example wants just 'Sphere' when last segment is 'Sphere', so current logic already correct.
    return chosen;
  });
}

export function getAllSpells(): Spell[] {
  if (_cache) return _cache;
  const all: Spell[] = [
    ...extract(phb),
    ...extract(xphb),
    ...extract(xge),
    ...extract(tce),
    ...extract(scc),
    ...extract(tdcsr),
    ...extract(aag),
    ...extract(ai),
    ...extract(aitfr),
    ...extract(bmt),
    ...extract(egw),
    ...extract(ftd),
    ...extract(ggr),
    ...extract(idrotf),
    ...extract(llk),
    ...extract(sato),
  ];
  // Deduplicate by name+source (keep first)
  const seen = new Set<string>();
  const dedup: Spell[] = [];
  for (const sp of all) {
    const key = sp.name + '|' + sp.source;
    if (seen.has(key)) continue;
    seen.add(key);
    dedup.push(sp);
  }
  // Sort once (level asc, then name asc)
  dedup.sort((a,b)=> (a.level - b.level) || a.name.localeCompare(b.name));
  _cache = dedup;
  return _cache;
}

export function clearSpellCache() { _cache = null; }
