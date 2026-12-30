import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { dialog } from '../components/Dialog';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComingSoon } from '../components/ComingSoon';
import { TabBar } from '../components/TabBar';
import { Icon, IconButton, T } from '../components/ui';
import { UserAvatar } from '../components/UserAvatar';
import { setFollowing, useBlocked, useFollowing } from '../lib/follows';
import { ago, addComment, isLiked, liveCounts, markPostViewed, setLiked, subscribeComments } from '../lib/posts';
import { loadReels, reelUrl, REELS_ENABLED } from '../lib/reels';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import { doc, getDoc } from '@react-native-firebase/firestore';
import { db } from '../lib/firebase';
import { shareLink } from '../lib/links';
import type { Comment, Post } from '../lib/types';
import { useVerifiedFlag } from '../lib/verified';

/** Reels: one full-screen video at a time, swipe up for the next. */
export default function Reels() {
  const insets = useSafeAreaInsets();
  if (!REELS_ENABLED) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.navy, paddingTop: insets.top }}>
        <IconButton name="back" label="Back" onPress={() => router.back()} />
        <ComingSoon
          dark
          icon="reels"
          title="Reels are coming"
          text="Swipe through short videos from Mangochi and beyond. With data saver on, they play in lower quality to save bundles."
        />
      </View>
    );
  }
  return <ReelsFeed />;
}

function ReelsFeed() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const blocked = useBlocked();
  const following = useFollowing();
  const [all, setAll] = useState<Post[] | null>(null);
  const [tab, setTab] = useState<'all' | 'following'>('all');
  const [active, setActive] = useState(0);
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);
  /** The reel that is playing right now (not paused). The tab bar hides while it plays. */
  const [playingId, setPlayingId] = useState<string | null>(null);
  const barShown = !(playingId && all?.[active]?.id === playingId);

  /** Opened from a reel in the feed (or a shared link): that reel plays first. */
  const { start } = useLocalSearchParams<{ start?: string }>();
  const load = useCallback(
    () =>
      loadReels(blocked)
        .then(async (list) => {
          if (!start) return setAll(list);
          const hit = list.find((r) => r.id === start) ?? (await getDoc(doc(db, 'posts', start)).then((d) => (d.exists() ? ({ id: d.id, ...d.data() } as Post) : null), () => null));
          setAll(hit ? [hit, ...list.filter((r) => r.id !== start)] : list);
        })
        .catch(() => setAll([])),
    [blocked, start],
  );
  useEffect(() => {
    load();
  }, [load]);
  const reels = all === null ? null : tab === 'all' ? all : all.filter((r) => following.includes(r.uid));

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      {reels === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.lime} size="large" />
        </View>
      ) : reels.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }}>
          <T style={{ color: '#FFFFFF', fontSize: 18, fontFamily: fonts.bold, textAlign: 'center' }}>{tab === 'following' ? 'No reels from people you follow yet' : 'No reels yet'}</T>
          <T style={{ color: colors.soft, fontSize: 16, textAlign: 'center' }}>{tab === 'following' ? 'Follow people from For you to see their reels here.' : 'Be the first. Tap + to record one.'}</T>
        </View>
      ) : (
        <FlatList
          key={tab}
          data={reels}
          keyExtractor={(p) => p.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={height}
          decelerationRate="fast"
          onViewableItemsChanged={({ viewableItems }) => {
            const i = viewableItems[0]?.index;
            if (typeof i === 'number') setActive(i);
          }}
          viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
          getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
          windowSize={3}
          initialNumToRender={1}
          renderItem={({ item, index }) => <ReelItem post={item} height={height} playing={index === active && !commentsFor} barShown={barShown} onPlaying={(p) => setPlayingId((cur) => (p ? item.id : cur === item.id ? null : cur))} onComments={() => setCommentsFor(item)} />}
        />
      )}
      {/* Top bar over a dark fade, so it stays readable on bright videos. */}
      <Fade top height={150} alpha={0.8} />
      <View style={{ position: 'absolute', top: insets.top + 6, left: 6, right: 6, flexDirection: 'row', alignItems: 'center' }}>
        <IconButton name="back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/home'))} />
        <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, alignSelf: 'center', padding: 3, borderRadius: 6, backgroundColor: 'rgba(17,34,27,0.72)' }}>
          {([['following', 'Following'], ['all', 'For you']] as const).map(([id, label]) => {
            const on = tab === id;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setTab(id); setActive(0); }} style={{ minHeight: 40, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 4, backgroundColor: on ? colors.lime : 'transparent' }}>
                <T style={{ color: on ? colors.navy : '#FFFFFF', fontSize: 16, fontFamily: fonts.extrabold }}>{label}</T>
              </Pressable>
            );
          })}
        </View>
        <IconButton name="search" label="Search" onPress={() => router.push('/explore')} />
        <IconButton name="plus" label="New reel" onPress={() => router.push('/create-reel')} />
      </View>
      {barShown && (
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <TabBar
          state={{ index: 0, routes: [{ key: 'home', name: 'home' }, { key: 'market', name: 'market' }, { key: 'chats', name: 'chats' }, { key: 'me', name: 'me' }] }}
          onTab={(key) => router.navigate(REEL_TAB_PATH[key as keyof typeof REEL_TAB_PATH])}
        />
      </View>
      )}
      {commentsFor && <CommentsSheet post={commentsFor} onClose={() => setCommentsFor(null)} />}
    </View>
  );
}

const REEL_TAB_PATH = { home: '/(tabs)/home', market: '/(tabs)/market', chats: '/(tabs)/chats', me: '/(tabs)/me' } as const;

/** A dark fade at the top or bottom, drawn with stacked bands (no gradient library). */
function Fade({ top, height = 140, alpha = 0.62 }: { top?: boolean; height?: number; alpha?: number }) {
  const bands = 8;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height, [top ? 'top' : 'bottom']: 0 }}>
      {Array.from({ length: bands }).map((_, i) => {
        const strength = top ? (bands - i) / bands : (i + 1) / bands;
        return <View key={i} style={{ flex: 1, backgroundColor: `rgba(0,0,0,${(alpha * strength * strength).toFixed(3)})` }} />;
      })}
    </View>
  );
}

function ReelItem({ post, height, playing, barShown, onPlaying, onComments }: { post: Post; height: number; playing: boolean; barShown: boolean; onPlaying: (p: boolean) => void; onComments: () => void }) {
  const insets = useSafeAreaInsets();
  const { user, profile } = useSession();
  const following = useFollowing();
  // Height of the bottom bar (80 pill + 10 padding + safe area); text and rail sit above it.
  // With the bar hidden (reel playing), text and rail sit just above the screen edge.
  const barSpace = barShown ? 70 + Math.max(insets.bottom, 0) : 16 + Math.max(insets.bottom, 0);
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [liked, setLikedState] = useState(false);
  const [counts, setCounts] = useState(post.counts);
  const [wide, setWide] = useState(false);
  const [paused, setPaused] = useState(false);
  // Brief play/pause icon after each tap, so the reader sees the tap worked.
  const [flash, setFlash] = useState<'play' | 'pause' | null>(null);
  const flashOpacity = useRef(new Animated.Value(0)).current;
  function tapToggle() {
    const next = !paused;
    setPaused(next);
    setFlash(next ? 'pause' : 'play');
    flashOpacity.stopAnimation();
    flashOpacity.setValue(1);
    Animated.timing(flashOpacity, { toValue: 0, duration: 450, delay: 300, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }
  // Double tap likes the reel and shows a big heart; a single tap pauses or plays.
  const lastTap = useRef(0);
  const heart = useRef(new Animated.Value(0)).current;
  function bigHeart() {
    heart.stopAnimation();
    heart.setValue(0);
    Animated.sequence([Animated.spring(heart, { toValue: 1, friction: 4, useNativeDriver: true }), Animated.delay(300), Animated.timing(heart, { toValue: 0, duration: 300, useNativeDriver: true })]).start();
  }
  function onVideoTap() {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      lastTap.current = 0;
      setPaused(false);
      setFlash(null);
      bigHeart();
      if (!liked) like();
      return;
    }
    lastTap.current = now;
    tapToggle();
  }
  // Stops the reel when another tab is shown (the pager keeps screens mounted).
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const live = playing && focused;
  // Tell the screen when this reel is actually playing (not paused), so the bar can hide.
  useEffect(() => { onPlaying(live && !paused); }, [live, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  // The music disc turns while the reel plays.
  const discTurn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!live || paused) return;
    const loop = Animated.loop(Animated.timing(discTurn, { toValue: 1, duration: 8000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [live, paused, discTurn]);
  const discSpin = discTurn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const [more, setMore] = useState(false);
  const [progress, setProgress] = useState(0);
  const me = user?.uid ?? '';
  const authorVerified = useVerifiedFlag(post.uid, post.author.verified);
  const player = useVideoPlayer(uri ? { uri } : null, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
  });

  useEffect(() => {
    reelUrl(post.media[0].path).then(setUri).catch(() => setFailed(true));
  }, [post.media]);
  // A video filmed with the phone on its side is shown whole (with dark bars), not zoomed in.
  useEffect(() => {
    const a = player.addListener('videoTrackChange', ({ videoTrack }) => {
      const sz = videoTrack?.size;
      if (sz && sz.width > 0) setWide(sz.width > sz.height * 1.05);
    });
    const b = player.addListener('timeUpdate', ({ currentTime }) => {
      if (player.duration > 0) setProgress(Math.min(1, currentTime / player.duration));
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, [player]);
  useEffect(() => {
    if (!uri) return;
    if (live && !paused) player.play();
    else player.pause();
  }, [live, paused, uri, player]);
  useEffect(() => {
    if (!playing) setPaused(false);
  }, [playing]);
  useEffect(() => {
    if (!me) return;
    isLiked(post.id, me).then(setLikedState).catch(() => {});
    liveCounts(post.id).then((c) => setCounts((o) => ({ ...o, ...c }))).catch(() => {});
  }, [post.id, me]);
  useEffect(() => {
    if (live && profile) markPostViewed(post, profile);
  }, [live, post, profile]);

  async function like() {
    const next = !liked;
    setLikedState(next);
    setCounts((c) => ({ ...c, likes: Math.max(0, c.likes + (next ? 1 : -1)) }));
    try {
      await setLiked(post.id, me, next);
    } catch {
      setLikedState(!next);
    }
  }
  const mine = post.uid === me;
  const isFollowing = following.includes(post.uid);
  const [saved, setSaved] = useState(false);
  // After a tap on +, the badge shows a check briefly, then disappears.
  const [justFollowed, setJustFollowed] = useState(false);
  useEffect(() => {
    if (!justFollowed) return;
    const t = setTimeout(() => setJustFollowed(false), 900);
    return () => clearTimeout(t);
  }, [justFollowed]);
  function followTap() {
    setJustFollowed(true);
    setFollowing(me, post.uid, true).catch(() => {});
  }
  const [shareOpen, setShareOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Downloads the reel to a temporary file, then opens the phone's share sheet so it can go to Gallery or Files.
  async function saveToPhone() {
    if (!uri) return dialog('Still loading', 'Try again in a moment.');
    setSaving(true);
    try {
      const dest = new File(Paths.cache, `efuchat-reel-${post.id}.mp4`);
      if (dest.exists) dest.delete();
      const file = await File.downloadFileAsync(uri, dest);
      if (!(await Sharing.isAvailableAsync())) return dialog('Could not save', 'Sharing is not available on this phone.');
      await Sharing.shareAsync(file.uri, { mimeType: 'video/mp4', UTI: 'public.mpeg-4', dialogTitle: 'Save reel' });
    } catch {
      dialog('Could not save this reel', 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    if (live) loop.start();
    return () => loop.stop();
  }, [live, spin]);
  const long = (post.text ?? '').length > 90;

  return (
    <View style={{ height, backgroundColor: '#000000' }}>
      {/* Acts on touch-down, not release, so a tap is never missed or delayed by the pager. */}
      <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play' : 'Pause'} onPressIn={onVideoTap} style={{ flex: 1 }}>
        {uri ? (
          <VideoView player={player} style={{ flex: 1 }} contentFit={wide ? 'contain' : 'cover'} nativeControls={false} />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {failed ? <T style={{ color: '#FFFFFF', fontSize: 16 }}>Could not load this reel.</T> : <ActivityIndicator color={colors.lime} size="large" />}
          </View>
        )}
        {paused && (
          <View pointerEvents="none" style={{ position: 'absolute', top: height / 2 - 36, alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="play" color="#FFFFFF" size={36} />
          </View>
        )}
        {flash && (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', top: height / 2 - 36, alignSelf: 'center', width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', opacity: flashOpacity }}>
            <Icon name={flash} color="#FFFFFF" size={36} />
          </Animated.View>
        )}
      </Pressable>
      {/* Big heart for a double tap. */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', top: height / 2 - 48, alignSelf: 'center', opacity: heart, transform: [{ scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.1] }) }] }}>
        <Image source={REEL_ICONS.likeOn} style={{ width: 96, height: 96 }} />
      </Animated.View>
      <Fade height={300} alpha={0.8} />

      <View style={{ position: 'absolute', right: 12, bottom: barSpace + 16, alignItems: 'center', gap: 18, width: 56 }}>
        <View style={{ alignItems: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${post.author.name}'s profile`} onPress={() => router.push({ pathname: '/profile/[uid]', params: { uid: post.uid } })}>
            <View style={{ borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 26 }}>
              <UserAvatar uid={post.uid} name={post.author.name} size={48} rounded={24} />
            </View>
          </Pressable>
          {!mine && !!me && (!isFollowing || justFollowed) && (
            <Pressable accessibilityRole="button" accessibilityLabel={justFollowed ? 'Following' : `Follow ${post.author.name}`} hitSlop={8} disabled={justFollowed} onPress={followTap} style={{ position: 'absolute', bottom: -10, alignSelf: 'center' }}>
              <Image source={justFollowed ? REEL_ICONS.followed : REEL_ICONS.follow} style={{ width: 20, height: 20 }} />
            </Pressable>
          )}
        </View>
        <Side src={REEL_ICONS.like} srcOn={REEL_ICONS.likeOn} size={34} label={fmtCount(counts.likes)} a11y={liked ? 'Unlike' : 'Like'} on={liked} onPress={like} />
        <Side src={REEL_ICONS.comment} size={32} label={fmtCount(counts.comments)} a11y="Comments" onPress={onComments} />
        <Side src={REEL_ICONS.share} size={32} label="Share" word a11y="Share" onPress={() => setShareOpen(true)} />
        <Side src={REEL_ICONS.save} srcOn={REEL_ICONS.saveOn} size={30} label="Save" word a11y={saved ? 'Unsave' : 'Save'} on={saved} onPress={() => setSaved((x) => !x)} />
        <View accessibilityLabel="Original audio" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={{ transform: [{ rotate: discSpin }] }}>
            <UserAvatar uid={post.uid} name={post.author.name} size={24} rounded={12} />
          </Animated.View>
        </View>
      </View>

      <View style={{ position: 'absolute', left: 14, right: 84, bottom: barSpace + 14, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T style={{ color: '#FFFFFF', fontSize: 16, fontFamily: fonts.extrabold, flexShrink: 1 }} numberOfLines={1}>
            {post.author.name}
          </T>
          {authorVerified && <Icon name="verified" color={colors.verified} size={18} />}
          {!mine && !!me && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isFollowing ? 'Unfollow' : 'Follow'}
              onPress={() => setFollowing(me, post.uid, !isFollowing).catch(() => {})}
              style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: isFollowing ? '#FFFFFF33' : colors.lime }}
            >
              <T style={{ fontFamily: fonts.extrabold, fontSize: 15, color: isFollowing ? '#FFFFFF' : colors.navy }}>{isFollowing ? 'Following' : 'Follow'}</T>
            </Pressable>
          )}
        </View>
        {!!post.text && (
          <Pressable accessibilityRole="button" accessibilityLabel={more ? 'Show less' : 'Show the whole caption'} disabled={!long} onPress={() => setMore((x) => !x)}>
            <T style={{ color: '#FFFFFF', fontSize: 15, lineHeight: 21, textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 6 }} numberOfLines={more ? 12 : 2}>
              {post.text}
            </T>
            {long && <T style={{ color: colors.soft, fontSize: 15, fontFamily: fonts.bold }}>{more ? 'See less' : 'See more'}</T>}
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <Image source={REEL_ICONS.disc} style={{ width: 20, height: 20, borderRadius: 10 }} />
          <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.bold }} numberOfLines={1}>{`${post.author.name} · Original audio`}</T>
        </View>
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: barSpace, height: 3, backgroundColor: 'rgba(255,255,255,0.3)' }}>
        <View style={{ width: `${Math.round(progress * 1000) / 10}%`, height: 4, backgroundColor: colors.lime }} />
      </View>
      <Modal transparent animationType="slide" visible={shareOpen} onRequestClose={() => setShareOpen(false)}>
        <Pressable accessibilityLabel="Close share" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={() => setShareOpen(false)} />
        <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, paddingBottom: 28, gap: 10 }}>
          <T style={{ fontSize: 18, fontFamily: fonts.extrabold, color: colors.navy }}>Share this reel</T>
          {[
            { label: 'Save to phone', disabled: saving, onPress: () => { setShareOpen(false); saveToPhone(); } },
            { label: 'Copy link', onPress: () => { setShareOpen(false); Clipboard.setStringAsync(shareLink.reel(post.id)).then(() => dialog('Link copied')).catch(() => {}); } },
            { label: 'More apps', onPress: () => { setShareOpen(false); Share.share({ message: `Watch ${post.author.name}'s reel on EfuChat${post.text ? `: ${post.text.slice(0, 120)}` : ''}\n${shareLink.reel(post.id)}` }).catch(() => {}); } },
          ].map((o) => (
            <Pressable key={o.label} accessibilityRole="button" accessibilityLabel={o.label} disabled={o.disabled} onPress={o.onPress} style={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 16, backgroundColor: o.label === 'Save to phone' ? colors.lime : colors.surface100, opacity: o.disabled ? 0.5 : 1 }}>
              <T style={{ fontSize: 16, fontFamily: fonts.extrabold, color: colors.navy }}>{o.label}</T>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setShareOpen(false)} style={{ minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>
            <T style={{ fontSize: 16, fontFamily: fonts.bold, color: colors.muted }}>Cancel</T>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

// Reel rail pictures (owner's icon set, assets/reels).
const REEL_ICONS = {
  like: require('../../assets/reels/like.png'),
  likeOn: require('../../assets/reels/like_on.png'),
  comment: require('../../assets/reels/comment.png'),
  share: require('../../assets/reels/share.png'),
  save: require('../../assets/reels/save.png'),
  saveOn: require('../../assets/reels/save_on.png'),
  disc: require('../../assets/reels/disc.png'),
  follow: require('../../assets/reels/follow.png'),
  followed: require('../../assets/reels/followed.png'),
};

/** Count as 999, 1.2K, 25K, 1.5M. */
function fmtCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(Math.floor(n / 100) / 10).toFixed(1)}K`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}K`;
  if (n < 10_000_000) return `${(Math.floor(n / 100_000) / 10).toFixed(1)}M`;
  return `${Math.round(n / 1_000_000)}M`;
}

// Icons only, with a soft shadow so they read on any video. Each tap area is at least 48 dp.
function Side({ src, srcOn, size, label, word, a11y, on, onPress }: { src: number; srcOn?: number; size: number; label: string; word?: boolean; a11y: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={6} style={{ alignItems: 'center', minWidth: 56, minHeight: 48 }}>
      <Image source={on && srcOn ? srcOn : src} style={{ width: size, height: size, shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } }} />
      <T style={{ color: '#FFFFFF', fontSize: 12, fontFamily: word ? fonts.semibold : fonts.bold, marginTop: 4, textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 }}>{label}</T>
    </Pressable>
  );
}

function CommentsSheet({ post, onClose }: { post: Post; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const [list, setList] = useState<Comment[]>([]);
  const [text, setText] = useState('');
  useEffect(() => subscribeComments(post.id, setList), [post.id]);

  async function send() {
    if (!profile || !text.trim()) return;
    const t = text;
    setText('');
    try {
      await addComment(post.id, profile, t);
    } catch {
      setText(t);
    }
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close comments" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ height: 460, backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: insets.bottom + 12 }}>
          <T style={{ textAlign: 'center', fontSize: 19, fontFamily: fonts.extrabold }}>{`${list.length} comments`}</T>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 14, paddingVertical: 12 }}>
            {list.length === 0 && <T style={{ color: colors.muted, fontSize: 16, textAlign: 'center' }}>No comments yet. Say something nice.</T>}
            {list.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', gap: 10 }}>
                <UserAvatar uid={c.uid} name={c.name} size={44} rounded={22} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontSize: 16 }}>
                    <T style={{ fontFamily: fonts.bold }}>{c.name}</T>
                    <T style={{ color: colors.muted }}>{` · ${ago(c.createdAt)}`}</T>
                  </T>
                  <T style={{ fontSize: 17, lineHeight: 24 }}>{c.text}</T>
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              maxLength={1000}
              style={{ flex: 1, minHeight: 52, borderWidth: 2, borderColor: colors.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 17, color: colors.ink }}
            />
            <IconButton name="send" label="Send comment" color={colors.navy} onPress={send} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
