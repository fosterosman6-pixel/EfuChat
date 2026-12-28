import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { useBlocked } from '../lib/follows';
import { postViewCount } from '../lib/posts';
import { loadReels } from '../lib/reels';
import { colors, fonts } from '../lib/theme';
import type { Post } from '../lib/types';
import { useReelCover } from './PostCard';
import { Icon, T } from './ui';

/** A row of reels between posts, like TikTok. Hidden when there are none or they fail to load. */
export function ReelsStrip({ refreshKey = 0 }: { refreshKey?: number }) {
  const blocked = useBlocked();
  const [reels, setReels] = useState<Post[] | null>(null);
  const blockKey = [...blocked].join(',');
  useEffect(() => {
    let live = true;
    loadReels(new Set(blocked)).then(
      (r) => live && setReels(r.slice(0, 10)),
      () => live && setReels([]),
    );
    return () => {
      live = false;
    };
  }, [blockKey, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!reels?.length) return null;
  return (
    <View style={{ backgroundColor: '#FFFFFF', paddingVertical: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
        <Icon name="video" color={colors.lime600} size={22} />
        <T style={{ flex: 1, fontFamily: fonts.extrabold, fontSize: 22 }}>Reels</T>
        <Pressable accessibilityRole="button" accessibilityLabel="See all reels" onPress={() => router.push('/reels')} hitSlop={8}>
          <T style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.navy700 }}>See all ›</T>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}>
        {reels.map((r) => (
          <ReelTile key={r.id} post={r} />
        ))}
      </ScrollView>
    </View>
  );
}

function ReelTile({ post }: { post: Post }) {
  const cover = useReelCover(post);
  // The stored counter is never incremented; the real count is the views subcollection (same as posts).
  const [seen, setSeen] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    postViewCount(post.id).then(
      (n) => live && setSeen(n),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [post.id]);
  const views = Math.max(seen ?? 0, post.counts?.views ?? 0);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Watch ${post.author.name}'s reel`}
      onPress={() => router.push({ pathname: '/reels', params: { start: post.id } })}
      style={{ width: 124, height: 208, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.navy, justifyContent: 'space-between', padding: 8 }}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" />
      ) : cover === undefined ? (
        <ActivityIndicator color={colors.lime} style={{ position: 'absolute', top: 94, alignSelf: 'center' }} />
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Icon name="play" color="#FFFFFF" size={13} />
        <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.bold }}>{views >= 1000 ? `${(views / 1000).toFixed(1)}K` : `${views}`}</T>
      </View>
      <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.bold, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 4 }} numberOfLines={2}>
        {post.text || post.author.name}
      </T>
    </Pressable>
  );
}
