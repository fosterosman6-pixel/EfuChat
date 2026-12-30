import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { mwk, onSale, priceNow, saveListing, subscribeListings, subscribeSavedIds, type Listing } from '../lib/market';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import { Icon, T } from './ui';

const PRICE_GREEN = '#064E2B';
const DELIVERY_PURPLE = '#6D28D9';
const CARD_BORDER = '#E5E7EB';
const GAP = 12;
const PAD = 16;

/**
 * Items for sale, as a two-column grid (2 rows at most) on the home feed.
 * Card: square photo with a save heart, then price, title, seller, delivery and Secure pay (only when enabled).
 */
export function MarketStrip() {
  const { profile } = useSession();
  const [items, setItems] = useState<Listing[] | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  useEffect(() => subscribeListings('all', (l) => setItems(l.slice(0, 4))), []);
  useEffect(() => (profile?.uid ? subscribeSavedIds(profile.uid, setSaved) : undefined), [profile?.uid]);
  if (!items || items.length === 0) return null;
  return (
    <View style={{ backgroundColor: '#FFFFFF', paddingTop: 12, paddingBottom: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD }}>
        <Icon name="tag" color={colors.navy} size={20} />
        <T style={{ flex: 1, marginLeft: 8, fontSize: 20, fontFamily: fonts.display, color: colors.navy }}>Market near you</T>
        <Pressable accessibilityRole="button" accessibilityLabel="See the whole market" onPress={() => router.push('/market')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.lime600 }}>See all</T>
          <Icon name="chev" color={colors.lime600} size={16} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: PAD }}>
        {items.map((l) => (
          <View key={l.id} style={{ width: '50%', flexGrow: 0, paddingHorizontal: GAP / 2, paddingBottom: GAP, flexBasis: '50%' }}>
            <ListingCard l={l} saved={saved.has(l.id)} uid={profile?.uid} />
          </View>
        ))}
      </View>
    </View>
  );
}

function ListingCard({ l, saved, uid }: { l: Listing; saved: boolean; uid?: string }) {
  const open = () => router.push({ pathname: '/market/[id]', params: { id: l.id } });
  return (
    <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: CARD_BORDER, borderRadius: 12, overflow: 'hidden', flex: 1, minHeight: 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${l.title}, ${mwk(priceNow(l))}, ${l.town}`} onPress={open} style={{ flex: 1 }}>
        <View style={{ aspectRatio: 1, backgroundColor: colors.lime100 }}>
          {l.cover ? <Image source={{ uri: l.cover }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
        </View>
        <View style={{ padding: 12, flex: 1 }}>
          <T style={{ fontSize: 16, fontFamily: fonts.display, color: PRICE_GREEN }}>{mwk(priceNow(l))}</T>
          {onSale(l) && <T style={{ fontSize: 13, color: colors.muted, textDecorationLine: 'line-through' }}>{mwk(l.priceMWK)}</T>}
          <T style={{ fontSize: 14, color: '#111827', marginTop: 4, lineHeight: 19 }} numberOfLines={2}>{l.title}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 }}>
            {l.seller.verified && <Icon name="verified" color={colors.verified} size={14} />}
            <T style={{ fontSize: 12, color: colors.muted, flexShrink: 1 }} numberOfLines={1}>{l.seller.name}</T>
          </View>
          {l.matolaDelivery && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
              <Icon name="truck" color={DELIVERY_PURPLE} size={13} />
              <T style={{ fontSize: 12, fontFamily: fonts.bold, color: DELIVERY_PURPLE }}>Delivery available</T>
            </View>
          )}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={saved ? 'Remove from saved' : 'Save'}
        accessibilityState={{ selected: saved }}
        hitSlop={6}
        disabled={!uid}
        onPress={() => uid && saveListing(uid, l.id, !saved).catch(() => {})}
        style={{ position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="heart" color={saved ? '#DC2626' : '#64748B'} size={18} />
      </Pressable>
    </View>
  );
}
