import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ComingSoon } from '../components/ComingSoon';
import { Avatar, Icon, IconButton, T } from '../components/ui';
import { UserAvatar } from '../components/UserAvatar';
import { setFollowing, useBlocked, useFollowing } from '../lib/follows';
import { ago, addComment, isLiked, liveCounts, markPostViewed, setLiked, subscribeComments } from '../lib/posts';
import { loadReels, reelUrl, REELS_ENABLED } from '../lib/reels';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import { doc, getDoc } from '@react-native-firebase/firestore';
import { db } from '../lib/firebase';
import type { Comment, Post } from '../lib/types';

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
  const [reels, setReels] = useState<Post[] | null>(null);
  const [active, setActive] = useState(0);
  const [commentsFor, setCommentsFor] = useState<Post | null>(null);

  /** Opened from a reel in the feed: that reel plays first. */
  const { start } = useLocalSearchParams<{ start?: string }>();
  const load = useCallback(
    () =>
      loadReels(blocked)
        .then(async (list) => {
          if (!start) return setReels(list);
          const hit = list.find((r) => r.id === start) ?? (await getDoc(doc(db, 'posts', start)).then((d) => (d.exists() ? ({ id: d.id, ...d.data() } as Post) : null), () => null));
          setReels(hit ? [hit, ...list.filter((r) => r.id !== start)] : list);
        })
        .catch(() => setReels([])),
    [blocked, start],
  );
  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={{ flex: 1, backgroundColor: '#000000' }}>
      <View style={{ position: 'absolute', top: insets.top + 6, left: 6, right: 6, zIndex: 5, flexDirection: 'row', alignItems: 'center' }}>
        <IconButton name="back" label="Back" onPress={() => router.back()} />
        <T style={{ flex: 1, textAlign: 'center', color: '#FFFFFF', fontSize: 18, fontFamily: fonts.extrabold }}>Reels</T>
        <IconButton name="plus" label="New reel" onPress={() => router.push('/create-reel')} />
      </View>
      {reels === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.lime} size="large" />
        </View>
      ) : reels.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 }}>
          <T style={{ color: '#FFFFFF', fontSize: 18, fontFamily: fonts.bold, textAlign: 'center' }}>No reels yet</T>
          <T style={{ color: colors.soft, fontSize: 16, textAlign: 'center' }}>Be the first. Tap + to record one.</T>
        </View>
      ) : (
        <FlatList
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
          renderItem={({ item, index }) => <ReelItem post={item} height={height} playing={index === active} onComments={() => setCommentsFor(item)} />}
        />
      )}
      {commentsFor && <CommentsSheet post={commentsFor} onClose={() => setCommentsFor(null)} />}
    </View>
  );
}

function ReelItem({ post, height, playing, onComments }: { post: Post; height: number; playing: boolean; onComments: () => void }) {
  const insets = useSafeAreaInsets();
  const { user, profile } = useSession();
  const following = useFollowing();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [liked, setLikedState] = useState(false);
  const [counts, setCounts] = useState(post.counts);
  const me = user?.uid ?? '';
  const player = useVideoPlayer(uri ? { uri } : null, (p) => {
    p.loop = true;
  });

  useEffect(() => {
    reelUrl(post.media[0].path).then(setUri).catch(() => setFailed(true));
  }, [post.media]);
  useEffect(() => {
    if (!uri) return;
    if (playing) player.play();
    else player.pause();
  }, [playing, uri, player]);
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
  const isFollowing = following.includes(post.uid);

  return (
    <View style={{ height, backgroundColor: '#000000' }}>
      {uri ? (
        <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {failed ? <T style={{ color: '#FFFFFF', fontSize: 16 }}>Could not load this reel.</T> : <ActivityIndicator color={colors.lime} size="large" />}
        </View>
      )}
      <View style={{ position: 'absolute', right: 10, bottom: insets.bottom + 40, alignItems: 'center', gap: 18 }}>
        <Side icon="heart" label={String(counts.likes)} on={liked} onPress={like} />
        <Side icon="comment" label={String(counts.comments)} onPress={onComments} />
      </View>
      <View style={{ position: 'absolute', left: 14, right: 86, bottom: insets.bottom + 40, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={post.author.name} size={44} rounded={22} />
          <T style={{ color: '#FFFFFF', fontSize: 17, fontFamily: fonts.extrabold, flexShrink: 1 }} numberOfLines={1}>{post.author.name}</T>
          {me && post.uid !== me && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isFollowing ? 'Unfollow' : 'Follow'}
              onPress={() => setFollowing(me, post.uid, !isFollowing).catch(() => {})}
              style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, backgroundColor: isFollowing ? '#FFFFFF33' : colors.lime }}
            >
              <T style={{ fontFamily: fonts.extrabold, fontSize: 15, color: isFollowing ? '#FFFFFF' : colors.navy }}>{isFollowing ? 'Following' : 'Follow'}</T>
            </Pressable>
          )}
        </View>
        {!!post.text && <T style={{ color: '#FFFFFF', fontSize: 16, lineHeight: 23 }} numberOfLines={3}>{post.text}</T>}
      </View>
    </View>
  );
}

function Side({ icon, label, on, onPress }: { icon: 'heart' | 'comment'; label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={icon === 'heart' ? 'Like' : 'Comments'} onPress={onPress} style={{ alignItems: 'center', gap: 4 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFFFFF26', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} color={on ? colors.lime : '#FFFFFF'} size={28} />
      </View>
      <T style={{ color: '#FFFFFF', fontSize: 15, fontFamily: fonts.bold }}>{label}</T>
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
