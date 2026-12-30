import { dialog } from './Dialog';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useVideoPlayer, VideoView } from 'expo-video';
import { PhotoViewer } from './PhotoViewer';
import { reelUrl } from '../lib/reels';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { ago, deletePost, isLiked, postPhoto, liveCounts, markPostViewed, myVote, postViewCount, postViewers, setLiked, vote, type PostViewer } from '../lib/posts';
import { useTextScale } from '../lib/prefs';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';
import type { Post } from '../lib/types';
import { Icon, T } from './ui';
import { shareLink } from '../lib/links';
import { UserAvatar } from './UserAvatar';
import { useVerifiedFlag } from '../lib/verified';

/** Text with #hashtags in lime green; tapping one opens Explore for that tag. */
export function RichText({ text, size: base = 14, lines }: { text: string; size?: number; lines?: number }) {
  const size = Math.round(base * useTextScale());
  const parts = text.split(/(#[\p{L}\p{N}_]+)/u);
  return (
    <Text numberOfLines={lines} style={{ fontFamily: fonts.regular, fontSize: size, lineHeight: size * 1.45, color: colors.ink }}>
      {parts.map((p, i) =>
        p.startsWith('#') ? (
          <Text
            key={i}
            accessibilityRole="link"
            onPress={() => router.push({ pathname: '/explore', params: { tag: p.slice(1).toLowerCase() } })}
            style={{ color: colors.lime600, fontFamily: fonts.bold }}
          >
            {p}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

function Poll({ post, me }: { post: Post; me: string }) {
  const [mine, setMine] = useState<number | null>(null);
  const [extra, setExtra] = useState<number | null>(null); // my vote before the server adds it
  const poll = post.poll!;
  const ended = poll.endsAt.toMillis() < Date.now();

  useEffect(() => {
    myVote(post.id, me).then(setMine).catch(() => {});
  }, [post.id, me]);

  const votes = poll.votes.map((v, i) => v + (extra === i ? 1 : 0));
  const total = votes.reduce((a, b) => a + b, 0);
  const showResults = mine !== null || ended;
  const hoursLeft = Math.max(0, Math.ceil((poll.endsAt.toMillis() - Date.now()) / 3600_000));

  return (
    <View style={{ gap: 8 }}>
      {poll.options.map((o, i) => {
        const pct = total ? Math.round((votes[i] / total) * 100) : 0;
        const chosen = mine === i;
        return (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={showResults ? `${o}, ${pct} percent` : `Vote ${o}`}
            disabled={showResults}
            onPress={async () => {
              setMine(i);
              setExtra(i);
              await vote(post.id, me, i).catch(() => {
                setMine(null);
                setExtra(null);
              });
            }}
            style={{
              height: 46,
              borderRadius: 10,
              backgroundColor: colors.surface100,
              overflow: 'hidden',
              justifyContent: 'center',
              borderWidth: chosen ? 2 : 0,
              borderColor: colors.navy,
            }}
          >
            {showResults && <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: chosen ? '#D5EBA0' : colors.greyTint }} />}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 }}>
              <T style={{ fontFamily: fonts.bold, fontSize: 15 }}>{o}</T>
              {showResults && <T style={{ fontFamily: fonts.bold, fontSize: 15 }}>{pct}%</T>}
            </View>
          </Pressable>
        );
      })}
      <T style={{ fontSize: 14, color: colors.muted }}>
        {total.toLocaleString('en-US')} votes · {ended ? 'Poll closed' : `${hoursLeft} hours left`}
      </T>
    </View>
  );
}

/** A post is cut to 3 lines in the feed when it is longer than this. */
function isLongText(t: string) {
  return t.length > 140 || t.split('\n').length > 3;
}

export function PostCard({ post, onOpen = true, photo, following, onFollow, flat }: { post: Post; onOpen?: boolean; photo?: string | null; following?: boolean; onFollow?: () => void; /** edge to edge, like Facebook */ flat?: boolean }) {
  const [followed, setFollowed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const authorVerified = useVerifiedFlag(post.uid, post.author.verified);
  const { user, profile } = useSession();
  const me = user?.uid ?? '';
  const [liked, setLikedState] = useState(false);
  const [counts, setCounts] = useState({ likes: post.counts.likes, comments: post.counts.comments });

  useEffect(() => {
    if (!me) return;
    isLiked(post.id, me).then(setLikedState).catch(() => {});
    liveCounts(post.id)
      .then((c) => setCounts({ likes: Math.max(c.likes, post.counts.likes), comments: Math.max(c.comments, post.counts.comments) }))
      .catch(() => {});
  }, [post.id, me, post.counts.likes, post.counts.comments]);

  const own = post.uid === me;
  const [views, setViews] = useState<number | null>(null);
  const [viewers, setViewers] = useState<PostViewer[] | null>(null);
  const [viewersOpen, setViewersOpen] = useState(false);
  useEffect(() => {
    if (!me || !profile) return;
    if (own) postViewCount(post.id).then(setViews, () => {});
    else markPostViewed(post, profile);
  }, [post.id, me]); // eslint-disable-line react-hooks/exhaustive-deps
  function openViewers() {
    setViewersOpen(true);
    postViewers(post.id).then((v) => {
      setViewers(v);
      setViews(v.length);
    }, () => setViewers([]));
  }

  async function toggleLike() {
    const next = !liked;
    setLikedState(next);
    setCounts((c) => ({ ...c, likes: c.likes + (next ? 1 : -1) }));
    try {
      await setLiked(post.id, me, next);
    } catch {
      setLikedState(!next);
      setCounts((c) => ({ ...c, likes: c.likes + (next ? -1 : 1) }));
    }
  }

  function more() {
    const own = post.uid === me;
    dialog('Post', undefined, [
      ...(own
        ? [{ text: 'Delete post', style: 'destructive' as const, onPress: () => deletePost(post.id).catch(() => dialog('Could not delete', 'Try again.')) }]
        : [{ text: 'Report post', onPress: () => dialog('Thanks', 'Reporting opens in the next update. For now, block the person from their profile.') }]),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
  }

  const open = () => onOpen && router.push({ pathname: '/post/[id]', params: { id: post.id } });

  return (
    <View style={{ backgroundColor: '#FFFFFF', borderRadius: flat ? 0 : 18, padding: 12, paddingBottom: 4, gap: 10, ...(post.sponsored ? { borderWidth: 2, borderColor: colors.lime } : {}) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${post.author.name}'s profile`} onPress={() => router.push({ pathname: '/profile/[uid]', params: { uid: post.uid } })}>
          <UserAvatar uid={post.uid} name={post.author.name} size={46} uri={photo} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T style={{ fontFamily: fonts.bold }} numberOfLines={1}>
              {post.author.name}
            </T>
            {authorVerified && <Icon name="verified" color={colors.verified} size={16} />}
          </View>
          <T style={{ fontSize: 14, color: colors.muted }}>
            {post.sponsored ? 'Sponsored' : `${post.author.handle ? `@${post.author.handle} · ` : ''}${ago(post.createdAt)}`}
          </T>
        </View>
        {!own && onFollow && !following && !followed && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Follow ${post.author.name}`}
            onPress={() => {
              setFollowed(true);
              onFollow();
            }}
            style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 999, borderWidth: 1.5, borderColor: colors.lime600 }}
          >
            <T style={{ fontFamily: fonts.bold, color: colors.lime600, fontSize: 15 }}>Follow</T>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="More options" onPress={more} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="dots" color={colors.muted} size={20} />
        </Pressable>
      </View>

      <Pressable onPress={open} accessibilityRole={onOpen ? 'button' : undefined} style={{ gap: 10 }}>
        {post.text ? (
          <View style={{ gap: 4 }}>
            <RichText text={post.text} lines={expanded ? undefined : 3} />
            {isLongText(post.text) && (
              <Pressable accessibilityRole="button" onPress={() => setExpanded((x) => !x)} hitSlop={8}>
                <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.muted }}>{expanded ? 'See less' : 'See more'}</T>
              </Pressable>
            )}
          </View>
        ) : null}
      </Pressable>
      {post.kind === 'poll' && post.poll && <Poll post={post} me={me} />}
      {post.kind === 'reel' && !!post.media?.[0]?.path && <ReelPreview post={post} flat={flat} />}
      {post.kind === 'post' && post.media?.[0]?.type === 'image' && <PostPhotos post={post} flat={flat} />}
      {post.kind === 'post' && post.media?.[0]?.type === 'video' && <PostVideo path={post.media[0].path} flat={flat} />}
      {own && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Seen by ${views ?? 0}. Show who saw it`} onPress={openViewers} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
          <Icon name="person" color={colors.lime600} size={16} />
          <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.lime600 }}>{views === null ? 'Seen by …' : `Seen by ${views} · see who`}</T>
        </Pressable>
      )}

      {(counts.likes > 0 || counts.comments > 0) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {counts.likes > 0 && (
              <>
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="heart" color="#FFFFFF" size={13} />
                </View>
                <T style={{ fontSize: 15, color: colors.muted }}>{counts.likes.toLocaleString('en-US')}</T>
              </>
            )}
          </View>
          {counts.comments > 0 && (
            <Pressable accessibilityRole="button" onPress={open} hitSlop={6}>
              <T style={{ fontSize: 15, color: colors.muted }}>{`${counts.comments} ${counts.comments === 1 ? 'comment' : 'comments'}`}</T>
            </Pressable>
          )}
        </View>
      )}
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: colors.surface100, paddingVertical: 2 }}>
        <Action icon="heart" label="Like" color={liked ? colors.danger : colors.ink} a11y={liked ? 'Unlike' : 'Like'} onPress={toggleLike} />
        <Action icon="comment" label="Comment" a11y="Comments" onPress={open} />
        {!own && (
          <Action
            icon="wallet"
            label="Tip"
            a11y={`Send ${post.author.name} a tip`}
            onPress={() => router.push({ pathname: '/send-money', params: { uid: post.uid, name: post.author.name, note: 'Tip for your post' } })}
          />
        )}
        <ShareButton onPress={() => Share.share({ message: post.kind === 'reel' ? `Watch ${post.author.name}'s reel on EfuChat${post.text ? `: ${post.text.slice(0, 120)}` : ''}\n${shareLink.reel(post.id)}` : `${post.author.name} on EfuChat${post.text ? `: ${post.text.slice(0, 160)}` : ''}\n${shareLink.post(post.id)}` }).catch(() => {})} />
      </View>
      <Modal visible={viewersOpen} transparent animationType="slide" onRequestClose={() => setViewersOpen(false)}>
        <Pressable accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(10,34,83,0.55)' }} onPress={() => setViewersOpen(false)} />
        <View style={{ maxHeight: '65%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingHorizontal: 16, paddingBottom: 28 }}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 999, backgroundColor: colors.line, marginBottom: 10 }} />
          <T style={{ fontFamily: fonts.extrabold, fontSize: 19, marginBottom: 6 }}>{viewers ? `Seen by ${viewers.length}` : 'Seen by …'}</T>
          <ScrollView>
            {viewers && !viewers.length && <T style={{ color: colors.muted, paddingVertical: 16 }}>Nobody has seen it yet.</T>}
            {(viewers ?? []).map((v) => (
              <Pressable
                key={v.uid}
                accessibilityRole="button"
                onPress={() => {
                  setViewersOpen(false);
                  router.push({ pathname: '/profile/[uid]', params: { uid: v.uid } });
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderColor: colors.surface100 }}
              >
                <UserAvatar uid={v.uid} name={v.name} size={46} rounded={999} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: fonts.bold, fontSize: 16 }} numberOfLines={1}>{v.name}</T>
                  {!!v.at && <T style={{ fontSize: 14, color: colors.muted }}>{ago(v.at)}</T>}
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

/** Reel covers already made this session (post id → picture). */
const reelCovers = new Map<string, string | null>();

/** A picture from a reel's video, made once per session. undefined = still loading, null = none. */
export function useReelCover(post: Post) {
  const [cover, setCover] = useState<string | null | undefined>(reelCovers.get(post.id));
  useEffect(() => {
    if (reelCovers.has(post.id)) return;
    let live = true;
    reelUrl(post.media[0].path)
      .then(async (url) => {
        const { getThumbnailAsync } = await import('expo-video-thumbnails');
        return (await getThumbnailAsync(url, { time: 600, quality: 0.6 })).uri;
      })
      .then(
        (u) => {
          reelCovers.set(post.id, u);
          if (live) setCover(u);
        },
        () => {
          reelCovers.set(post.id, null);
          if (live) setCover(null);
        },
      );
    return () => {
      live = false;
    };
  }, [post.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return cover;
}

/** A reel in the feed: a picture from the video with a play button; tap to watch it in Reels. */
function ReelPreview({ post, flat }: { post: Post; flat?: boolean }) {
  const cover = useReelCover(post);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Watch ${post.author.name}'s reel`}
      onPress={() => router.push({ pathname: '/reels', params: { start: post.id } })}
      style={{ height: flat ? 340 : 300, borderRadius: flat ? 0 : 16, marginHorizontal: flat ? -12 : 0, overflow: 'hidden', backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}
    >
      {cover ? <Image source={{ uri: cover }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" /> : cover === undefined ? <ActivityIndicator color={colors.lime} /> : null}
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFFFF', shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
        <Icon name="play" color={colors.navy} size={34} />
      </View>
      <View style={{ position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.lime }}>
        <Icon name="video" color={colors.navy} size={15} />
        <T style={{ fontSize: 14, fontFamily: fonts.extrabold, color: colors.navy }}>Reel</T>
      </View>
    </Pressable>
  );
}

function Action({ icon, label, color = colors.ink, a11y, onPress }: { icon: 'heart' | 'comment' | 'wallet' | 'share'; label: string; color?: string; a11y: string; onPress: () => void }) {
  const tint = icon === 'heart' && color === colors.danger ? colors.danger : icon === 'wallet' ? colors.lime600 : colors.muted;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46 }}>
      <Icon name={icon} color={tint} size={20} />
      <T style={{ fontSize: 15, fontFamily: fonts.bold, color }} numberOfLines={1} fit>
        {label}
      </T>
    </Pressable>
  );
}

/** Share as a lime pill with the app's own share PNG (tinted navy so it reads on the pale pill). */
function ShareButton({ onPress }: { onPress: () => void }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 4 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Share"
        onPress={onPress}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: colors.lime, backgroundColor: '#F4FBE0' }}
      >
        <Image source={require('../../assets/reels/share.png')} style={{ width: 20, height: 20 }} tintColor={colors.navy} resizeMode="contain" />
        <T style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.navy }} numberOfLines={1} fit>
          Share
        </T>
      </Pressable>
    </View>
  );
}

/** Up to 4 photos: one big, two side by side, or a grid. Tap one to see it full screen. */
function PostPhotos({ post, flat }: { post: Post; flat?: boolean }) {
  const paths = post.media.filter((m) => m.type === 'image').map((m) => m.path).slice(0, 4);
  const [uris, setUris] = useState<(string | null)[]>(paths.map(() => null));
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    paths.forEach((p, i) =>
      postPhoto(p).then(
        (u) => live && setUris((o) => o.map((x, j) => (j === i ? u : x))),
        () => {},
      ),
    );
    return () => {
      live = false;
    };
  }, [post.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = paths.length;
  return (
    <View style={{ marginHorizontal: flat ? -12 : 0, borderRadius: flat ? 0 : 16, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
      {paths.map((p, i) => (
        <Pressable
          key={p}
          accessibilityRole="imagebutton"
          accessibilityLabel={`Photo ${i + 1} of ${n}. Open`}
          onPress={() => setOpen(i)}
          style={{ width: n === 1 ? '100%' : n === 3 && i === 0 ? '100%' : '49.6%', height: n === 1 ? 340 : n === 3 && i === 0 ? 220 : 170, backgroundColor: colors.surface100 }}
        >
          {uris[i] ? <Image source={{ uri: uris[i] as string }} style={{ flex: 1 }} resizeMode="cover" /> : <ActivityIndicator color={colors.navy} style={{ flex: 1 }} />}
        </Pressable>
      ))}
      {open !== null && <PhotoViewer uri={uris[open]} name={post.author.name} visible onClose={() => setOpen(null)} />}
    </View>
  );
}

/** A post video: a picture from it with a play button. The player starts only when tapped (saves data and memory). */
function PostVideo({ path, flat }: { path: string; flat?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [cover, setCover] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let live = true;
    reelUrl(path).then(
      async (u) => {
        if (!live) return;
        setUrl(u);
        try {
          const { getThumbnailAsync } = await import('expo-video-thumbnails');
          const t = await getThumbnailAsync(u, { time: 600, quality: 0.6 });
          if (live) setCover(t.uri);
        } catch {}
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return (
    <View style={{ height: 300, marginHorizontal: flat ? -12 : 0, borderRadius: flat ? 0 : 16, overflow: 'hidden', backgroundColor: colors.navy }}>
      {failed ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ color: '#FFFFFF', fontSize: 16 }}>This video could not load.</T>
        </View>
      ) : playing && url ? (
        <InlinePlayer url={url} />
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Play video" disabled={!url} onPress={() => setPlaying(true)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {!!cover && <Image source={{ uri: cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="contain" />}
          {url ? (
            <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFFFFF', shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
              <Icon name="play" color={colors.navy} size={34} />
            </View>
          ) : (
            <ActivityIndicator color={colors.lime} />
          )}
        </Pressable>
      )}
    </View>
  );
}

function InlinePlayer({ url }: { url: string }) {
  const player = useVideoPlayer({ uri: url }, (p) => {
    p.loop = false;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}
