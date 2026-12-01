import { useRef, useState } from 'react';
import { Image, Modal, PanResponder, Pressable, Share, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../lib/theme';
import { shareLink } from '../lib/links';
import { Icon, T } from './ui';

const MIN = 1;
const MAX = 4;
const dist = (e: GestureResponderEvent) => {
  const [a, b] = e.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};

/** A photo you can pinch to zoom, drag when zoomed, and double-tap to zoom in or out. */
export function ZoomImage({ uri, label, size }: { uri: string; label: string; size: number }) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const g = useRef({ startDist: 0, startScale: 1, startPan: { x: 0, y: 0 }, lastTap: 0 }).current;
  const live = useRef({ scale: 1, pan: { x: 0, y: 0 } }).current;
  live.scale = scale;
  live.pan = pan;

  const clampPan = (p: { x: number; y: number }, s: number) => {
    const lim = (size * (s - 1)) / 2;
    return { x: Math.max(-lim, Math.min(lim, p.x)), y: Math.max(-lim, Math.min(lim, p.y)) };
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        g.startScale = live.scale;
        g.startPan = live.pan;
        g.startDist = e.nativeEvent.touches.length >= 2 ? dist(e) : 0;
        const now = Date.now();
        if (e.nativeEvent.touches.length === 1 && now - g.lastTap < 280) {
          const next = live.scale > 1.2 ? 1 : 2.2;
          setScale(next);
          setPan({ x: 0, y: 0 });
          g.lastTap = 0;
        } else g.lastTap = now;
      },
      onPanResponderMove: (e, s) => {
        if (e.nativeEvent.touches.length >= 2) {
          if (!g.startDist) {
            g.startDist = dist(e);
            g.startScale = live.scale;
          }
          const next = Math.max(MIN, Math.min(MAX, (g.startScale * dist(e)) / g.startDist));
          setScale(next);
          setPan((p) => clampPan(p, next));
        } else if (live.scale > 1) {
          setPan(clampPan({ x: g.startPan.x + s.dx, y: g.startPan.y + s.dy }, live.scale));
        }
      },
      onPanResponderRelease: () => {
        g.startDist = 0;
        if (live.scale < 1.05) {
          setScale(1);
          setPan({ x: 0, y: 0 });
        }
      },
    }),
  ).current;

  return (
    <View {...responder.panHandlers} style={{ width: size, height: size, overflow: 'hidden', borderRadius: 28 }}>
      <Image
        source={{ uri }}
        accessibilityLabel={label}
        resizeMode="cover"
        style={{ width: size, height: size, transform: [{ translateX: pan.x }, { translateY: pan.y }, { scale }] }}
      />
      {scale > 1.05 && (
        <View style={{ position: 'absolute', top: 10, alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(10,34,83,0.7)' }}>
          <T style={{ color: '#FFFFFF', fontSize: 13, fontFamily: fonts.bold }}>{`Zoom ${scale.toFixed(1)}x`}</T>
        </View>
      )}
    </View>
  );
}

/** Full-screen profile photo: pinch to zoom, and Change (my own) / Share. */
export function PhotoViewer({ uri, name, uid, visible, onClose, onChange }: { uri?: string | null; name: string; uid?: string; visible: boolean; onClose: () => void; onChange?: () => void }) {
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState(0);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(6,18,46,0.94)', paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}>
          <T style={{ flex: 1, color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 19 }} numberOfLines={1}>{name}</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" color="#FFFFFF" size={24} />
          </Pressable>
        </View>
        <T style={{ color: colors.soft, textAlign: 'center', marginTop: 8, fontSize: 14 }}>Pinch to zoom · double-tap to zoom in</T>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={(e) => setBox(Math.min(e.nativeEvent.layout.width - 32, e.nativeEvent.layout.height - 16))}>
          {uri && box > 0 ? (
            <ZoomImage uri={uri} label={`${name}'s photo`} size={box} />
          ) : (
            <T style={{ color: colors.soft }}>{uri ? '' : 'No photo yet'}</T>
          )}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginHorizontal: 16, paddingVertical: 12, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.1)' }}>
          {onChange && <Act icon="camera" label="Change photo" onPress={onChange} />}
          <Act icon="share" label="Share profile" onPress={() => Share.share({ message: `${name} is on EfuChat${uid ? `\n${shareLink.user(uid)}` : ''}` }).catch(() => {})} />
          <Act icon="close" label="Close" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function Act({ icon, label, onPress }: { icon: 'camera' | 'share' | 'close'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ alignItems: 'center', gap: 6, minWidth: 90, paddingVertical: 4 }}>
      <Icon name={icon} color="#FFFFFF" size={26} />
      <T style={{ color: '#FFFFFF', fontSize: 15, fontFamily: fonts.bold }}>{label}</T>
    </Pressable>
  );
}
