import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Image, Pressable, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Header, Icon, IconButton, T } from '../components/ui';
import { mwk, priceNow, subscribeMyListings, type Listing } from '../lib/market';
import { getShop, openNow, ORDER_STATUS, subscribeOrders, type Order, type Shop, orderQty, orderTotal } from '../lib/orders';
import { useSession } from '../lib/session';
import { shareLink } from '../lib/links';
import { colors, fonts } from '../lib/theme';

type Tab = 'listings' | 'received' | 'placed';

const LISTING_STATUS: Record<Listing['status'], { label: string; bg: string; fg: string }> = {
  live: { label: 'On Market', bg: colors.lime100, fg: colors.lime600 },
  paused: { label: 'Paused', bg: colors.surface100, fg: colors.muted },
  sold: { label: 'Sold', bg: colors.navy, fg: '#FFFFFF' },
  removed: { label: 'Removed', bg: colors.dangerTint, fg: colors.danger },
};

/** My shop: my listings, orders people sent me, orders I placed, and my shop details. */
export default function MyShop() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('received');
  const [shop, setShop] = useState<Shop | null>(null);
  const [listings, setListings] = useState<Listing[] | null>(null);
  const [received, setReceived] = useState<Order[] | null>(null);
  const [placed, setPlaced] = useState<Order[] | null>(null);
  const me = profile?.uid ?? '';

  useEffect(() => {
    if (!me) return;
    getShop(me).then(setShop, () => {});
    const a = subscribeMyListings(me, setListings);
    const b = subscribeOrders(me, 'seller', setReceived);
    const c = subscribeOrders(me, 'buyer', setPlaced);
    return () => {
      a();
      b();
      c();
    };
  }, [me]);

  const fresh = (received ?? []).filter((o) => o.status === 'new').length;
  const toDeliver = (received ?? []).filter((o) => o.status === 'accepted').length;
  const sold = (received ?? []).filter((o) => o.status === 'delivered').length + (listings ?? []).filter((l) => l.status === 'sold').length;
  const shopName = shop?.name || `${profile?.name.split(' ')[0] ?? 'My'}'s shop`;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
      <Header
        title={shopName}
        subtitle={`${shop?.town || profile?.town || 'Set your town'} · ${(listings ?? []).filter((l) => l.status === 'live').length} on sale${openNow(shop) === null ? '' : openNow(shop) ? ' · Open now' : ' · Closed now'}`}
        onBack={() => router.back()}
        right={
          <View style={{ flexDirection: 'row' }}>
            <IconButton name="share" label="Share my shop" onPress={() => Share.share({ message: `Shop with ${shopName} on EfuChat Market${shop?.town ? ` (${shop.town})` : ''}.${profile ? `\n${shareLink.user(profile.uid)}` : ''}` }).catch(() => {})} />
            <IconButton name="edit" label="Edit shop" onPress={() => router.push('/shop-edit')} />
          </View>
        }
      />
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingTop: 12 }}>
        {(
          [
            ['listings', 'Listings'],
            ['received', fresh ? `Received · ${fresh}` : 'Received'],
            ['placed', 'Placed'],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === id }}
            onPress={() => setTab(id)}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: tab === id ? colors.navy : '#FFFFFF', borderWidth: tab === id ? 0 : 1, borderColor: colors.line }}
          >
            <T style={{ fontFamily: fonts.bold, color: tab === id ? '#FFFFFF' : colors.ink }}>{label}</T>
          </Pressable>
        ))}
      </View>

      {tab !== 'placed' && (
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 12 }}>
          {(
            [
              ['New', fresh, colors.ink],
              ['To deliver', toDeliver, colors.ink],
              ['Sold', sold, colors.lime600],
            ] as [string, number, string][]
          ).map(([k, v, c]) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={`${k}: ${v}`}
              onPress={() => setTab('received')}
              style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, gap: 6 }}
            >
              <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: k === 'Sold' ? colors.lime100 : colors.surface100, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={k === 'New' ? 'bell' : k === 'To deliver' ? 'truck' : 'bag'} color={k === 'Sold' ? colors.lime600 : colors.navy} size={20} />
              </View>
              <T style={{ fontSize: 15, color: colors.muted }}>{k}</T>
              <T style={{ fontSize: 28, fontFamily: fonts.extrabold, color: c }}>{String(v)}</T>
            </Pressable>
          ))}
        </View>
      )}

      {tab === 'listings' ? (
        <FlatList
          data={listings ?? []}
          keyExtractor={(l) => l.id}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: insets.bottom + 20 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', gap: 12, padding: 24 }}>
              <T style={{ color: colors.muted }}>{listings === null ? 'Loading…' : 'You have nothing for sale yet.'}</T>
              {listings !== null && <Button title="Sell an item" icon="plus" onPress={() => router.push('/sell')} />}
            </View>
          }
          renderItem={({ item }) => {
            const st = LISTING_STATUS[item.status];
            return (
              <Row cover={item.cover} title={item.title} sub={item.town} price={priceNow(item)} badge={st} onPress={() => router.push({ pathname: '/market/[id]', params: { id: item.id } })} />
            );
          }}
        />
      ) : (
        <FlatList
          data={(tab === 'received' ? received : placed) ?? []}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: insets.bottom + 20 }}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', gap: 8, padding: 24 }}>
              {(tab === 'received' ? received : placed) === null ? (
                <T style={{ color: colors.muted }}>Loading…</T>
              ) : (
                <>
                  <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
                    <Icon name="bag" color="#FFFFFF" size={56} />
                  </View>
                  <T style={{ color: colors.ink, textAlign: 'center', fontSize: 17, lineHeight: 25, marginTop: 6 }}>
                    {tab === 'received' ? 'No orders yet. When someone taps Buy now on your item, it shows here.' : "You haven't ordered anything yet. Find something in the Market."}
                  </T>
                  {tab === 'received' ? (
                    <>
                      <Button title="Add new listing" icon="plus" onPress={() => router.push('/sell')} style={{ alignSelf: 'stretch', marginTop: 8 }} />
                      <Pressable accessibilityRole="button" onPress={() => setTab('listings')} hitSlop={8} style={{ paddingVertical: 8 }}>
                        <T style={{ fontSize: 16, fontFamily: fonts.bold, color: colors.navy, textDecorationLine: 'underline' }}>View your listings</T>
                      </Pressable>
                    </>
                  ) : (
                    <Button title="Go to Market" icon="bag" onPress={() => router.push('/market')} style={{ alignSelf: 'stretch', marginTop: 8 }} />
                  )}
                </>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <Row
              cover={item.cover}
              title={item.title}
              sub={`${tab === 'received' ? item.buyerName : item.sellerName} · ${orderQty(item) > 1 ? `${orderQty(item)} items · ` : ''}${item.delivery === 'matola' ? 'Matola delivery' : 'Pick up'} · ${item.payment === 'mobile' ? 'Mobile money' : 'Pay on delivery'}`}
              price={orderTotal(item)}
              badge={ORDER_STATUS[item.status]}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}
            />
          )}
        />
      )}
    </View>
  );
}

function Row({ cover, title, sub, price, badge, onPress }: { cover?: string; title: string; sub: string; price: number; badge: { label: string; bg: string; fg: string }; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${badge.label}`} onPress={onPress} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 10 }}>
      <View style={{ width: 64, height: 64, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.lime100 }}>{cover ? <Image source={{ uri: cover }} style={{ width: 64, height: 64 }} /> : null}</View>
      <View style={{ flex: 1, gap: 3 }}>
        <T style={{ fontFamily: fonts.bold }} numberOfLines={1}>{title}</T>
        <T style={{ fontSize: 12, color: colors.muted }} numberOfLines={1}>{sub}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T style={{ fontFamily: fonts.extrabold, color: colors.navy }}>{mwk(price)}</T>
          <View style={{ paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999, backgroundColor: badge.bg }}>
            <T style={{ fontSize: 11, fontFamily: fonts.extrabold, color: badge.fg }}>{badge.label}</T>
          </View>
        </View>
      </View>
      <Icon name="chev" color={colors.muted} size={18} />
    </Pressable>
  );
}
