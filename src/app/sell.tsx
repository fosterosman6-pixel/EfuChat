import { dialog } from '../components/Dialog';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { doc, getDoc } from '@react-native-firebase/firestore';
import { db } from '../lib/firebase';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Header, Icon, T, ScaledTextInput } from '../components/ui';
import { nearestTown } from '../lib/towns';
import { DEFAULT_SELL_OPTIONS, SellOptionsForm, sellOptionsValid } from '../components/SellOptionsForm';
import { canPickup, CATEGORIES, createListing, itemsLeft, listingPhoto, onSale, saveListingEdit, takesCash, type Category, type Condition, type EditPhoto, type Listing, type SellOptions } from '../lib/market';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';

const CONDITIONS: { id: Condition; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'like_new', label: 'Like new' },
  { id: 'used', label: 'Used' },
];

export default function Sell() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  /** With an id this screen edits my existing listing. */
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const [editing, setEditing] = useState<Listing | null>(null);
  const [photos, setPhotos] = useState<EditPhoto[]>([]);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [condition, setCondition] = useState<Condition>('used');
  const [town, setTown] = useState(profile?.town ?? '');
  const [locating, setLocating] = useState(false);
  // Fills the town from the phone's position (nearest town). The typed name still works.
  async function useDeviceLocation() {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') return dialog('Location is off', 'Allow location for EfuChat in your phone settings, or type the town.');
      const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const { town: near } = nearestTown(pos.coords.latitude, pos.coords.longitude);
      setTown(near.name);
    } catch {
      dialog('Could not find you', 'Type the town instead.');
    } finally {
      setLocating(false);
    }
  }
  const [description, setDescription] = useState('');
  const [opts, setOpts] = useState<SellOptions>(DEFAULT_SELL_OPTIONS);
  const [busy, setBusy] = useState(false);

  // Edit mode: load the listing and its photos into the form.
  useEffect(() => {
    if (!editId) return;
    getDoc(doc(db, 'listings', editId)).then(async (snap) => {
      if (!snap.exists()) return;
      const l = { id: snap.id, ...snap.data() } as Listing;
      setEditing(l);
      setTitle(l.title);
      setPrice(String(l.priceMWK));
      setCategory(l.category);
      setCondition(l.condition);
      setTown(l.town);
      setDescription(l.description ?? '');
      setOpts({
        quantity: Math.max(1, itemsLeft(l)),
        pickup: canPickup(l),
        matolaDelivery: !!l.matolaDelivery,
        cashPayment: takesCash(l),
        walletPayment: !!l.walletPayment,
        salePriceMWK: onSale(l) ? l.salePriceMWK! : 0,
        saleEndsAt: onSale(l) && l.saleEndsAt ? l.saleEndsAt.toDate() : null,
      });
      const loaded = await Promise.all(l.photos.map(async (pid) => ({ id: pid, uri: await listingPhoto(pid).catch(() => '') })));
      setPhotos(loaded.filter((p) => p.uri));
    }, () => dialog('Could not open', 'Check your connection and try again.'));
  }, [editId]);

  const priceNum = Number(price.replace(/[^\d]/g, ''));
  const ready = photos.length > 0 && title.trim().length >= 3 && priceNum > 0 && !!category && town.trim().length >= 2 && sellOptionsValid(opts, priceNum);

  async function addPhotos(source: 'camera' | 'gallery') {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return dialog('Permission needed', 'Allow access to add photos of your item.');
    const room = 6 - photos.length;
    const res =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 0.8 });
    if (!res.canceled) setPhotos([...photos, ...res.assets.map((a) => ({ uri: a.uri }))].slice(0, 6));
  }

  async function post() {
    if (!profile || !ready || !category) return;
    setBusy(true);
    try {
      if (editing) {
        await saveListingEdit(profile, editing, { title, description, priceMWK: priceNum, condition, town }, photos, opts);
        router.back();
        return;
      }
      const id = await createListing(profile, { title, description, priceMWK: priceNum, category, condition, town }, photos.map((p) => p.uri), opts);
      router.replace({ pathname: '/market/[id]', params: { id } });
    } catch (e) {
      dialog(editing ? 'Could not save' : 'Could not post', e instanceof Error ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
      <Header title={editId ? 'Edit item' : 'Sell an item'} onBack={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 24 }}>
        <View style={{ gap: 8 }}>
          <T style={label}>{`PHOTOS · ${photos.length} OF 6`}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {photos.map((p, i) => (
              <Pressable key={p.id ?? p.uri} accessibilityLabel={`Photo ${i + 1}, tap to remove`} onPress={() => (photos.length > 1 || !editing ? setPhotos(photos.filter((x) => x !== p)) : dialog('Keep one photo', 'An item needs at least one photo. Add another first.'))}>
                <Image source={{ uri: p.uri }} style={{ width: 84, height: 84, borderRadius: 14 }} />
                <View style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(10,34,83,0.8)', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" color="#FFFFFF" size={12} />
                </View>
                {i === 0 && <T style={{ position: 'absolute', left: 6, bottom: 4, fontSize: 10, fontFamily: fonts.bold, color: '#FFFFFF', backgroundColor: 'rgba(10,34,83,0.8)', paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' }}>Cover</T>}
              </Pressable>
            ))}
            {photos.length < 6 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add photos"
                onPress={() =>
                  dialog('Add photos', undefined, [
                    { text: 'From gallery', onPress: () => addPhotos('gallery') },
                    { text: 'Take a photo', onPress: () => addPhotos('camera') },
                    { text: 'Cancel', style: 'cancel' },
                  ])
                }
                style={{ width: 84, height: 84, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.line, alignItems: 'center', justifyContent: 'center', gap: 2 }}
              >
                <Icon name="camera" color={colors.navy} size={24} />
                <T style={{ fontSize: 12, fontFamily: fonts.bold }}>Add</T>
              </Pressable>
            )}
          </ScrollView>
        </View>

        <Input label="TITLE" value={title} onChange={(v) => setTitle(v.slice(0, 80))} placeholder="e.g. 3-seater sofa" />
        <Input label="PRICE (MWK)" value={price ? Number(price.replace(/[^\d]/g, '') || 0).toLocaleString('en-US') : ''} onChange={(v) => setPrice(v.replace(/[^\d]/g, '').slice(0, 8))} placeholder="e.g. 220,000" numeric />

        {!editId && <View style={{ gap: 8 }}>
          <T style={label}>CATEGORY</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
              <Chip key={c.id} label={c.label} on={category === c.id} onPress={() => setCategory(c.id as Category)} />
            ))}
          </View>
        </View>}

        <View style={{ gap: 8 }}>
          <T style={label}>CONDITION</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {CONDITIONS.map((c) => (
              <Chip key={c.id} label={c.label} on={condition === c.id} onPress={() => setCondition(c.id)} />
            ))}
          </View>
        </View>

        <Input label="LOCATION" value={town} onChange={(v) => setTown(v.slice(0, 40))} placeholder="e.g. Mangochi town" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Use my location for the town"
          disabled={locating}
          onPress={useDeviceLocation}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.lime }}
        >
          <Icon name="pin" color={colors.navy} size={18} />
          <T style={{ fontFamily: fonts.extrabold, fontSize: 15, color: colors.navy }}>{locating ? 'Finding your town…' : 'Use my location'}</T>
        </Pressable>
        <Input label="DESCRIPTION" value={description} onChange={(v) => setDescription(v.slice(0, 2000))} placeholder="Size, colour, any faults, where to pick up…" multiline />

        {!!profile && <SellOptionsForm uid={profile.uid} priceMWK={priceNum} value={opts} onChange={setOpts} />}
      </ScrollView>
      <View style={{ padding: 12, paddingBottom: insets.bottom + 12 }}>
        <Button title={editId ? (busy ? 'Saving…' : 'Save changes') : busy ? 'Posting…' : 'Post to Market'} onPress={post} loading={busy} disabled={!ready || (!!editId && !editing)} />
      </View>
    </KeyboardAvoidingView>
  );
}

const label = { fontSize: 12, fontFamily: fonts.bold, color: colors.muted, letterSpacing: 0.4 } as const;

function Input({ label: l, value, onChange, placeholder, numeric, multiline }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; numeric?: boolean; multiline?: boolean }) {
  return (
    <View style={{ gap: 8 }}>
      <T style={label}>{l}</T>
      <ScaledTextInput
        accessibilityLabel={l.toLowerCase()}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#8A93A8"
        keyboardType={numeric ? 'number-pad' : 'default'}
        multiline={multiline}
        style={{ minHeight: multiline ? 96 : 52, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface100, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: fonts.regular, color: colors.ink, textAlignVertical: multiline ? 'top' : 'center' }}
      />
    </View>
  );
}

function Chip({ label: l, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={onPress} style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? colors.navy : colors.line, backgroundColor: on ? colors.navy : '#FFFFFF' }}>
      <T style={{ fontFamily: fonts.bold, color: on ? '#FFFFFF' : colors.ink }}>{l}</T>
    </Pressable>
  );
}
