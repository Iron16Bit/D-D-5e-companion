import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ImageBackground, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import GoldText from '../../components/GoldText';
import { Character, getCharacters, saveCharacters, updateCharacter } from '../../lib/characters';
import { getAllClasses, getHitDieByClass, getSpellcastingAbilityByClass } from '../../lib/classData';
import { getAllSpells, Spell } from '../../lib/spells';
import { getAvailableSubclasses, needsSubclassSelection, subclassRequirementForClass } from '../../lib/subclasses';
import { Colors } from '../../lib/theme';

function mod(score: number | undefined): number {
  if (typeof score !== 'number') return 0;
  return Math.floor((score - 10) / 2);
}

const ABILITIES = ['STR','DEX','CON','INT','WIS','CHA'];

export default function CharacterDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [character, setCharacter] = useState<Character | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'stats' | 'spells'>('stats');
  // HP / damage interaction state (must be declared before any conditional returns)
  const [currentHP, setCurrentHP] = useState<number>(0);
  const [delta, setDelta] = useState('');
  const initialHPSetRef = useRef(false);
  const [deathSaveSuccesses, setDeathSaveSuccesses] = useState(0);
  const [deathSaveFailures, setDeathSaveFailures] = useState(0);
  const [hitDiceUsed, setHitDiceUsed] = useState<Record<string, number>>({});
  const [spellSlotsUsed, setSpellSlotsUsed] = useState<Record<string, number>>({});
  const [spells, setSpells] = useState<Spell[]>([]);
  const [expandedSpell, setExpandedSpell] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [knownSpells, setKnownSpells] = useState<string[]>([]);
  // Editing state
  const [editing, setEditing] = useState(false);
  type EditEntry = { id: string; name: string; level: number; subclass?: string };
  const [editEntries, setEditEntries] = useState<EditEntry[]>([]);
  const [editStartingId, setEditStartingId] = useState<string>('');
  const [editAbilityScores, setEditAbilityScores] = useState<Record<string,string>>({});
  const [classPickerOpen, setClassPickerOpen] = useState(false);
  const [classPickerTarget, setClassPickerTarget] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const all = await getCharacters();
    const found = all.find(c => c.id === id) || null;
    setCharacter(found);
    if (found) {
      setDeathSaveFailures(found.deathSaveFailures ?? 0);
      setDeathSaveSuccesses(found.deathSaveSuccesses ?? 0);
      setHitDiceUsed(found.hitDiceUsed || {});
      setSpellSlotsUsed(found.spellSlotsUsed || {});
  setKnownSpells(found.knownSpells || []);
  // Initialize edit model
  const entries: EditEntry[] = (found.classes || []).map((c,i)=> ({ id: String(i), name: c.name, level: c.level, subclass: c.subclass }));
  setEditEntries(entries);
  setEditStartingId('0');
  const as: Record<string,string> = {};
  ABILITIES.forEach(ab => { const v = (found.abilityScores?.[ab] ?? '').toString(); as[ab] = v === '0' ? '' : v; });
  setEditAbilityScores(as);
    }
    setLoading(false);
  }, [id]);

  // Load character whenever id changes
  useEffect(() => { load(); }, [load]);

  // Load spells (static) once
  useEffect(() => {
    // Determine max accessible spell level (shared slots or pact slot level) for filtering
    // We compute this later too, but we need a quick approximation here; will recompute after character state derived.
    const all = getAllSpells();
    setSpells(all); // Filter later in render based on computed max level
  }, []);

  // Compute derived data (safe even when character null)
  const scores = character?.abilityScores || {};
  const conMod = mod(scores.CON);
  const startingClass = character?.classes && character.classes.length ? character.classes[0].name : character?.class;
  const startingHitDie = startingClass ? (getHitDieByClass(startingClass) || 0) : 0;
  let baseHP = 0;
  if (character) {
    if (character.classes && character.classes.length) {
      character.classes.forEach((cl, idx) => {
        const hd = getHitDieByClass(cl.name) || startingHitDie || 0;
        if (idx === 0) {
          baseHP += hd;
          if (cl.level > 1) baseHP += (cl.level - 1) * (Math.floor(hd / 2) + 1);
        } else {
          baseHP += cl.level * (Math.floor(hd / 2) + 1);
        }
      });
    } else if (startingHitDie) {
      baseHP = startingHitDie + (character.level - 1) * (Math.floor(startingHitDie / 2) + 1);
    }
  }
  const hp = character ? Math.max(1, baseHP + conMod * character.level) : 0;
  // Initialize current HP once when character first loads
  useEffect(() => {
    if (character) {
      if (!initialHPSetRef.current) {
        const initial = typeof character.currentHP === 'number' ? character.currentHP : hp;
        setCurrentHP(initial);
        initialHPSetRef.current = true;
      }
    }
  }, [character, hp]);
  const parsedDelta = Math.max(0, parseInt(delta || '0', 10) || 0);
  // Clear death saves automatically when HP rises above 0
  useEffect(() => {
    if (currentHP > 0 && (deathSaveSuccesses > 0 || deathSaveFailures > 0)) {
      setDeathSaveSuccesses(0);
      setDeathSaveFailures(0);
    }
  }, [currentHP, deathSaveSuccesses, deathSaveFailures]);

  // Persist combat state (debounced)
  useEffect(() => {
    const t = setTimeout(async () => {
      if (!character) return;
      try {
        const all = await getCharacters();
        const idx = all.findIndex(c => c.id === character.id);
  if (idx !== -1) {
    all[idx] = { ...all[idx], currentHP, deathSaveFailures, deathSaveSuccesses, hitDiceUsed, spellSlotsUsed, knownSpells };
          await saveCharacters(all);
        }
      } catch (e) { /* ignore */ }
    }, 400);
    return () => clearTimeout(t);
  }, [character, currentHP, deathSaveFailures, deathSaveSuccesses, hitDiceUsed, spellSlotsUsed, knownSpells]);

  // Proficiency bonus based on total level (standard 5e)
  const proficiency = character ? Math.ceil((character.level + 7) / 4) : 2;

  // Spellcasting primary ability (first class that grants one)
  let primarySpellcastingAbility: string | undefined;
  if (character) {
    if (character.classes && character.classes.length) {
      for (const cl of character.classes) {
        const abil = getSpellcastingAbilityByClass(cl.name);
        if (abil) { primarySpellcastingAbility = abil.toUpperCase(); break; }
      }
    } else if (startingClass) {
      const abil = getSpellcastingAbilityByClass(startingClass);
      if (abil) primarySpellcastingAbility = abil.toUpperCase();
    }
  }
  const spellAbilityMod = primarySpellcastingAbility ? mod(scores[primarySpellcastingAbility]) : 0;
  const spellSaveDC = primarySpellcastingAbility ? 8 + proficiency + spellAbilityMod : null;
  const spellAttackBonus = primarySpellcastingAbility ? proficiency + spellAbilityMod : null;

  // Hit dice summary aggregated by die size (sides)
  const hitDiceSummary = character ? (() => {
    const buckets: Record<number, { sides: number; total: number; used: number; classNames: string[]; perClass: { name: string; total: number; used: number }[] }> = {};
    character.classes.forEach(cl => {
      const sides = getHitDieByClass(cl.name) || 0;
      if (!sides) return;
      if (!buckets[sides]) buckets[sides] = { sides, total: 0, used: 0, classNames: [], perClass: [] };
      const used = hitDiceUsed[cl.name] || 0;
      buckets[sides].total += cl.level;
      buckets[sides].used += used;
      buckets[sides].classNames.push(cl.name);
      buckets[sides].perClass.push({ name: cl.name, total: cl.level, used });
    });
    return Object.values(buckets).map(b => ({
      sides: b.sides,
      total: b.total,
      used: b.used,
      remaining: Math.max(0, b.total - b.used),
      perClass: b.perClass,
    })).sort((a,b)=>a.sides - b.sides);
  })() : [];

  // --- Multiclass Spell Slot Calculation (PHB rules) ---
  // Caster type mapping
  const fullCasters = new Set(['Wizard','Cleric','Druid','Sorcerer','Bard']);
  const halfCasters = new Set(['Paladin','Ranger','Artificer']); // Artificer treated as half
  const thirdCasters = new Set(['Fighter','Rogue']); // Eldritch Knight / Arcane Trickster assumed if levels taken
  const pactCasters = new Set(['Warlock']); // Warlock handled separately (Pact Magic) - for now we exclude from shared slots

  function computeEffectiveCasterLevel(): number {
    if (!character) return 0;
    let total = 0;
    character.classes.forEach(cl => {
      const n = cl.name;
      if (fullCasters.has(n)) total += cl.level;
      else if (halfCasters.has(n)) total += cl.level / 2;
      else if (thirdCasters.has(n)) total += cl.level / 3;
      // Warlock excluded from shared slots (separate pact magic not yet modeled)
    });
    return Math.floor(total);
  }
  const effectiveCasterLevel = computeEffectiveCasterLevel();

  // Standard spell slot progression table (levels 1-20)
  const SLOT_TABLE: number[][] = [
    /* index 0 unused */[],
    [2],
    [3],
    [4,2],
    [4,3],
    [4,3,2],
    [4,3,3],
    [4,3,3,1],
    [4,3,3,2],
    [4,3,3,3,1],
    [4,3,3,3,2],
    [4,3,3,3,2,1],
    [4,3,3,3,2,1],
    [4,3,3,3,2,1,1],
    [4,3,3,3,2,1,1],
    [4,3,3,3,2,1,1,1],
    [4,3,3,3,2,1,1,1],
    [4,3,3,3,2,1,1,1,1],
    [4,3,3,3,3,1,1,1,1],
    [4,3,3,3,3,2,1,1,1],
    [4,3,3,3,3,2,2,1,1],
  ];
  const sharedSlots = effectiveCasterLevel > 0 ? SLOT_TABLE[Math.min(effectiveCasterLevel, 20)] : [];

  // Warlock pact slots (simplified core table; scaling by warlock class level only)
  function warlockPactSlots(): { slots: number; level: number } | null {
    if (!character) return null;
    const warlock = character.classes.find(c => c.name === 'Warlock');
    if (!warlock) return null;
    const lvl = warlock.level;
    // PHB pact slots summary (slots, spell level)
    if (lvl === 1) return { slots:1, level:1 };
    if (lvl === 2) return { slots:2, level:1 };
    if (lvl <= 4) return { slots:2, level:2 };
    if (lvl <= 6) return { slots:2, level:3 };
    if (lvl <= 10) return { slots:2, level:4 };
    if (lvl <= 16) return { slots:3, level:5 };
    return { slots:4, level:5 };
  }
  const pact = warlockPactSlots();

  const spellSlotLevels = sharedSlots.map((_,i)=> i+1); // levels 1..n
  const totalSlotsByLevel: { level: number; total: number; used: number }[] = spellSlotLevels.map((lvl, idx) => {
    const total = sharedSlots[idx];
    const used = spellSlotsUsed[lvl.toString()] || 0;
    return { level: lvl, total, used };
  });

  // Maximum accessible spell level (consider shared slots + pact slot level if higher)
  const maxSharedLevel = spellSlotLevels.length;
  const maxPactLevel = pact ? pact.level : 0;
  const maxSpellLevel = Math.max(maxSharedLevel, maxPactLevel);

  // Max known spells heuristic (simplified): if primary class has spellsKnownProgressionFixed we use that for its class level.
  // For prepared casters (cleric, druid, wizard, etc.) we treat as unlimited (0 = no cap) for now.
  function getPrimaryClassKnownMax(): number {
    if (!character || !character.classes.length) return 0;
    // We only loaded minimal class info; embed quick table for typical known spells classes.
    const primary = character.classes[0];
    const name = primary.name;
    // Known-spell casters: Bard, Sorcerer, Warlock, Ranger (5e), Artificer (some versions) but data not parsed; simple approximations.
    const lvl = primary.level;
    const tables: Record<string, number[]> = {
      Bard: [0,4,5,6,7,8,9,10,11,12,14,15,15,16,18,19,19,20,22,22,22],
      Sorcerer: [0,2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,15,15],
      Warlock: [0,2,3,4,5,6,7,8,9,10,10,11,11,12,12,13,13,14,14,15,15],
      Ranger: [0,0,0,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11],
      Artificer: [0,0,0,2,2,2,2,3,3,3,4,4,4,4,4,5,5,5,5,5,5],
    };
    const table = tables[name];
    if (!table) return 0; // unlimited / prepared
    return table[Math.min(lvl, 20)] || 0;
  }
  const maxKnown = getPrimaryClassKnownMax();

  const knownSpellObjects = spells.filter(sp => knownSpells.includes(sp.name + '|' + sp.source));
  knownSpellObjects.sort((a,b)=> (a.level - b.level) || a.name.localeCompare(b.name));

  const filteredSearch = search.trim().length ? (() => {
    const term = search.trim().toLowerCase();
    const byName: Record<string, Spell> = {};
    for (const sp of spells) {
      if (!sp.name.toLowerCase().includes(term)) continue;
      const key = sp.name.toLowerCase();
      if (!byName[key]) byName[key] = sp;
      else {
        // Prefer PHB over others if duplicate names
        if (byName[key].source !== 'PHB' && sp.source === 'PHB') byName[key] = sp;
      }
    }
    return Object.values(byName).sort((a,b)=> (a.level - b.level) || a.name.localeCompare(b.name));
  })() : [];

  function toggleKnown(sp: Spell) {
    const key = sp.name + '|' + sp.source;
    setKnownSpells(list => {
      if (list.includes(key)) return list.filter(k => k !== key);
      if (maxKnown && list.length >= maxKnown) return list; // cap reached
      return [...list, key];
    });
  }

  function formatSpellMeta(sp: Spell): string {
    const parts: string[] = [];
    // Casting time
    if (Array.isArray(sp.time) && sp.time.length) {
      const t = sp.time[0];
      if (t) parts.push(`${t.number || ''} ${t.unit || 'action'}`.trim());
    }
    // Range
    if (sp.range) {
      if (sp.range.distance?.amount) {
        parts.push(`Range ${sp.range.distance.amount} ${sp.range.distance.type || ''}`.trim());
      } else if (sp.range.distance?.type) {
        // 5etools sometimes encodes touch/self/sight/etc as distance.type without amount
        const dt = sp.range.distance.type;
        parts.push(`Range ${dt}`);
      } else if (sp.range.type) {
        parts.push(`Range ${sp.range.type}`);
      }
    }
    // Components
    if (sp.components) {
      const comp: string[] = [];
      if (sp.components.v) comp.push('V');
      if (sp.components.s) comp.push('S');
      if (sp.components.m) comp.push('M');
      const mat = typeof sp.components.m === 'string' ? sp.components.m : null;
      if (comp.length) parts.push(`Components ${comp.join(',')}${mat ? ` (${mat})` : ''}`);
    }
    // Duration
    if (Array.isArray(sp.duration) && sp.duration.length) {
      const d = sp.duration[0];
      if (d?.type === 'instant') parts.push('Duration Instant');
      else if (d?.type === 'timed' && d.duration) {
        parts.push(`Duration ${d.duration.amount} ${d.duration.type}${d.concentration ? ' (Concentration)' : ''}`);
      } else if (d?.type) parts.push(`Duration ${d.type}`);
      if (d?.concentration && !parts.some(p=>p.includes('Concentration'))) parts.push('Concentration');
    }
    // Saving throw
    if (Array.isArray(sp.savingThrow) && sp.savingThrow.length) parts.push(`Save ${sp.savingThrow.map(s=> s.toUpperCase().slice(0,3)).join('/')}`);
    return parts.join(' · ');
  }

  // Consume/restore functions
  function consumeSlot(level: number) {
    setSpellSlotsUsed(s => {
      const next = { ...s } as Record<string, number>;
      const key = level.toString();
      const cfg = totalSlotsByLevel.find(x=>x.level===level);
      if (!cfg) return s;
      const used = next[key] || 0;
      if (used < cfg.total) next[key] = used + 1;
      return next;
    });
  }
  function restoreSlot(level: number) {
    setSpellSlotsUsed(s => {
      const next = { ...s } as Record<string, number>;
      const key = level.toString();
      if ((next[key] || 0) > 0) next[key] = (next[key] || 0) - 1;
      return next;
    });
  }

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!character) return <View style={styles.center}><Text>Character not found.</Text></View>;

  return (
    <ImageBackground source={require('../../assets/parchment-bg.png')} style={styles.bg} imageStyle={{ opacity:0.55 }}>
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        <View style={styles.headerRow}>
          <View style={styles.sideSlotLeft}>
            <TouchableOpacity onPress={() => router.back()} style={styles.sideBtnArea}>
              <Text style={styles.back}>‹ Back</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.headerTitleWrap} pointerEvents="none">
            <GoldText size={26}>{character.name}</GoldText>
          </View>
          <View style={styles.sideSlotRight}>
            {activeTab === 'stats' && (
              <TouchableOpacity onPress={() => setEditing(e => !e)} style={styles.sideBtnArea}>
                <Text style={styles.editBtn}>{editing ? 'Done' : 'Edit'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
        <Text style={styles.subtitle}>
          {character.classes && character.classes.length > 1
            ? character.classes.map(c=>`${c.name}${c.subclass?` (${c.subclass})`:''} ${c.level}`).join(' / ') + ` (Total ${character.level})`
            : `${character.class} • Level ${character.level}`}
        </Text>
  {activeTab === 'stats' && !editing && (
          <View style={styles.topRow}>
            <View style={styles.leftColumn}>
              <Text style={styles.proficiencyBadge}>PROF +{proficiency}</Text>
              {ABILITIES.map(ab => {
                const sc = scores[ab];
                const m = mod(sc);
                return (
                  <View key={ab} style={styles.abilityBox}>
                    <View style={styles.abilityHeaderRow}>
                      <Text style={styles.abilityAbbr}>{ab}</Text>
                      <Text style={styles.abilityModMini}>{m >= 0 ? `+${m}` : `${m}`}</Text>
                    </View>
                    <Text style={styles.abilityScore}>{typeof sc === 'number' ? sc : '-'}</Text>
                  </View>
                );
              })}
            </View>
            <View style={styles.hpPanel}>
              <View style={styles.hpPanelHeader}>
                <Text style={styles.hpPanelTitle}>Hit Points</Text>
                <TouchableOpacity onPress={() => { setCurrentHP(hp); }} style={styles.resetBtn}>
                  <Text style={styles.resetBtnText}>Reset</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.hpCurrent}>{currentHP} / {hp}</Text>
              <View style={styles.hpControlsRow}>
                <TextInput
                  style={styles.hpInput}
                  keyboardType="number-pad"
                  value={delta}
                  placeholder="0"
                  onChangeText={(t)=> setDelta(t.replace(/[^0-9]/g,''))}
                />
                <TouchableOpacity
                  style={[styles.hpBtn, styles.damageBtn, parsedDelta===0 && styles.hpBtnDisabled]}
                  disabled={parsedDelta===0}
                  onPress={()=> setCurrentHP(c => Math.max(0, c - parsedDelta))}
                >
                  <Text style={styles.hpBtnText}>DMG</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.hpBtn, styles.healBtn, parsedDelta===0 && styles.hpBtnDisabled]}
                  disabled={parsedDelta===0}
                  onPress={()=> setCurrentHP(c => Math.min(hp, c + parsedDelta))}
                >
                  <Text style={styles.hpBtnText}>HEAL</Text>
                </TouchableOpacity>
              </View>
              {currentHP === 0 && (
                <View style={styles.deathSavesBox}>
                  <Text style={styles.deathTitle}>Death Save Throws</Text>
                  <View style={styles.deathRow}>
                    <Text style={styles.deathRowLabel}>Successes</Text>
                    <View style={styles.deathCirclesRow}>
                      {[0,1,2].map(i => (
                        <TouchableOpacity
                          key={i}
                          onPress={() => setDeathSaveSuccesses(c => c === i+1 ? i : i+1)}
                          style={[styles.deathCircle, i < deathSaveSuccesses && styles.deathCircleSuccess]}
                          accessibilityLabel={`Death Save Success ${i+1}`}
                          accessibilityState={{ checked: i < deathSaveSuccesses }}
                        />
                      ))}
                    </View>
                  </View>
                  <View style={styles.deathRow}>
                    <Text style={styles.deathRowLabel}>Failures</Text>
                    <View style={styles.deathCirclesRow}>
                      {[0,1,2].map(i => (
                        <TouchableOpacity
                          key={i}
                          onPress={() => setDeathSaveFailures(c => c === i+1 ? i : i+1)}
                          style={[styles.deathCircle, i < deathSaveFailures && styles.deathCircleFailure]}
                          accessibilityLabel={`Death Save Failure ${i+1}`}
                          accessibilityState={{ checked: i < deathSaveFailures }}
                        />
                      ))}
                    </View>
                  </View>
                </View>
              )}
              <View style={styles.hitDiceSection}>
                <Text style={styles.hitDiceTitle}>Hit Dice</Text>
                {hitDiceSummary.map(hd => (
                  <View key={"d"+hd.sides} style={styles.hitDiceRow}>
                    <Text style={styles.hitDiceLabel}>d{hd.sides}</Text>
                    <View style={styles.hitDiceControls}>
                      <TouchableOpacity
                        style={[styles.hdBtn, hd.remaining === 0 && styles.hdBtnDisabled]}
                        disabled={hd.remaining === 0}
                        onPress={() => {
                          setHitDiceUsed(s => {
                            const next = { ...s } as Record<string, number>;
                            for (const pc of hd.perClass) {
                              const used = next[pc.name] || 0;
                              if (used < pc.total) { next[pc.name] = used + 1; break; }
                            }
                            return next;
                          });
                        }}
                      ><Text style={styles.hdBtnText}>-</Text></TouchableOpacity>
                      <Text style={styles.hitDiceCount}>{hd.remaining}/{hd.total}</Text>
                      <TouchableOpacity
                        style={[styles.hdBtn, hd.used === 0 && styles.hdBtnDisabled]}
                        disabled={hd.used === 0}
                        onPress={() => {
                          setHitDiceUsed(s => {
                            const next = { ...s } as Record<string, number>;
                            for (const pc of hd.perClass) {
                              if ((next[pc.name] || 0) > 0) { next[pc.name] = (next[pc.name]||0) - 1; break; }
                            }
                            return next;
                          });
                        }}
                      ><Text style={styles.hdBtnText}>+</Text></TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
              {(totalSlotsByLevel.length > 0 || pact) && (
                <View style={styles.spellSlotsSection}>
                  <Text style={styles.spellSlotsTitle}>Spell Slots</Text>
                  {totalSlotsByLevel.map(ss => (
                    <View key={ss.level} style={styles.spellSlotRow}>
                      <Text style={styles.spellSlotLevel}>Lv {ss.level}</Text>
                      <View style={styles.spellSlotControls}>
                        <TouchableOpacity
                          style={[styles.slotBtn, (ss.used >= ss.total) && styles.slotBtnDisabled]}
                          disabled={ss.used >= ss.total}
                          onPress={()=> consumeSlot(ss.level)}
                        ><Text style={styles.slotBtnText}>-</Text></TouchableOpacity>
                        <Text style={styles.spellSlotCount}>{ss.total - ss.used}/{ss.total}</Text>
                        <TouchableOpacity
                          style={[styles.slotBtn, ss.used === 0 && styles.slotBtnDisabled]}
                          disabled={ss.used === 0}
                          onPress={()=> restoreSlot(ss.level)}
                        ><Text style={styles.slotBtnText}>+</Text></TouchableOpacity>
                      </View>
                    </View>
                  ))}
                  {pact && (
                    <View style={[styles.spellSlotRow, { marginTop:4 }]}> 
                      <Text style={styles.spellSlotLevel}>Pact (Lv {pact.level})</Text>
                      <View style={styles.spellSlotControls}>
                        <TouchableOpacity
                          style={[styles.slotBtn, (spellSlotsUsed['pact'] || 0) >= pact.slots && styles.slotBtnDisabled]}
                          disabled={(spellSlotsUsed['pact'] || 0) >= pact.slots}
                          onPress={()=> setSpellSlotsUsed(s => { const n = { ...s }; const used = n['pact']||0; if (used < pact.slots) n['pact']=used+1; return n; })}
                        ><Text style={styles.slotBtnText}>-</Text></TouchableOpacity>
                        <Text style={styles.spellSlotCount}>{pact.slots - (spellSlotsUsed['pact']||0)}/{pact.slots}</Text>
                        <TouchableOpacity
                          style={[styles.slotBtn, !(spellSlotsUsed['pact'] > 0) && styles.slotBtnDisabled]}
                          disabled={!(spellSlotsUsed['pact'] > 0)}
                          onPress={()=> setSpellSlotsUsed(s => { const n = { ...s }; if ((n['pact']||0)>0) n['pact']=(n['pact']||0)-1; return n; })}
                        ><Text style={styles.slotBtnText}>+</Text></TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
        )}
        {activeTab === 'stats' && editing && (
          <View style={{ gap:16 }}>
            <Text style={styles.sectionHeading}>Edit Classes</Text>
            {editEntries.map(entry => {
              const req = subclassRequirementForClass(entry.name);
              const showSubclassPicker = entry.name && req ? entry.level >= req.level : false;
              const subs = showSubclassPicker ? getAvailableSubclasses(entry.name) : [];
              const needsSub = showSubclassPicker && needsSubclassSelection(entry.name, entry.level, entry.subclass);
              return (
                <View key={entry.id} style={styles.editClassBlock}>
                  <View style={styles.editClassRow}>
                    <TouchableOpacity
                      style={[styles.startingToggle, editStartingId === entry.id && styles.startingToggleActive]}
                      onPress={()=> setEditStartingId(entry.id)}
                    >
                      {editStartingId === entry.id && <Text style={styles.startingToggleMark}>★</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.classNameBox]} onPress={()=> { setClassPickerTarget(entry.id); setClassPickerOpen(true); }}>
                      <Text style={styles.classNameBoxText}>{entry.name || 'Select Class'}</Text>
                    </TouchableOpacity>
                    <View style={styles.levelAdjustRow}>
                      <TouchableOpacity style={styles.levelAdjustBtn} onPress={()=> setEditEntries(es => es.map(e => e.id===entry.id ? { ...e, level: Math.max(1, e.level -1)}: e))} disabled={entry.level<=1}><Text style={styles.levelAdjustBtnText}>-</Text></TouchableOpacity>
                      <Text style={styles.levelValue}>{entry.level}</Text>
                      <TouchableOpacity style={styles.levelAdjustBtn} onPress={()=> setEditEntries(es => es.map(e => e.id===entry.id ? { ...e, level: Math.min(20, e.level +1)}: e))} disabled={editEntries.reduce((s,e)=> s+e.level,0) >= 20}><Text style={styles.levelAdjustBtnText}>+</Text></TouchableOpacity>
                    </View>
                    {editEntries.length > 1 && (
                      <TouchableOpacity style={styles.removeSmallBtn} onPress={()=> setEditEntries(es => es.filter(e => e.id !== entry.id))}><Text style={styles.removeSmallBtnText}>✕</Text></TouchableOpacity>
                    )}
                  </View>
                  {showSubclassPicker && (
                    <View style={styles.subclassEditRow}>
                      <Text style={styles.subclassEditLabel}>Subclass:</Text>
                      <View style={styles.subclassChipWrap}>
                        {subs.map(sc => (
                          <TouchableOpacity key={sc.name} onPress={()=> setEditEntries(es => es.map(e => e.id===entry.id ? { ...e, subclass: sc.name }: e))} style={[styles.subclassEditChip, entry.subclass===sc.name && styles.subclassEditChipActive]}>
                            <Text style={[styles.subclassEditChipText, entry.subclass===sc.name && styles.subclassEditChipTextActive]}>{sc.name}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {needsSub && !entry.subclass && <Text style={styles.subclassWarning}>Select one</Text>}
                    </View>
                  )}
                </View>
              );
            })}
            <View style={{ flexDirection:'row', gap:12 }}>
              <TouchableOpacity style={styles.addClassBtn} onPress={()=> setEditEntries(es => [...es, { id: String(Date.now()), name:'', level:1 }])} disabled={editEntries.reduce((s,e)=> s+e.level,0) >= 20}>
                <Text style={styles.addClassBtnText}>Add Class</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.sectionHeading}>Ability Scores</Text>
            <View style={styles.editAbilitiesRow}>
              {ABILITIES.map(ab => (
                <View key={ab} style={styles.editAbilityBox}>
                  <Text style={styles.editAbilityLabel}>{ab}</Text>
                  <TextInput
                    style={styles.editAbilityInput}
                    keyboardType="number-pad"
                    value={editAbilityScores[ab] ?? ''}
                    placeholder="0"
                    onChangeText={(t)=> {
                      const cleaned = t.replace(/[^0-9]/g,'');
                      setEditAbilityScores(s => ({ ...s, [ab]: cleaned }));
                    }}
                  />
                </View>
              ))}
            </View>
            <TouchableOpacity style={styles.saveEditBtn} onPress={async ()=> {
              // Validate
              const total = editEntries.reduce((s,e)=> s+e.level,0);
              if (total < 1 || total > 20) return;
              if (editEntries.some(e => !e.name)) return;
              const names = editEntries.map(e=> e.name);
              if (names.some((n,i)=> names.indexOf(n)!==i)) return; // no duplicates
              for (const e of editEntries) {
                if (needsSubclassSelection(e.name, e.level, e.subclass)) return;
              }
              const ordered = [...editEntries].sort((a,b)=> a.id===editStartingId ? -1 : b.id===editStartingId ? 1 : 0);
              const abilityScoresUpdate: Record<string, number> = {};
              ABILITIES.forEach(ab => { const v = parseInt(editAbilityScores[ab] || '0',10); abilityScoresUpdate[ab] = isNaN(v) || v < 3 ? 3 : v; });
              await updateCharacter(character.id, {
                classes: ordered.map(e => ({ name: e.name, level: e.level, subclass: e.subclass })),
                abilityScores: abilityScoresUpdate,
              });
              // Filter hit dice usage for removed classes
              setHitDiceUsed(hd => {
                const allowed = new Set(ordered.map(e=> e.name));
                const next: Record<string, number> = {};
                Object.entries(hd).forEach(([k,v]) => { if (allowed.has(k)) next[k] = v; });
                return next;
              });
              setEditing(false);
              await load();
            }}>
              <Text style={styles.saveEditBtnText}>Save Changes</Text>
            </TouchableOpacity>
          </View>
        )}
        {activeTab === 'spells' && (
          <View style={{ paddingTop:8 }}>
            <View style={styles.spellcastingStatsBar}>
              <View style={styles.spellcastingStatBox}>
                <Text style={styles.spellcastingStatLabel}>Ability</Text>
                <Text style={styles.spellcastingStatValue}>
                  {primarySpellcastingAbility ? `${primarySpellcastingAbility} ${spellAbilityMod >= 0 ? '+'+spellAbilityMod : spellAbilityMod}` : '—'}
                </Text>
              </View>
              <View style={styles.spellcastingStatBox}>
                <Text style={styles.spellcastingStatLabel}>Save DC</Text>
                <Text style={styles.spellcastingStatValue}>{spellSaveDC ?? '—'}</Text>
              </View>
              <View style={styles.spellcastingStatBox}>
                <Text style={styles.spellcastingStatLabel}>Attack</Text>
                <Text style={styles.spellcastingStatValue}>{spellAttackBonus != null ? (spellAttackBonus >= 0 ? '+'+spellAttackBonus : spellAttackBonus) : '—'}</Text>
              </View>
            </View>
            <Text style={{ fontSize:16, fontWeight:'700', marginBottom:6 }}>Known Spells</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search spells to add..."
              placeholderTextColor={Colors.ink + '77'}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              autoCapitalize='none'
            />
            <Text style={styles.knownSummary}>Known: {knownSpells.length}{maxKnown ? ` / ${maxKnown}` : ''}</Text>
            {knownSpellObjects.length === 0 && (
              <Text style={{ color:'#666', fontSize:12, marginBottom:8 }}>No known spells yet. Use the search above.</Text>
            )}
            {knownSpellObjects.map(sp => {
              const key = sp.name + '|' + sp.source;
              const isExpanded = expandedSpell === key;
              return (
                <View key={key} style={styles.spellCard}>
                  <TouchableOpacity onPress={() => setExpandedSpell(isExpanded ? null : key)} style={styles.spellHeader}>
                    <Text style={styles.spellName}>{sp.name}</Text>
                    <View style={{ flexDirection:'row', alignItems:'center', gap:8 }}>
                      <Text style={styles.spellMeta}>{sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`}</Text>
                      <TouchableOpacity style={styles.removeBtn} onPress={() => toggleKnown(sp)}>
                        <Text style={styles.removeBtnText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                  {isExpanded && (
                    <View style={styles.spellBody}>
                      <Text style={styles.spellMetaBlock}>{formatSpellMeta(sp)}</Text>
                      {(sp.cleanedEntries && sp.cleanedEntries.length ? sp.cleanedEntries : (sp.entries||[]))
                        .slice(0,6)
                        .map((e,idx) => (
                          <Text key={idx} style={styles.spellEntry}>{e}</Text>
                        ))}
                    </View>
                  )}
                </View>
              );
            })}
            {search.trim().length > 0 && (
              <View style={{ marginTop:16 }}>
                <Text style={{ fontSize:14, fontWeight:'700', marginBottom:4 }}>Search Results</Text>
                {filteredSearch.slice(0,60).map(sp => {
                  const key = sp.name + '|' + sp.source;
                  const already = knownSpells.includes(key);
                  const disabled = !!(already || (maxKnown && knownSpells.length >= maxKnown));
                  const isExpanded = expandedSpell === key;
                  return (
                    <View key={key} style={styles.spellCard}>
                      <TouchableOpacity onPress={() => setExpandedSpell(isExpanded ? null : key)} style={styles.spellHeader}>
                        <Text style={styles.spellName}>{sp.name}</Text>
                        <View style={{ flexDirection:'row', alignItems:'center', gap:8 }}>
                          <Text style={styles.spellMeta}>{sp.level === 0 ? 'Cantrip' : `Lv ${sp.level}`}</Text>
                          <TouchableOpacity
                            style={[styles.addBtn, disabled && styles.addBtnDisabled]}
                            disabled={disabled}
                            onPress={() => toggleKnown(sp)}
                          >
                            <Text style={styles.addBtnText}>{already ? 'Added' : 'Add'}</Text>
                          </TouchableOpacity>
                        </View>
                      </TouchableOpacity>
                      {isExpanded && (
                        <View style={styles.spellBody}>
                          <Text style={styles.spellMetaBlock}>{formatSpellMeta(sp)}</Text>
                          {(sp.cleanedEntries && sp.cleanedEntries.length ? sp.cleanedEntries : (sp.entries||[]))
                            .slice(0,4)
                            .map((e,idx) => (
                              <Text key={idx} style={styles.spellEntry}>{e}</Text>
                            ))}
                        </View>
                      )}
                    </View>
                  );
                })}
                {filteredSearch.length === 0 && (
                  <Text style={{ color:'#666', fontSize:12 }}>No spells match.</Text>
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>
      {/* Class Picker Modal */}
      {classPickerOpen && (
        <View style={styles.editModalBackdrop} pointerEvents="box-none">
          <View style={styles.editModalCard}>
            <Text style={styles.editModalTitle}>Select Class</Text>
            <ScrollView style={{ maxHeight:300 }}>
              {getAllClasses().map(c => (
                <TouchableOpacity key={c.index} style={styles.editModalClassRow} onPress={()=> {
                  if (classPickerTarget) {
                    setEditEntries(es => es.map(e => e.id===classPickerTarget ? { ...e, name: c.name, subclass: undefined }: e));
                  }
                  setClassPickerTarget(null); setClassPickerOpen(false);
                }}>
                  <Text style={styles.editModalClassText}>{c.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={styles.editModalCloseBtn} onPress={()=> { setClassPickerOpen(false); setClassPickerTarget(null); }}>
              <Text style={styles.editModalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
      <View style={styles.bottomNav}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.navBtn, activeTab==='stats' && styles.navBtnActive]}
          onPress={()=> setActiveTab('stats')}
        >
          <Text style={[styles.navBtnText, activeTab==='stats' && styles.navBtnTextActive]}>Stats</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.navBtn, activeTab==='spells' && styles.navBtnActive]}
          onPress={()=> setActiveTab('spells')}
        >
          <Text style={[styles.navBtnText, activeTab==='spells' && styles.navBtnTextActive]}>Spells</Text>
        </TouchableOpacity>
      </View>
    </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex:1, backgroundColor: Colors.parchmentBg },
  container: { flex:1, padding:16, paddingTop:48 },
  center: { flex:1, alignItems:'center', justifyContent:'center' },
  headerRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', marginBottom:12 },
  headerTitleWrap: { flexGrow:1, flexShrink:1, alignItems:'center', justifyContent:'center' },
  sideSlotLeft: { width:70, alignItems:'flex-start' },
  sideSlotRight: { width:70, alignItems:'flex-end' },
  sideBtnArea: { paddingHorizontal:4, paddingVertical:4 },
  back: { fontSize:16, color: Colors.accent },
  title: { fontSize:24, fontWeight:'700', color: Colors.ink },
  subtitle: { color:'#5a4a28', marginBottom:16, fontStyle:'italic' },
  topRow: { flexDirection:'row', alignItems:'flex-start', gap:16 },
  leftColumn: { width:110, gap:8 },
  proficiencyBadge: { backgroundColor: Colors.accent, color:'#fdf6e3', textAlign:'center', paddingVertical:6, borderRadius:8, fontSize:14, fontWeight:'700', letterSpacing:1, borderWidth:1, borderColor: Colors.accentAlt },
  abilityColumn: { flexDirection:'column', gap:6, width:96 },
  abilityBox: { backgroundColor: Colors.card, borderRadius:8, borderWidth:1, borderColor: Colors.cardBorder, paddingVertical:6, paddingHorizontal:8, alignItems:'center' },
  abilityHeaderRow: { flexDirection:'row', width:'100%', justifyContent:'space-between', alignItems:'center', marginBottom:2 },
  abilityAbbr: { fontSize:14, fontWeight:'700', color: Colors.ink },
  abilityScore: { fontSize:20, fontWeight:'700', letterSpacing:0.5, color: Colors.ink },
  abilityModMini: { fontSize:12, fontWeight:'600', color: Colors.accent },
  abilityMod: { marginTop:2, fontSize:14, fontWeight:'600', color:'#2c3e50' },
  hpBox: { backgroundColor: Colors.accent, paddingHorizontal:10, paddingVertical:6, borderRadius:8, alignItems:'center', minWidth:60 },
  hpLabel: { color:'#ecf0f1', fontSize:10, fontWeight:'600', letterSpacing:1 },
  hpValue: { color:'#ecf0f1', fontSize:18, fontWeight:'700', marginTop:2 },
  hpPanel: { flex:1, backgroundColor: Colors.card, borderRadius:12, borderWidth:1, borderColor: Colors.cardBorder, padding:12, gap:8 },
  hpPanelHeader: { flexDirection:'row', justifyContent:'space-between', alignItems:'center' },
  hpPanelTitle: { fontSize:16, fontWeight:'700' },
  hpCurrent: { fontSize:22, fontWeight:'700', textAlign:'center' },
  hpControlsRow: { flexDirection:'row', alignItems:'center', gap:8 },
  hpInput: { borderWidth:1, borderColor: Colors.cardBorder, backgroundColor: Colors.parchmentAlt, borderRadius:6, paddingHorizontal:10, paddingVertical:6, width:70, textAlign:'center', color: Colors.ink },
  hpBtn: { flex:1, paddingVertical:10, borderRadius:6, alignItems:'center' },
  hpBtnText: { color:'#fff', fontWeight:'600' },
  damageBtn: { backgroundColor: Colors.danger },
  healBtn: { backgroundColor: Colors.accentAlt },
  hpBtnDisabled: { opacity:0.5 },
  resetBtn: { paddingHorizontal:10, paddingVertical:4, borderRadius:6, backgroundColor: Colors.accent },
  resetBtnText: { color:'#ecf0f1', fontSize:12, fontWeight:'600' },
  deathSavesBox: { marginTop:8, paddingTop:8, borderTopWidth:1, borderTopColor:'#eee', gap:8 },
  deathTitle: { fontSize:14, fontWeight:'700', textAlign:'center' },
  deathRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between' },
  deathRowLabel: { fontSize:12, fontWeight:'600', width:70 },
  deathCirclesRow: { flexDirection:'row', gap:8, flex:1, justifyContent:'flex-end' },
  deathCircle: { width:26, height:26, borderRadius:13, borderWidth:2, borderColor: Colors.cardBorder, backgroundColor:'transparent' },
  deathCircleSuccess: { backgroundColor:'#2ecc71', borderColor:'#27ae60' },
  deathCircleFailure: { backgroundColor:'#e74c3c', borderColor:'#c0392b' },
  hitDiceSection: { marginTop:12, borderTopWidth:1, borderTopColor:'#eee', paddingTop:8, gap:6 },
  hitDiceTitle: { fontSize:14, fontWeight:'700' },
  hitDiceRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between' },
  hitDiceLabel: { fontSize:12, fontWeight:'600' },
  hitDiceControls: { flexDirection:'row', alignItems:'center', gap:8 },
  hdBtn: { backgroundColor: Colors.accent, paddingHorizontal:10, paddingVertical:4, borderRadius:6, borderWidth:1, borderColor: Colors.accentAlt },
  hdBtnDisabled: { opacity:0.4 },
  hdBtnText: { color:'#fff', fontWeight:'700', fontSize:16 },
  hitDiceCount: { fontSize:12, fontWeight:'600', minWidth:48, textAlign:'center' },
  abilityBlock: { display:'none' },
  proficiencyLabel: { display:'none' },
  abilityRowWrap: { display:'none' },
  bottomNav: { position:'absolute', left:0, right:0, bottom:0, flexDirection:'row', borderTopWidth:1, borderTopColor: Colors.cardBorder, backgroundColor: Colors.card },
  navBtn: { flex:1, paddingVertical:14, alignItems:'center' },
  navBtnActive: { backgroundColor: Colors.accent },
  navBtnText: { fontSize:14, fontWeight:'600', color: Colors.ink },
  navBtnTextActive: { color:'#fdf6e3' },
  // Spell slots
  spellSlotsSection: { marginTop:12, borderTopWidth:1, borderTopColor:'#eee', paddingTop:8, gap:6 },
  spellSlotsTitle: { fontSize:14, fontWeight:'700' },
  spellSlotRow: { flexDirection:'row', alignItems:'center', justifyContent:'space-between' },
  spellSlotLevel: { fontSize:12, fontWeight:'600' },
  spellSlotControls: { flexDirection:'row', alignItems:'center', gap:8 },
  slotBtn: { backgroundColor: Colors.accent, paddingHorizontal:10, paddingVertical:4, borderRadius:6, borderWidth:1, borderColor: Colors.accentAlt },
  slotBtnDisabled: { opacity:0.4 },
  slotBtnText: { color:'#fff', fontWeight:'700', fontSize:16 },
  spellSlotCount: { fontSize:12, fontWeight:'600', minWidth:60, textAlign:'center' },
  // Spells list
  spellCard: { borderWidth:1, borderColor: Colors.cardBorder, borderRadius:10, backgroundColor: Colors.card, marginBottom:8, overflow:'hidden', shadowColor:'#000', shadowOpacity:0.08, shadowOffset:{width:0,height:2}, shadowRadius:3, elevation:1 },
  spellHeader: { paddingHorizontal:12, paddingVertical:10, flexDirection:'row', justifyContent:'space-between', alignItems:'center' },
  spellName: { fontSize:14, fontWeight:'700', flex:1, paddingRight:8 },
  spellMeta: { fontSize:11, fontWeight:'600', color:'#5a4a28' },
  spellBody: { paddingHorizontal:12, paddingBottom:10, gap:6 },
  spellEntry: { fontSize:12, lineHeight:16, color:'#333' },
  spellMetaBlock: { fontSize:11, fontWeight:'600', color:'#2c3e50', marginBottom:4 },
  searchInput: { borderWidth:1, borderColor: Colors.cardBorder, borderRadius:10, paddingHorizontal:12, paddingVertical:8, marginBottom:8, backgroundColor: Colors.parchmentAlt, color: Colors.ink, shadowColor:'#000', shadowOpacity:0.05, shadowOffset:{width:0,height:1}, shadowRadius:2 },
  knownSummary: { fontSize:12, color:'#555', marginBottom:8 },
  addBtn: { backgroundColor: Colors.accent, paddingHorizontal:10, paddingVertical:4, borderRadius:6, borderWidth:1, borderColor: Colors.accentAlt },
  addBtnDisabled: { opacity:0.4 },
  addBtnText: { color:'#fff', fontSize:12, fontWeight:'600' },
  removeBtn: { backgroundColor: Colors.danger, paddingHorizontal:10, paddingVertical:4, borderRadius:6, borderWidth:1, borderColor:'#5a130a' },
  removeBtnText: { color:'#fff', fontSize:12, fontWeight:'600' },
  editBtn: { fontSize:14, fontWeight:'600', color: Colors.accent },
  sectionHeading: { fontSize:16, fontWeight:'700' },
  editClassBlock: { borderWidth:1, borderColor:'#ddd', borderRadius:8, padding:8, backgroundColor:'#fff', gap:8 },
  editClassRow: { flexDirection:'row', alignItems:'center', gap:8 },
  startingToggle: { width:28, height:28, borderWidth:2, borderColor:'#666', borderRadius:6, alignItems:'center', justifyContent:'center' },
  startingToggleActive: { backgroundColor:'#2ecc71', borderColor:'#27ae60' },
  startingToggleMark: { color:'#fff', fontSize:16, fontWeight:'700' },
  classNameBox: { flex:1, borderWidth:1, borderColor:'#ccc', borderRadius:6, paddingHorizontal:10, paddingVertical:8, backgroundColor:'#f8f8f8' },
  classNameBoxText: { color:'#333', fontSize:14 },
  levelAdjustRow: { flexDirection:'row', alignItems:'center', gap:6 },
  levelAdjustBtn: { backgroundColor: Colors.accent, borderRadius:6, paddingHorizontal:10, paddingVertical:6, borderWidth:1, borderColor: Colors.accentAlt },
  levelAdjustBtnText: { color:'#fff', fontWeight:'700', fontSize:16 },
  levelValue: { minWidth:28, textAlign:'center', fontWeight:'700' },
  removeSmallBtn: { backgroundColor: Colors.danger, paddingHorizontal:10, paddingVertical:6, borderRadius:6, borderWidth:1, borderColor:'#5a130a' },
  removeSmallBtnText: { color:'#fff', fontWeight:'700' },
  subclassEditRow: { marginLeft:36, gap:6 },
  subclassEditLabel: { fontSize:12, fontWeight:'600', color:'#333' },
  subclassChipWrap: { flexDirection:'row', flexWrap:'wrap', gap:8 },
  subclassEditChip: { paddingHorizontal:10, paddingVertical:6, borderWidth:1, borderColor: Colors.cardBorder, borderRadius:18, backgroundColor: Colors.card },
  subclassEditChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accentAlt },
  subclassEditChipText: { fontSize:12, color: Colors.ink },
  subclassEditChipTextActive: { color:'#fdf6e3', fontWeight:'600' },
  subclassWarning: { fontSize:11, color:'#c0392b', fontWeight:'600' },
  addClassBtn: { backgroundColor: Colors.accent, paddingHorizontal:16, paddingVertical:10, borderRadius:8, borderWidth:1, borderColor: Colors.accentAlt },
  addClassBtnText: { color:'#fff', fontWeight:'700' },
  editAbilitiesRow: { flexDirection:'row', flexWrap:'wrap', gap:12 },
  editAbilityBox: { width:'30%', minWidth:90, alignItems:'center', gap:4 },
  editAbilityLabel: { fontSize:12, fontWeight:'700' },
  editAbilityInput: { borderWidth:1, borderColor: Colors.cardBorder, borderRadius:6, paddingVertical:6, paddingHorizontal:8, minWidth:60, textAlign:'center', backgroundColor: Colors.card, color: Colors.ink },
  saveEditBtn: { backgroundColor: Colors.accentAlt, paddingVertical:14, borderRadius:8, alignItems:'center', marginTop:8, borderWidth:1, borderColor: Colors.accent },
  saveEditBtnText: { color:'#fff', fontSize:16, fontWeight:'700' },
  editModalBackdrop: { position:'absolute', top:0, left:0, right:0, bottom:0, backgroundColor:'rgba(0,0,0,0.4)', justifyContent:'center', padding:24 },
  editModalCard: { backgroundColor: Colors.card, borderRadius:12, padding:16, gap:12, borderWidth:1, borderColor: Colors.cardBorder },
  editModalTitle: { fontSize:18, fontWeight:'700' },
  editModalClassRow: { paddingVertical:10, borderBottomWidth:1, borderBottomColor:'#eee' },
  editModalClassText: { fontSize:16 },
  editModalCloseBtn: { marginTop:8, backgroundColor: Colors.accent, paddingVertical:10, borderRadius:8, alignItems:'center', borderWidth:1, borderColor: Colors.accentAlt },
  editModalCloseText: { color:'#fff', fontWeight:'700' },
  // Spellcasting stats bar
  spellcastingStatsBar: { flexDirection:'row', gap:8, marginBottom:12 },
  spellcastingStatBox: { flex:1, backgroundColor: Colors.card, borderWidth:1, borderColor: Colors.cardBorder, paddingVertical:8, paddingHorizontal:6, borderRadius:8, alignItems:'center' },
  spellcastingStatLabel: { fontSize:10, fontWeight:'700', letterSpacing:1, color:'#555' },
  spellcastingStatValue: { fontSize:16, fontWeight:'700', color: Colors.accent, marginTop:2 },
});
