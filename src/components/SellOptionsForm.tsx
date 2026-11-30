import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { getPayout, OPERATOR_NAME, type Payout } from '../lib/money';
import { mwk, type SellOptions } from '../lib/market';
import { colors, fonts } from '../lib/theme';
import { Icon, ScaledTextInput, T } from './ui';
import { router } from 'expo-router';

export const DEFAULT_SELL_OPTIONS: SellOptions = {
  quantity: 1,
  pickup: true,
  matolaDelivery: false,
  cashPayment: true,
  walletPayment: false,
  salePriceMWK: 0,
  saleEndsAt: null,
};

const PCTS = [5, 10, 20];
const ENDS: { label: string; days: number | null }[] = [
  { label: 'No end', days: null },
  { label: '3 days', days: 3 },
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
];
const label = { fontSize: 12, fontFamily: fonts.bold, color: colors.muted, letterSpacing: 0.4 } as const;

/** Quantity, discount, how buyers pay and delivery. Used on Sell an item and on the seller's item page. */
export function SellOptionsForm({ uid, priceMWK, value, onChange, part = 'all' }: { uid: string; priceMWK: number; value: SellOptions; onChange: (v: SellOptions) => void; part?: 'all' | 'discount' }) {
  const [payout, setPayout] = useState<Payout | null | undefined>(undefined);
  const [own, setOwn] = useState(false);
  const [endDays, setEndDays] = useState<number | null>(() => (value.saleEndsAt ? Math.max(1, Math.ceil((value.saleEndsAt.getTime() - Date.now()) / 86400000)) : null));
  const set = (p: Partial<SellOptions>) => onChange({ ...value, ...p });

  useEffect(() => {
    if (uid) getPayout(uid).then(setPayout, () => setPayout(null));
  }, [uid]);

  const discountOn = value.salePriceMWK > 0;
  const pct = discountOn && priceMWK ? Math.round((1 - value.salePriceMWK / priceMWK) * 100) : 0;
  const pickPct = (p: number) => {
    setOwn(false);
    set({ salePriceMWK: Math.round((priceMWK * (100 - p)) / 100 / 10) * 10 });
  };
  const pickEnd = (days: number | null) => {
    setEndDays(days);
    set({ saleEndsAt: days ? new Date(Date.now() + days * 86400000) : null });
  };
  const badSale = discountOn && value.salePriceMWK >= priceMWK;

  return (
    <View style={{ gap: 16 }}>
      {/* Quantity */}
      {part === 'all' && <View style={{ gap: 8 }}>
        <T style={label}>QUANTITY AVAILABLE</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Step icon="minus" label="One less" onPress={() => set({ quantity: Math.max(1, value.quantity - 1) })} />
          <ScaledTextInput
            accessibilityLabel="Quantity available"
            value={String(value.quantity)}
            onChangeText={(v) => set({ quantity: Math.max(1, Math.min(9999, Number(v.replace(/\D/g, '')) || 1)) })}
            keyboardType="number-pad"
            style={{ width: 90, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface100, textAlign: 'center', fontSize: 20, fontFamily: fonts.extrabold, color: colors.ink }}
          />
          <Step icon="plus" label="One more" onPress={() => set({ quantity: Math.min(9999, value.quantity + 1) })} />
          <T style={{ flex: 1, fontSize: 14, color: colors.muted }}>{value.quantity === 1 ? 'Just one' : `${value.quantity} in stock`}</T>
        </View>
      </View>}

      {/* Discount */}
      <View style={{ gap: 10 }}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: discountOn }}
          onPress={() => (discountOn ? (set({ salePriceMWK: 0, saleEndsAt: null }), setEndDays(null), setOwn(false)) : priceMWK > 0 && pickPct(10))}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48 }}
        >
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: fonts.bold, fontSize: 16 }}>Add a discount</T>
            {!priceMWK && <T style={{ fontSize: 13, color: colors.muted }}>Enter the price first</T>}
          </View>
          <View style={{ width: 52, height: 30, borderRadius: 999, backgroundColor: discountOn ? colors.navy : colors.line, justifyContent: 'center', paddingHorizontal: 3 }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: discountOn ? colors.lime : '#FFFFFF', alignSelf: discountOn ? 'flex-end' : 'flex-start' }} />
          </View>
        </Pressable>
        {discountOn && (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PCTS.map((p) => (
                <Chip key={p} label={`${p}%`} on={!own && pct === p} onPress={() => pickPct(p)} />
              ))}
              <Chip label="Own price" on={own || !PCTS.includes(pct)} onPress={() => setOwn(true)} />
            </View>
            {(own || !PCTS.includes(pct)) && (
              <ScaledTextInput
                accessibilityLabel="Discount price in kwacha"
                value={value.salePriceMWK ? value.salePriceMWK.toLocaleString('en-US') : ''}
                onChangeText={(v) => set({ salePriceMWK: Number(v.replace(/\D/g, '').slice(0, 8)) || 0 })}
                keyboardType="number-pad"
                placeholder="New price, e.g. 198,000"
                placeholderTextColor="#8A93A8"
                style={{ minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface100, paddingHorizontal: 14, fontSize: 16, color: colors.ink }}
              />
            )}
            <View style={{ backgroundColor: badSale ? colors.dangerTint : colors.lime100, borderRadius: 14, padding: 12, gap: 2 }}>
              {badSale ? (
                <T style={{ color: colors.danger }}>The discount price must be lower than the normal price.</T>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                    <T style={{ fontSize: 14, color: colors.muted, textDecorationLine: 'line-through' }}>{mwk(priceMWK)}</T>
                    <T style={{ fontSize: 20, fontFamily: fonts.extrabold, color: colors.navy }}>{mwk(value.salePriceMWK)}</T>
                  </View>
                  <T style={{ fontSize: 13, color: colors.lime600, fontFamily: fonts.bold }}>{`Buyers save ${mwk(priceMWK - value.salePriceMWK)} (${pct}% off)`}</T>
                </>
              )}
            </View>
            <T style={label}>DISCOUNT ENDS</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {ENDS.map((e) => (
                <Chip key={e.label} label={e.label} on={endDays === e.days} onPress={() => pickEnd(e.days)} />
              ))}
            </View>
          </>
        )}
      </View>

      {part === 'all' && <>
      {/* Payment */}
      <View style={{ gap: 8 }}>
        <T style={label}>HOW BUYERS PAY</T>
        <Check on={value.cashPayment} title="Cash on pick-up or delivery" onPress={() => set({ cashPayment: !value.cashPayment })} />
        <Check
          on={value.walletPayment}
          title="Mobile money"
          sub={payout === undefined ? '' : payout ? `Buyers send to ${OPERATOR_NAME[payout.operator]} · ${payout.mobile}` : 'Add your receiving number in Wallet first'}
          onPress={() => (payout ? set({ walletPayment: !value.walletPayment }) : router.push('/wallet'))}
        />
        {!value.cashPayment && !value.walletPayment && <T style={{ color: colors.danger, fontSize: 13 }}>Choose at least one way to pay.</T>}
      </View>

      {/* Delivery */}
      <View style={{ gap: 8 }}>
        <T style={label}>DELIVERY</T>
        <Check on={value.pickup} title="Buyer picks up" onPress={() => set({ pickup: !value.pickup })} />
        <Check on={value.matolaDelivery} title="Matola delivery" sub="Buyer books a matola in EfuLogistix" onPress={() => set({ matolaDelivery: !value.matolaDelivery })} />
        {!value.pickup && !value.matolaDelivery && <T style={{ color: colors.danger, fontSize: 13 }}>Choose at least one way to get the item.</T>}
      </View>
      </>}
    </View>
  );
}

/** True when the options can be saved. */
export const sellOptionsValid = (o: SellOptions, priceMWK: number) =>
  (o.cashPayment || o.walletPayment) && (o.pickup || o.matolaDelivery) && o.quantity >= 1 && (!o.salePriceMWK || o.salePriceMWK < priceMWK);

function Step({ icon, label: l, onPress }: { icon: 'plus' | 'minus'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={l} onPress={onPress} style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
      <T style={{ color: '#FFFFFF', fontSize: 26, fontFamily: fonts.extrabold, lineHeight: 30 }}>{icon === 'plus' ? '+' : '−'}</T>
    </Pressable>
  );
}

function Chip({ label: l, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={onPress} style={{ paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: on ? colors.navy : colors.line, backgroundColor: on ? colors.navy : '#FFFFFF' }}>
      <T style={{ fontFamily: fonts.bold, color: on ? '#FFFFFF' : colors.ink }}>{l}</T>
    </Pressable>
  );
}

function Check({ on, title, sub, onPress }: { on: boolean; title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, padding: 12, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? colors.navy : colors.line, backgroundColor: '#FFFFFF' }}
    >
      <View style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: on ? colors.navy : '#FFFFFF', borderWidth: on ? 0 : 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' }}>
        {on && <Icon name="check" color={colors.lime} size={16} />}
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: fonts.bold, fontSize: 16 }}>{title}</T>
        {!!sub && <T style={{ fontSize: 13, color: colors.muted }}>{sub}</T>}
      </View>
    </Pressable>
  );
}
