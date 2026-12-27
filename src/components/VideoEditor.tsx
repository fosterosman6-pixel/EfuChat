import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PanResponder, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cancelVideoEdit, editVideo, hasEdits, videoInfo, type VideoEdit, type VideoFilter, type VideoInfo } from '../../modules/efuchat-video-edit/src';
import type { IconName } from '../lib/icons';
import { colors, fonts } from '../lib/theme';
import { dialog } from './Dialog';
import { Icon, T } from './ui';

type Tab = 'trim' | 'crop' | 'filters';
type Ratio = 'original' | '9:16' | '1:1' | '4:5' | '16:9';

const RATIOS: { id: Ratio; label: string; value?: number }[] = [
  { id: 'original', label: 'Original' },
  { id: '9:16', label: '9:16', value: 9 / 16 },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '4:5', label: '4:5', value: 4 / 5 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
];

/** Filters, with a rough on-screen preview (a colour layer). The real colours are saved into the video. */
export const FILTERS: { id: VideoFilter; label: string; tint?: string; opacity?: number }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'bright', label: 'Bright', tint: '#FFFFFF', opacity: 0.14 },
  { id: 'warm', label: 'Warm', tint: '#FF9A3C', opacity: 0.18 },
  { id: 'cool', label: 'Cool', tint: '#3C8CFF', opacity: 0.16 },
  { id: 'mono', label: 'Mono', tint: '#8A8A8A', opacity: 0.55 },
  { id: 'vivid', label: 'Vivid', tint: '#FF2E88', opacity: 0.1 },
  { id: 'fade', label: 'Fade', tint: '#F2EDE4', opacity: 0.25 },
  { id: 'night', label: 'Night', tint: '#16245A', opacity: 0.28 },
];

const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Trim, crop, rotate and filter a video before it is posted (reels and post videos).
 * onDone gets the file to upload (the edited copy, or the original if nothing changed) and its length.
 */
export function VideoEditor({
  uri,
  maxSeconds,
  startTab = 'trim',
  onDone,
  onCancel,
}: {
  uri: string;
  maxSeconds: number;
  startTab?: Tab;
  onDone: (uri: string, seconds: number) => void;
  onCancel: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const [info, setInfo] = useState<VideoInfo | null>(null);
  const [tab, setTab] = useState<Tab>(startTab);
  const [startMs, setStartMs] = useState(0);
  const [endMs, setEndMs] = useState(0);
  const [ratio, setRatio] = useState<Ratio>('original');
  const [frame, setFrame] = useState({ x: 0, y: 0 }); // crop frame centre offset, -1..1 of the free room
  const [rotate, setRotate] = useState<0 | 90 | 180 | 270>(0);
  const [filter, setFilter] = useState<VideoFilter>('normal');
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    videoInfo(uri).then((i) => {
      const fallback = { width: 720, height: 1280, rotation: 0, durationMs: maxSeconds * 1000 };
      const v = i && i.width > 0 && i.height > 0 ? i : fallback;
      setInfo(v);
      setEndMs(Math.min(v.durationMs || maxSeconds * 1000, maxSeconds * 1000));
    });
  }, [uri, maxSeconds]);

  // Pictures along the trim bar.
  useEffect(() => {
    if (!info?.durationMs) return;
    let live = true;
    (async () => {
      const { getThumbnailAsync } = await import('expo-video-thumbnails');
      const n = 8;
      const out: string[] = [];
      for (let i = 0; i < n; i++) {
        try {
          out.push((await getThumbnailAsync(uri, { time: Math.round((info.durationMs * (i + 0.5)) / n), quality: 0.3 })).uri);
        } catch {
          out.push('');
        }
        if (live) setThumbs([...out]);
      }
    })();
    return () => {
      live = false;
    };
  }, [uri, info?.durationMs]);

  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = false;
    p.timeUpdateEventInterval = 0.25;
    p.play();
  });
  // Play only the kept part.
  const range = useRef({ startMs, endMs });
  useEffect(() => {
    range.current = { startMs, endMs };
  }, [startMs, endMs]);
  useEffect(() => {
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      const { startMs: s, endMs: e } = range.current;
      if (e > 0 && (currentTime * 1000 > e || currentTime * 1000 < s - 300)) player.currentTime = s / 1000;
    });
    return () => sub.remove();
  }, [player]);

  // Preview box: the video as shown, fitted into the space above the tools.
  const boxW = screenW - 24;
  const boxH = Math.max(220, screenH - insets.top - insets.bottom - 330);
  const turned = rotate === 90 || rotate === 270;
  const vw = info ? (turned ? info.height : info.width) : 9;
  const vh = info ? (turned ? info.width : info.height) : 16;
  const k = Math.min(boxW / vw, boxH / vh);
  const shownW = vw * k;
  const shownH = vh * k;
  // The picture before turning (crop works on it; then the whole thing turns).
  const picW = turned ? shownH : shownW;
  const picH = turned ? shownW : shownH;

  // Crop frame in picture coordinates.
  const crop = useMemo(() => {
    const r = RATIOS.find((x) => x.id === ratio)?.value;
    if (!r || !info) return { left: 0, top: 0, right: 1, bottom: 1 };
    // r is width/height of the result as shown; before turning it is the other way round.
    const want = turned ? 1 / r : r;
    const pa = info.width / info.height;
    let w = 1;
    let h = 1;
    if (pa > want) w = want / pa;
    else h = pa / want;
    const cx = 0.5 + ((1 - w) / 2) * frame.x;
    const cy = 0.5 + ((1 - h) / 2) * frame.y;
    return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 };
  }, [ratio, info, frame, turned]);

  // Drag the crop frame.
  const dragStart = useRef(frame);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => ratio !== 'original',
        onMoveShouldSetPanResponder: () => ratio !== 'original',
        onPanResponderGrant: () => {
          dragStart.current = frame;
        },
        onPanResponderMove: (_, g) => {
          const fw = (crop.right - crop.left) * picW;
          const fh = (crop.bottom - crop.top) * picH;
          const roomX = (picW - fw) / 2 || 1;
          const roomY = (picH - fh) / 2 || 1;
          // Screen drag → picture drag, undoing the turn.
          const [dx, dy] = rotate === 90 ? [g.dy, -g.dx] : rotate === 180 ? [-g.dx, -g.dy] : rotate === 270 ? [-g.dy, g.dx] : [g.dx, g.dy];
          setFrame({
            x: Math.max(-1, Math.min(1, dragStart.current.x + dx / roomX)),
            y: Math.max(-1, Math.min(1, dragStart.current.y + dy / roomY)),
          });
        },
      }),
    [ratio, frame, crop, picW, picH, rotate],
  );

  // Trim handles.
  const barW = screenW - 24;
  const dur = info?.durationMs || 1;
  const minLen = 1000;
  const maxLen = maxSeconds * 1000;
  const handle = (which: 'start' | 'end') => {
    let base = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        base = which === 'start' ? range.current.startMs : range.current.endMs;
      },
      onPanResponderMove: (_, g) => {
        const ms = base + (g.dx / barW) * dur;
        const { startMs: s, endMs: e } = range.current;
        if (which === 'start') {
          const v = Math.max(0, Math.min(ms, e - minLen));
          setStartMs(v);
          if (e - v > maxLen) setEndMs(v + maxLen);
        } else {
          const v = Math.min(dur, Math.max(ms, s + minLen));
          setEndMs(v);
          if (v - s > maxLen) setStartMs(v - maxLen);
        }
      },
      onPanResponderRelease: () => {
        player.currentTime = range.current.startMs / 1000;
      },
    });
  };
  const startPan = useMemo(() => handle('start'), [dur, barW, maxLen]); // eslint-disable-line react-hooks/exhaustive-deps
  const endPan = useMemo(() => handle('end'), [dur, barW, maxLen]); // eslint-disable-line react-hooks/exhaustive-deps

  const edit: VideoEdit = {
    startMs: Math.round(startMs),
    endMs: Math.round(endMs),
    crop: ratio === 'original' ? undefined : crop,
    rotate,
    filter,
  };
  const seconds = Math.round((endMs - startMs) / 1000);

  async function done() {
    if (!info) return;
    player.pause();
    // Big phone videos are always made smaller (at most 1280 px), even with no edits.
    const big = Math.max(info.width, info.height) > 1280;
    // A turned recording must be re-encoded so the turn is baked into the picture.
    const turned = ((((info.rotation ?? 0) % 360) + 360) % 360) !== 0;
    if (!hasEdits(edit, info.durationMs) && !big && !turned) return onDone(uri, seconds);
    setBusy(0);
    try {
      const out = await editVideo(uri, edit, setBusy);
      setBusy(null);
      onDone(out, seconds);
    } catch {
      setBusy(null);
      player.play();
      dialog('Could not save the edit', 'Try again, or choose another video.');
    }
  }

  const f = FILTERS.find((x) => x.id === filter);
  return (
    <Modal visible animationType="slide" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: '#0B1430', paddingTop: insets.top, paddingBottom: insets.bottom + 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, minHeight: 52 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={onCancel} hitSlop={8} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="close" color="#FFFFFF" size={26} />
          </Pressable>
          <View style={{ flex: 1 }} />
          {tab === 'crop' ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Rotate a quarter turn" onPress={() => setRotate(((rotate + 90) % 360) as 0 | 90 | 180 | 270)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12 }}>
              <Icon name="rotate" color="#FFFFFF" size={20} />
              <T style={{ color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 16 }}>Rotate</T>
            </Pressable>
          ) : (
            <T style={{ color: '#FFFFFF', fontFamily: fonts.extrabold, fontSize: 16, paddingHorizontal: 12 }}>
              {tab === 'trim' ? `${fmt(startMs)} – ${fmt(endMs)} · ${seconds} s` : f?.label}
            </T>
          )}
        </View>

        <View style={{ height: boxH, alignItems: 'center', justifyContent: 'center' }}>
          {!info ? (
            <ActivityIndicator color={colors.lime} size="large" />
          ) : (
            <View style={{ width: picW, height: picH, transform: [{ rotate: `${rotate}deg` }] }}>
              <VideoView player={player} style={{ width: picW, height: picH }} contentFit="fill" nativeControls={false} />
              {!!f?.tint && <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: f.tint, opacity: f.opacity }} />}
              {tab === 'crop' && ratio !== 'original' && (
                <View {...pan.panHandlers} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
                  <Shade style={{ left: 0, right: 0, top: 0, height: crop.top * picH }} />
                  <Shade style={{ left: 0, right: 0, top: crop.bottom * picH, bottom: 0 }} />
                  <Shade style={{ left: 0, width: crop.left * picW, top: crop.top * picH, height: (crop.bottom - crop.top) * picH }} />
                  <Shade style={{ left: crop.right * picW, right: 0, top: crop.top * picH, height: (crop.bottom - crop.top) * picH }} />
                  <View
                    accessibilityLabel="Crop frame. Drag to move"
                    style={{ position: 'absolute', left: crop.left * picW, top: crop.top * picH, width: (crop.right - crop.left) * picW, height: (crop.bottom - crop.top) * picH, borderWidth: 2, borderColor: colors.lime }}
                  />
                </View>
              )}
            </View>
          )}
        </View>

        <View accessibilityRole="tablist" style={{ flexDirection: 'row', marginHorizontal: 12, marginTop: 12, padding: 4, borderRadius: 14, backgroundColor: '#1E2C55' }}>
          {([['trim', 'scissors', 'Trim'], ['crop', 'crop', 'Crop'], ['filters', 'sparkle', 'Filters']] as [Tab, IconName, string][]).map(([id, icon, label]) => {
            const on = tab === id;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(id)} style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 10, backgroundColor: on ? colors.lime : 'transparent' }}>
                <Icon name={icon} color={on ? colors.navy : colors.soft} size={18} />
                <T style={{ fontFamily: fonts.extrabold, fontSize: 15, color: on ? colors.navy : colors.soft }}>{label}</T>
              </Pressable>
            );
          })}
        </View>

        <View style={{ flex: 1, paddingHorizontal: 12, paddingTop: 14 }}>
          {tab === 'trim' && (
            <View>
              <View style={{ height: 56, borderRadius: 10, overflow: 'hidden', flexDirection: 'row', backgroundColor: '#1E2C55' }}>
                {Array.from({ length: 8 }).map((_, i) => (thumbs[i] ? <Image key={i} source={{ uri: thumbs[i] }} style={{ flex: 1 }} resizeMode="cover" /> : <View key={i} style={{ flex: 1 }} />))}
              </View>
              <View pointerEvents="box-none" style={{ position: 'absolute', top: -4, height: 64, left: (startMs / dur) * barW, width: Math.max(24, ((endMs - startMs) / dur) * barW), borderWidth: 3, borderColor: colors.lime, borderRadius: 10 }}>
                <View {...startPan.panHandlers} accessibilityLabel="Start of the kept part. Drag" hitSlop={{ left: 20, right: 10, top: 10, bottom: 10 }} style={{ position: 'absolute', left: -14, top: 0, bottom: 0, width: 26, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 8, height: 28, borderRadius: 4, backgroundColor: colors.lime }} />
                </View>
                <View {...endPan.panHandlers} accessibilityLabel="End of the kept part. Drag" hitSlop={{ left: 10, right: 20, top: 10, bottom: 10 }} style={{ position: 'absolute', right: -14, top: 0, bottom: 0, width: 26, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 8, height: 28, borderRadius: 4, backgroundColor: colors.lime }} />
                </View>
              </View>
              <T style={{ color: colors.soft, fontSize: 14, textAlign: 'center', marginTop: 12 }}>{`Drag the lime ends to keep a part. Up to ${maxSeconds >= 120 ? `${maxSeconds / 60} min` : `${maxSeconds} s`}.`}</T>
            </View>
          )}
          {tab === 'crop' && (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {RATIOS.map((r) => {
                  const on = ratio === r.id;
                  return (
                    <Pressable key={r.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { setRatio(r.id); setFrame({ x: 0, y: 0 }); }} style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 12, borderWidth: 2, borderColor: on ? colors.lime : '#5B6B95' }}>
                      <T style={{ fontFamily: fonts.bold, fontSize: 15, color: on ? colors.lime : '#FFFFFF' }}>{r.label}</T>
                    </Pressable>
                  );
                })}
              </View>
              <T style={{ color: colors.soft, fontSize: 14 }}>{ratio === 'original' ? 'Pick a shape, then drag the frame. Rotate turns a sideways video.' : 'Drag the frame to choose what stays.'}</T>
            </View>
          )}
          {tab === 'filters' && (
            <View style={{ gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {FILTERS.map((x) => {
                  const on = filter === x.id;
                  return (
                    <Pressable key={x.id} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Filter ${x.label}`} onPress={() => setFilter(x.id)} style={{ alignItems: 'center', gap: 6 }}>
                      <View style={{ width: 64, height: 84, borderRadius: 12, overflow: 'hidden', borderWidth: 3, borderColor: on ? colors.lime : 'transparent', backgroundColor: '#1E2C55' }}>
                        {!!thumbs[3] && <Image source={{ uri: thumbs[3] }} style={{ flex: 1 }} resizeMode="cover" />}
                        {!!x.tint && <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: x.tint, opacity: x.opacity }} />}
                      </View>
                      <T style={{ color: on ? colors.lime : '#FFFFFF', fontSize: 14, fontFamily: fonts.bold }}>{x.label}</T>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <T style={{ color: colors.soft, fontSize: 14 }}>The colours on screen are a preview. The filter is saved into the video, so everyone sees it.</T>
            </View>
          )}
        </View>

        <Pressable accessibilityRole="button" onPress={done} disabled={!info || busy !== null} style={{ marginHorizontal: 12, minHeight: 52, borderRadius: 14, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', opacity: info ? 1 : 0.5 }}>
          <T style={{ fontFamily: fonts.extrabold, fontSize: 17, color: colors.navy }}>Use this video</T>
        </Pressable>
      </View>

      {busy !== null && (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32 }}>
          <ActivityIndicator color={colors.lime} size="large" />
          <T style={{ color: '#FFFFFF', fontSize: 18, fontFamily: fonts.bold }}>{`Saving your video… ${Math.round(busy * 100)}%`}</T>
          <View style={{ alignSelf: 'stretch', height: 6, borderRadius: 3, backgroundColor: '#FFFFFF33' }}>
            <View style={{ width: `${Math.round(busy * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.lime }} />
          </View>
          <Pressable accessibilityRole="button" onPress={() => { cancelVideoEdit(); setBusy(null); player.play(); }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }}>
            <T style={{ color: '#FFFFFF', fontSize: 16, fontFamily: fonts.bold }}>Cancel</T>
          </Pressable>
        </View>
      )}
    </Modal>
  );
}

function Shade({ style }: { style: object }) {
  return <View pointerEvents="none" style={[{ position: 'absolute', backgroundColor: 'rgba(0,0,0,0.55)' }, style]} />;
}
