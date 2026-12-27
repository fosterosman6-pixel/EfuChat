import { TabBar } from '../components/TabBar';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, Share, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComingSoon } from '../components/ComingSoon';
import { Icon, IconButton, T } from '../components/ui';
import { UserAvatar } from '../components/UserAvatar';
import { setFollowing, useBlocked, useFollowing } from '../lib/follows';
import { ago, addComment, isLiked, liveCounts, markPostViewed, setLiked, subscribeComments } from '../lib/posts';
import { loadReels, reelUrl, REELS_ENABLED } from '../lib/reels';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import { doc, getDoc } from '@react-native-firebase/firestore';
import { db } from '../lib/firebase';
import type { IconName } from '../lib/icons';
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

  // Swipe sideways (not up/down, which scrolls reels) to move to the neighbouring tab: right = Home, left = Chat.
  const sideSwipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2.2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      if (g.dx < -70) router.replace('/chats' as never);
      else if (g.dx > 70) router.replace('/home' as never);
    },
  }).panHandlers;
  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }} {...sideSwipe}>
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
          renderItem={({ item, index }) => <ReelItem post={item} height={height} playing={index === active && !commentsFor} onComments={() => setCommentsFor(item)} />}
        />
      )}
      {/* Top bar over a dark fade, so it stays readable on bright videos. */}
      <Fade top />
      <View style={{ position: 'absolute', top: insets.top + 6, left: 6, right: 6, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 44 }} />
        <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 22 }}>
          {([['all', 'For you'], ['following', 'Following']] as const).map(([id, label]) => {
            const on = tab === id;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => { setTab(id); setActive(0); }} style={{ minHeight: 44, justifyContent: 'center' }}>
                <T style={{ color: '#FFFFFF', opacity: on ? 1 : 0.75, fontSize: 16, fontFamily: fonts.extrabold }}>{label}</T>
                <View style={{ height: 3, borderRadius: 2, marginTop: 3, backgroundColor: on ? colors.lime : 'transparent' }} />
              </Pressable>
            );
          })}
        </View>
        <IconButton name="search" label="Search" onPress={() => router.push('/explore')} />
        <IconButton name="plus" label="New reel" onPress={() => router.push('/create-reel')} />
      </View>
      {/* The bottom bar floats over the video, with Reels lit. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <TabBar
          state={{ index: 1, routes: [{ key: 'home', name: 'home' }, { key: 'reels', name: 'reels' }, { key: 'chats', name: 'chats' }, { key: 'market', name: 'market' }, { key: 'me', name: 'me' }] }}
          onTab={(key) => router.replace(`/${key}` as never)}
        />
      </View>
      {commentsFor && <CommentsSheet post={commentsFor} onClose={() => setCommentsFor(null)} />}
    </View>
  );
}

/** A dark fade at the top or bottom, drawn with stacked bands (no gradient library). */
function Fade({ top, height = 140 }: { top?: boolean; height?: number }) {
  const bands = 8;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height, [top ? 'top' : 'bottom']: 0 }}>
      {Array.from({ length: bands }).map((_, i) => {
        const strength = top ? (bands - i) / bands : (i + 1) / bands;
        return <View key={i} style={{ flex: 1, backgroundColor: `rgba(0,0,0,${(0.62 * strength * strength).toFixed(3)})` }} />;
      })}
    </View>
  );
}

function ReelItem({ post, height, playing, onComments }: { post: Post; height: number; playing: boolean; onComments: () => void }) {
  const insets = useSafeAreaInsets();
  const { user, profile } = useSession();
  const following = useFollowing();
  // Height of the bottom bar (80 pill + 10 padding + safe area); text and rail sit above it.
  const barSpace = 90 + Math.max(insets.bottom, 0);
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [liked, setLikedState] = useState(false);
  const [counts, setCounts] = useState(post.counts);
  const [wide, setWide] = useState(false);
  const [paused, setPaused] = useState(false);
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
    if (playing && !paused) player.play();
    else player.pause();
  }, [playing, paused, uri, player]);
  useEffect(() => {
    if (!playing) setPaused(false);
  }, [playing]);
  useEffect(() => {
    if (!me) return;
    isLiked(post.id, me).then(setLikedState).catch(() => {});
    liveCounts(post.id).then((c) => setCounts((o) => ({ ...o, ...c }))).catch(() => {});
  }, [post.id, me]);
  useEffect(() => {
    if (playing && profile) markPostViewed(post, profile);
  }, [playing, post, profile]);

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
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 6000, easing: Easing.linear, useNativeDriver: true }));
    if (playing) loop.start();
    return () => loop.stop();
  }, [playing, spin]);
  const long = (post.text ?? '').length > 90;

  return (
    <View style={{ height, backgroundColor: '#000000' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={paused ? 'Play' : 'Pause'} onPress={() => setPaused((x) => !x)} style={{ flex: 1 }}>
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
      </Pressable>
      <Fade height={260} />

      <View style={{ position: 'absolute', right: 8, bottom: barSpace + 70, alignItems: 'center', gap: 16, width: 56 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${post.author.name}'s profile`} onPress={() => router.push({ pathname: '/profile/[uid]', params: { uid: post.uid } })} style={{ marginBottom: 14 }}>
          <View style={{ borderWidth: 2, borderColor: '#FFFFFF', borderRadius: 26 }}>
            <UserAvatar uid={post.uid} name={post.author.name} size={48} rounded={24} />
          </View>
          {!mine && !isFollowing && !!me && (
            <Pressable accessibilityRole="button" accessibilityLabel={`Follow ${post.author.name}`} hitSlop={8} onPress={() => setFollowing(me, post.uid, true).catch(() => {})} style={{ position: 'absolute', bottom: -11, alignSelf: 'center', width: 24, height: 24, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" color={colors.navy} size={16} />
            </Pressable>
          )}
        </Pressable>
        <Side icon="heart" label={String(counts.likes)} a11y={liked ? 'Unlike' : 'Like'} on={liked} onPress={like} />
        <Side icon="comment" label={String(counts.comments)} a11y="Comments" onPress={onComments} />
        {!mine && (
          <Side icon="wallet" label="Tip" a11y={`Send ${post.author.name} a tip`} onPress={() => router.push({ pathname: '/send-money', params: { uid: post.uid, name: post.author.name, note: 'Tip for your reel' } })} />
        )}
        <Side icon="bookmark" label="Save" a11y={saved ? 'Unsave' : 'Save'} on={saved} onPress={() => setSaved((x) => !x)} />
        <Side
          icon="share"
          label="Share"
          a11y="Share"
          onPress={() => Share.share({ message: `Watch ${post.author.name}'s reel on EfuChat${post.text ? `: ${post.text.slice(0, 120)}` : ''}\n${shareLink.reel(post.id)}` }).catch(() => {})}
        />
      </View>

      <View style={{ position: 'absolute', left: 14, right: 84, bottom: barSpace + 80, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T style={{ color: '#FFFFFF', fontSize: 16, fontFamily: fonts.extrabold, flexShrink: 1 }} numberOfLines={1}>
            {post.author.name}
          </T>
          {authorVerified && <Icon name="verified" color={colors.lime} size={18} />}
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
            <T style={{ color: '#FFFFFF', fontSize: 15, lineHeight: 21 }} numberOfLines={more ? 12 : 2}>
              {post.text}
            </T>
            {long && <T style={{ color: colors.soft, fontSize: 15, fontFamily: fonts.bold }}>{more ? 'See less' : 'See more'}</T>}
          </Pressable>
        )}
      </View>
      {/* Spinning music disc with the creator's photo. */}
      <View pointerEvents="none" style={{ position: 'absolute', right: 14, bottom: barSpace + 24, width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.lime, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
          <UserAvatar uid={post.uid} name={post.author.name} size={40} rounded={20} />
        </Animated.View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Search EfuChat" onPress={() => router.push('/explore')} style={{ position: 'absolute', left: 16, right: 80, bottom: barSpace + 20, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.92)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
        <Icon name="search" color={colors.muted} size={20} />
        <T style={{ color: colors.muted, fontSize: 15 }}>Search EfuChat</T>
      </Pressable>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: barSpace + 8, height: 3, backgroundColor: 'rgba(255,255,255,0.3)' }}>
        <View style={{ width: `${Math.round(progress * 1000) / 10}%`, height: 4, backgroundColor: colors.lime }} />
      </View>
    </View>
  );
}

function Side({ icon, label, a11y, on, onPress }: { icon: IconName; label: string; a11y: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={{ alignItems: 'center', minWidth: 56, paddingVertical: 4 }}>
      <Icon name={icon} color={icon === 'heart' && on ? '#EF4444' : on ? colors.lime : '#FFFFFF'} size={30} />
      <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.bold, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>{label}</T>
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
