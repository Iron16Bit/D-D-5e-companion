import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Button, FlatList, ImageBackground, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import GoldText from '../components/GoldText';
import { addCharacter } from '../lib/characters';
import { getAllClasses } from '../lib/classData';
import { getAvailableSubclasses, needsSubclassSelection, subclassRequirementForClass } from '../lib/subclasses';
import { Colors } from '../lib/theme';
// Ability score abbreviations
const ABILITIES = ['STR','DEX','CON','INT','WIS','CHA'];

export default function NewCharacterScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const classes = getAllClasses();
  type Entry = { id: string; name: string; level: number; subclass?: string };
  const [entries, setEntries] = useState<Entry[]>([{ id: '0', name: classes[0]?.name ?? '', level: 1 }]);
  const [startingId, setStartingId] = useState('0');
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<string | null>(null);
  const [abilityScores, setAbilityScores] = useState<Record<string,string>>({ STR:'10', DEX:'10', CON:'10', INT:'10', WIS:'10', CHA:'10' });
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideSub = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showListener = Keyboard.addListener(showSub, (e) => {
      setKeyboardHeight(e.endCoordinates?.height || 0);
    });
    const hideListener = Keyboard.addListener(hideSub, () => setKeyboardHeight(0));
    return () => {
      showListener.remove();
      hideListener.remove();
    };
  }, []);

  const clampLevel = (v: number) => Math.min(20, Math.max(1, v));
  const totalLevels = entries.reduce((s,e)=>s+e.level,0);
  const remaining = 20 - totalLevels;

  const onSave = async () => {
    if (!name.trim()) {
      Alert.alert('Name required');
      return;
    }
    if (entries.some(e => !e.name)) {
      Alert.alert('Each class entry needs a class');
      return;
    }
    // No duplicate classes allowed
    const classNames = entries.map(e => e.name);
    const dup = classNames.find((n,i)=> classNames.indexOf(n)!==i);
    if (dup) {
      Alert.alert('Duplicate class', `Class ${dup} selected multiple times.`);
      return;
    }
    if (totalLevels < 1 || totalLevels > 20) {
      Alert.alert('Total levels must be between 1 and 20');
      return;
    }
    // Validate ability scores min 3 (blank -> 0 not allowed)
    for (const ab of ABILITIES) {
      const raw = abilityScores[ab];
      const num = parseInt(raw || '0',10) || 0;
      if (num < 3) {
        Alert.alert('Invalid Ability Score', `${ab} must be at least 3`);
        return;
      }
    }
    // Subclass required checks
    for (const e of entries) {
      if (needsSubclassSelection(e.name, e.level, e.subclass)) {
        Alert.alert('Subclass Required', `${e.name} level ${e.level} requires choosing a subclass.`);
        return;
      }
    }
    // validate startingId still present
    if (!entries.find(e => e.id === startingId)) {
      setStartingId(entries[0].id);
    }
    setSaving(true);
    try {
      // Reorder entries so starting class is first
      const ordered = [...entries].sort((a,b)=> a.id===startingId ? -1 : b.id===startingId ? 1 : 0);
  // Prepare numeric ability scores (non-negative, blank -> 0)
  const scores: Record<string, number> = {};
  ABILITIES.forEach(ab => { const v = parseInt(abilityScores[ab] || '0',10); scores[ab] = isNaN(v) || v < 3 ? 3 : v; });
  await addCharacter({ name: name.trim(), classes: ordered.map(e => ({ name: e.name, level: e.level, subclass: e.subclass })), abilityScores: scores });
      router.back();
    } catch (e: any) {
      console.warn('Add character failed', e);
      Alert.alert('Failed to save character', e?.message || 'Unknown error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ImageBackground source={require('../assets/parchment-bg.png')} resizeMode="cover" style={styles.bg} imageStyle={{ opacity:0.6 }}>
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
    >
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 120 + keyboardHeight }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <GoldText size={30}>New Character</GoldText>
        <TextInput
          style={styles.input}
          placeholder="Name"
          value={name}
          onChangeText={setName}
        />
        <Text style={styles.sectionLabel}>Classes (Total Levels: {totalLevels}/20)</Text>
        {entries.map(entry => {
          const req = subclassRequirementForClass(entry.name);
            const showSubclassPicker = req ? entry.level >= req.level : false;
            const needsSub = needsSubclassSelection(entry.name, entry.level, entry.subclass); // still used for validation warning styling if desired later
            const subs = showSubclassPicker ? getAvailableSubclasses(entry.name) : [];
          return (
            <View key={entry.id} style={styles.classBlock}>
              <View style={styles.classEntryRow}>
                <TouchableOpacity
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: startingId === entry.id }}
                  onPress={()=> setStartingId(entry.id)}
                  style={[styles.checkbox, startingId === entry.id && styles.checkboxChecked]}
                >
                  {startingId === entry.id && <Text style={styles.checkboxMark}>★</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={[styles.input, { flex:1 }]} onPress={() => { setPickerTarget(entry.id); setPickerOpen(true); }}>
                  <Text style={{ color: entry.name ? '#000':'#888' }}>{entry.name || 'Select Class'}</Text>
                </TouchableOpacity>
                <View style={styles.levelRow}>
                  <TouchableOpacity style={styles.levelBtn} onPress={() => setEntries(es => es.map(e => e.id===entry.id ? { ...e, level: clampLevel(e.level-1)}: e))} disabled={entry.level <=1}>
                    <Text style={styles.levelBtnText}>-</Text>
                  </TouchableOpacity>
                  <TextInput
                    style={[styles.input,{ width:60 }]}
                    keyboardType="number-pad"
                    value={String(entry.level)}
                    onChangeText={(txt)=>{
                      const cleaned = txt.replace(/[^0-9]/g,'');
                      const num = clampLevel(parseInt(cleaned || '1',10));
                      setEntries(es=> es.map(e=> e.id===entry.id ? { ...e, level: num }: e));
                    }}
                    onBlur={()=> setEntries(es=> es.map(e=> e.id===entry.id ? { ...e, level: clampLevel(e.level)}: e))}
                  />
                  <TouchableOpacity style={styles.levelBtn} onPress={() => setEntries(es => es.map(e => e.id===entry.id ? { ...e, level: clampLevel(e.level+1)}: e))} disabled={totalLevels >=20}>
                    <Text style={styles.levelBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
                {entries.length > 1 && (
                  <TouchableOpacity onPress={() => setEntries(es => {
                    const filtered = es.filter(e => e.id !== entry.id);
                    if (startingId === entry.id && filtered.length) setStartingId(filtered[0].id);
                    return filtered;
                  })} style={styles.removeBtn}>
                    <Text style={{ color:'#fff' }}>✕</Text>
                  </TouchableOpacity>
                )}
              </View>
              {/* Subclass picker stays visible after selection (shows once level threshold reached) */}
              {showSubclassPicker && (
                <View style={styles.subclassPickerBlock}>
                  <Text style={styles.subclassLabel}>Subclass</Text>
                  <View style={styles.subclassChipsRow}>
                    {subs.map(sc => (
                      <TouchableOpacity
                        key={sc.name}
                        onPress={() => setEntries(es => es.map(x => x.id===entry.id ? { ...x, subclass: sc.name } : x))}
                        style={[styles.subclassChip, entry.subclass===sc.name && styles.subclassChipActive]}
                      >
                        <Text style={[styles.subclassChipText, entry.subclass===sc.name && styles.subclassChipTextActive]}>{sc.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {entry.subclass && <Text style={styles.selectedSubclassText}>Selected: {entry.subclass}</Text>}
                  {!entry.subclass && needsSub && <Text style={{ fontSize:11, color:'#c0392b' }}>Select a subclass</Text>}
                </View>
              )}
            </View>
          );
        })}
        <View style={{ flexDirection:'row', gap:12 }}>
          <Button title="Add Class" onPress={()=> {
            if (totalLevels >=20) return;
            setEntries(es => [...es, { id: String(Date.now()), name: '', level: 1 }]);
          }} disabled={totalLevels >=20} />
        </View>

        <Text style={styles.sectionLabel}>Ability Scores</Text>
        <View style={styles.abilityGrid}>
          {ABILITIES.map((ab) => {
            const val = parseInt(abilityScores[ab] || '10', 10) || 10;
            return (
              <View key={ab} style={styles.abilityCell}>
                <View style={styles.abilityBoxUnified}>
                  <Text style={styles.abilityLabel}>{ab}</Text>
                  <View style={styles.abilityAdjustRow}>
                    <TouchableOpacity
                      style={[styles.abilityBtn, val <= 3 && styles.abilityBtnDisabled]}
                      disabled={val <= 3}
                      onPress={() => setAbilityScores(s => { const curr = parseInt(s[ab]||'10',10)||10; const next = Math.max(3, curr - 1); return { ...s, [ab]: String(next) }; })}
                      accessibilityLabel={`Decrease ${ab}`}
                    >
                      <Text style={styles.abilityBtnText}>-</Text>
                    </TouchableOpacity>
                    <View style={styles.abilityValueBox}><Text style={styles.abilityValueText}>{val}</Text></View>
                    <TouchableOpacity
                      style={[styles.abilityBtn, val >= 20 && styles.abilityBtnDisabled]}
                      disabled={val >= 20}
                      onPress={() => setAbilityScores(s => { const curr = parseInt(s[ab]||'10',10)||10; const next = Math.min(20, curr + 1); return { ...s, [ab]: String(next) }; })}
                      accessibilityLabel={`Increase ${ab}`}
                    >
                      <Text style={styles.abilityBtnText}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={pickerOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Select Class</Text>
            <FlatList
              data={classes}
              keyExtractor={(item) => item.index}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.classRow}
                  onPress={() => { if (pickerTarget){
                    setEntries(es=> es.map(e=> e.id===pickerTarget ? { ...e, name: item.name, subclass: undefined }: e));
                  } setPickerTarget(null); setPickerOpen(false); }}
                >
                  <Text style={styles.classRowText}>{item.name}</Text>
                </TouchableOpacity>
              )}
            />
            <Button title="Close" onPress={() => { setPickerTarget(null); setPickerOpen(false); }} />
          </View>
        </View>
      </Modal>
    <TouchableOpacity
        style={[styles.fab, (saving || totalLevels <1 || totalLevels>20) && styles.fabDisabled]}
        disabled={saving || totalLevels <1 || totalLevels>20}
        onPress={onSave}
        accessibilityLabel="Save Character"
      >
        <Text style={styles.fabText}>{saving ? 'Saving...' : 'Save'}</Text>
      </TouchableOpacity>
  </KeyboardAvoidingView>
  </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex:1, backgroundColor: Colors.parchmentBg },
  container: { flex: 1, padding: 24, gap: 12 },
  scrollContent: { paddingBottom: 120, gap: 12 },
  title: { fontSize: 24, fontWeight: '600', marginBottom: 12 },
  input: { borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.card, borderRadius: 8, padding: 10, color: Colors.ink },
  classBlock: { marginBottom: 8 },
  modalBackdrop: { flex:1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent:'center', padding:24 },
  modalCard: { backgroundColor:'#fff', borderRadius:12, maxHeight:'80%', padding:16, gap:12 },
  modalTitle: { fontSize:18, fontWeight:'600', marginBottom:4 },
  classRow: { paddingVertical:10, paddingHorizontal:8, borderBottomWidth:1, borderBottomColor:'#eee' },
  classRowText: { fontSize:16 },
  levelRow: { flexDirection:'row', alignItems:'center', gap:8 },
  levelBtn: { borderWidth:1, borderColor: Colors.cardBorder, borderRadius:6, paddingHorizontal:14, paddingVertical:10, backgroundColor: Colors.card },
  levelBtnText: { fontSize:18, fontWeight:'600' },
  sectionLabel: { fontSize:16, fontWeight:'700', marginTop:8, color: Colors.ink },
  classEntryRow: { flexDirection:'row', alignItems:'center', gap:8 },
  removeBtn: { backgroundColor: Colors.danger, paddingHorizontal:10, paddingVertical:10, borderRadius:8, borderWidth:1, borderColor:'#5a130a' },
  checkbox: { width:28, height:28, borderWidth:2, borderColor: Colors.accentAlt, borderRadius:6, alignItems:'center', justifyContent:'center', backgroundColor: Colors.card },
  checkboxChecked: { backgroundColor: Colors.accent, borderColor: Colors.accentAlt },
  checkboxMark: { color:'#fff', fontSize:16, fontWeight:'700' },
  abilityGrid: { flexDirection:'row', flexWrap:'wrap', marginTop:4, marginHorizontal:-6 },
  abilityCell: { width:'50%', paddingHorizontal:6, marginBottom:12, alignItems:'center' },
  abilityBoxUnified: { width:'100%', backgroundColor: Colors.card, borderWidth:1, borderColor: Colors.cardBorder, borderRadius:10, paddingVertical:6, paddingHorizontal:8, alignItems:'center' },
  abilityLabel: { fontWeight:'700', fontSize:14, color: Colors.ink, textAlign:'center', marginBottom:4 },
  abilityAdjustRow: { flexDirection:'row', alignItems:'center', justifyContent:'center', paddingVertical:4, paddingHorizontal:4, width:'100%', backgroundColor:'transparent' },
  abilityBtn: { backgroundColor: Colors.accent, borderRadius:6, paddingVertical:4, paddingHorizontal:10, borderWidth:1, borderColor: Colors.accentAlt },
  abilityBtnDisabled: { opacity:0.4 },
  abilityBtnText: { color:'#fff', fontSize:16, fontWeight:'700' },
  abilityValueBox: { minWidth:46, marginHorizontal:6, paddingVertical:4, paddingHorizontal:4, borderRadius:6, backgroundColor: Colors.parchmentAlt, borderWidth:1, borderColor: Colors.cardBorder, alignItems:'center' },
  abilityValueText: { fontSize:16, fontWeight:'700', color: Colors.ink },
  fab: { position:'absolute', bottom:24, right:24, backgroundColor: Colors.accent, paddingHorizontal:24, paddingVertical:14, borderRadius:30, elevation:3, borderWidth:1, borderColor: Colors.accentAlt },
  fabDisabled: { opacity:0.5 },
  fabText: { color:'#fff', fontSize:16, fontWeight:'700' },
  subclassPickerBlock: { marginTop:6, marginLeft:36, gap:6 },
  subclassLabel: { fontSize:12, fontWeight:'700', color:'#333' },
  subclassChipsRow: { flexDirection:'row', flexWrap:'wrap', gap:8 },
  subclassChip: { paddingHorizontal:12, paddingVertical:6, borderRadius:18, borderWidth:1, borderColor: Colors.cardBorder, backgroundColor: Colors.card },
  subclassChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accentAlt },
  subclassChipText: { fontSize:12, color: Colors.ink },
  subclassChipTextActive: { color:'#fdf6e3', fontWeight:'600' },
  selectedSubclassText: { fontSize:11, color:'#2c3e50', fontWeight:'600' },
});
