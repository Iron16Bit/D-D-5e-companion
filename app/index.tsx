import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, ImageBackground, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import GoldText from '../components/GoldText';
import { Character, deleteCharacter, getCharacters } from '../lib/characters';
import { Colors } from '../lib/theme';

export default function Index() {
  const router = useRouter();
  const [characters, setCharacters] = useState<Character[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    const data = await getCharacters();
    setCharacters(data.sort((a,b)=>a.name.localeCompare(b.name)));
    setLoading(false);
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [])
  );

  const onDelete = async (id: string) => {
    await deleteCharacter(id); // ignore result
    load();
  };

  return (
    <ImageBackground source={require('../assets/parchment-bg.png')} resizeMode="cover" style={styles.bg} imageStyle={{ opacity:0.6 }}>
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <GoldText size={30} accessibilityRole="header">Your Characters</GoldText>
        <TouchableOpacity style={styles.newBtn} onPress={()=> router.push('/new-character')}>
          <Text style={styles.newBtnText}>+ New</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={characters}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ListEmptyComponent={!loading ? <Text style={styles.empty}>No characters yet. Tap New.</Text> : null}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => router.push(`/character/${item.id}`)}>
              <Text style={styles.cardName}>{item.name}</Text>
              <Text style={styles.cardMeta}>
                {item.classes && item.classes.length > 1
                  ? item.classes.map(c => `${c.name} ${c.level}`).join(' / ') + ` (Total ${item.level})`
                  : `${item.class} • Level ${item.level}`}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onDelete(item.id)} style={styles.deleteBtn}>
              <Text style={{ color: '#fff', fontWeight: '600' }}>X</Text>
            </TouchableOpacity>
          </View>
        )}
        contentContainerStyle={{ paddingVertical: 8 }}
      />
    </View>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  bg: { flex:1, backgroundColor: Colors.parchmentBg },
  container: { flex: 1, paddingHorizontal: 16, paddingTop: 48 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  empty: { textAlign: 'center', marginTop: 40, color: Colors.ink, fontStyle:'italic' },
  newBtn: { backgroundColor: Colors.accent, paddingHorizontal:16, paddingVertical:10, borderRadius:8, borderWidth:1, borderColor: Colors.accentAlt },
  newBtnText: { color:'#fdf6e3', fontWeight:'700', letterSpacing:1 },
  card: { flexDirection: 'row', backgroundColor: Colors.card, borderWidth:1, borderColor: Colors.cardBorder, padding: 14, borderRadius: 14, marginHorizontal: 4, marginVertical: 6, alignItems: 'center', gap: 12, shadowColor:'#000', shadowOpacity:0.15, shadowOffset:{width:0,height:2}, shadowRadius:4, elevation:2 },
  cardName: { fontSize: 18, fontWeight: '700', color: Colors.ink, letterSpacing:0.5 },
  cardMeta: { color: '#5a4a28', marginTop: 4, fontSize:12 },
  deleteBtn: { backgroundColor: Colors.danger, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth:1, borderColor:'#5a130a' },
});

