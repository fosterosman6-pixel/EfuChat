import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { CATEGORIES, mwk, onSale, priceNow, subscribeListings, type Listing } from '../lib/market';
import { colors, fonts } from '../lib/theme';
import { Icon, T } from './ui';

/** Items for sale, in a row you swipe sideways (like the reels row). Hidden when nothing is listed. */
export function MarketStrip() {
  const [items, setItems] = useState<Listing[] | null>(null);
  useEffect(() => subscribeListings('all', (l) => setItems(l.slice(0, 12))), []);
  if (!items || items.length === 0) return null;
  return (
    <View style={{ backgroundColor: '#FFFFFF', paddingTop: 12, paddingBottom: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}>
        <Icon name="tag" color={colors.navy} size={20} />
        <T style={{ flex: 1, marginLeft: 8, fontSize: 20, fontFamily: fonts.display, color: colors.navy }}>Market near you</T>
        <Pressable accessibilityRole="button" accessibilityLabel="See the whole market" onPress={() => router.push('/market')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.lime600 }}>See all</T>
          <Icon name="chev" color={colors.lime600} size={16} />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 12 }}>
        {items.map((l) => (
          <Pressable
            key={l.id}
            accessibilityRole="button"
            accessibilityLabel={`${l.title}, ${mwk(priceNow(l))}, ${l.town}`}
            onPress={() => router.push({ pathname: '/market/[id]', params: { id: l.id } })}
            style={{ width: 150, backgroundColor: '#FFFFFF', borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}
          >
            <View style={{ aspectRatio: 1.3, backgroundColor: colors.lime100 }}>
              {l.cover ? <Image source={{ uri: l.cover }} style={{ width: '100%', height: '100%' }} /> : null}
            </View>
            <View style={{ padding: 10, gap: 3 }}>
              <T style={{ fontSize: 16, fontFamily: fonts.display, color: '#15803D' }}>{mwk(priceNow(l))}</T>
              {onSale(l) && <T style={{ fontSize: 14, color: colors.muted, textDecorationLine: 'line-through' }}>{mwk(l.priceMWK)}</T>}
              <T style={{ fontSize: 15, fontFamily: fonts.bold }} numberOfLines={1}>{l.title}</T>
              <T style={{ fontSize: 14, color: colors.muted }} numberOfLines={1}>{l.town}</T>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
