import { useBarScroll } from '../../lib/barVisibility';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Wordmark } from '../../components/Logo';
import { PostCard } from '../../components/PostCard';
import { MarketStrip } from '../../components/MarketStrip';
import { ReelsStrip } from '../../components/ReelsStrip';
import { StoryCards } from '../../components/StoriesRow';
import { SkeletonPost } from '../../components/Skeleton';
import { UserAvatar } from '../../components/UserAvatar';
import { Button, Icon, IconButton, T } from '../../components/ui';
import { setFollowing, useBlocked, useFollowing } from '../../lib/follows';
import { usePeople } from '../../lib/usePeople';
import { Feed, subscribeFeed } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';
import type { Post } from '../../lib/types';


export default function Home() {
  const barScroll = useBarScroll();
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const following = useFollowing();
  const blocked = useBlocked();
  const [feed, setFeed] = useState<Feed>('For you');
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const people = usePeople((posts ?? []).map((p) => p.uid));
  const followSet = new Set(following);
  const followKey = following.join(',');
  const blockKey = [...blocked].join(',');
  useEffect(() => {
    setPosts(null);
    return subscribeFeed(feed, { following, town: profile?.town, blocked }, setPosts);
  }, [feed, followKey, blockKey, profile?.town, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const empty =
    feed === 'Following'
      ? 'Follow people to see their posts here. Tap a name on any post to open their profile.'
      : 'No posts yet. Be the first: tap + and choose Post.';

  const first = (profile?.name ?? '').split(' ')[0];

  return (
    <View style={{ flex: 1, backgroundColor: '#E4E8EF' }}>
      <View style={{ backgroundColor: colors.navy, paddingTop: insets.top + 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 6 }}>
          <View style={{ flex: 1 }}>
            <Wordmark size={24} tagline />
          </View>
          <IconButton name="bell" label="Notifications" onPress={() => router.push('/notifications')} />
          <IconButton name="dots" label="More" onPress={() => router.push('/settings')} />
        </View>
        <Pressable accessibilityRole="search" accessibilityLabel="Search EfuChat" onPress={() => router.push('/explore')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, marginBottom: 8, minHeight: 46, paddingLeft: 14, paddingRight: 6, borderRadius: 999, backgroundColor: '#FFFFFF' }}>
          <Icon name="search" color={colors.muted} size={20} />
          <T style={{ flex: 1, color: colors.muted, fontSize: 16 }}>Search EfuChat</T>
          <IconButton name="filter" label="Search filters" color={colors.navy} onPress={() => router.push('/explore')} />
        </Pressable>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {(['For you', 'Following', 'Reels', 'Marketplace'] as const).map((f) => {
            const on = (f === 'For you' || f === 'Following') && f === feed;
            return (
              <Pressable key={f} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => (f === 'Reels' ? router.push('/reels') : f === 'Marketplace' ? router.push('/market') : setFeed(f))} style={{ paddingHorizontal: 6, alignItems: 'center', paddingTop: 10 }}>
                <T numberOfLines={1} style={{ fontSize: 16, fontFamily: on ? fonts.displayXb : fonts.displaySemi, color: on ? '#FFFFFF' : colors.soft, paddingBottom: 8 }}>
                  {f}
                </T>
                <View style={{ alignSelf: 'stretch', height: 3, backgroundColor: on ? colors.lime : 'transparent' }} />
              </Pressable>
            );
          })}
        </View>
      </View>
      <FlatList onScroll={barScroll} scrollEventThrottle={16}
        data={posts ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingBottom: 130, gap: 8 }}
        refreshControl={<RefreshControl refreshing={posts === null} onRefresh={() => setRefreshKey((k) => k + 1)} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View style={{ gap: 8 }}>
            <View style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingTop: 12 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Write a post" onPress={() => router.push('/create-post')} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                {profile && <UserAvatar uid={profile.uid} name={profile.name} size={44} rounded={999} uri={profile.photoURL} />}
                <View style={{ flex: 1, minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.line }}>
                  <T style={{ color: colors.muted, fontSize: 16 }} numberOfLines={1}>
                    {first ? `What's on your mind, ${first}?` : "What's on your mind?"}
                  </T>
                </View>
              </Pressable>
              <View style={{ flexDirection: 'row', marginTop: 10, borderTopWidth: 1, borderColor: colors.surface100 }}>
                <Quick icon="edit" label="Post" primary onPress={() => router.push('/create-post')} />
                <Quick icon="video" label="Reel" onPress={() => router.push('/create-reel')} />
                <Quick icon="store" label="Sell" onPress={() => router.push('/sell')} />
              </View>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', paddingVertical: 12 }}>
              <StoryCards />
            </View>
          </View>
        }
        ListEmptyComponent={
          posts === null ? (<><SkeletonPost /><SkeletonPost /></>) : (
            <View style={{ gap: 8 }}>
              <View style={{ alignItems: 'center', gap: 14, paddingVertical: 32, paddingHorizontal: 24, backgroundColor: '#FFFFFF' }}>
                <T style={{ textAlign: 'center', color: colors.muted, lineHeight: 21 }}>{empty}</T>
                {feed === 'For you' && <Button title="Write a post" icon="edit" onPress={() => router.push('/create-post')} style={{ alignSelf: 'stretch' }} />}
              </View>
              {feed === 'For you' && <ReelsStrip refreshKey={refreshKey} />}
              {feed === 'For you' && <MarketStrip />}
            </View>
          )
        }
        renderItem={({ item, index }) => (
          <View style={{ gap: 8 }}>
            <PostCard
              flat
              post={item}
              photo={people[item.uid]?.photoURL}
              following={followSet.has(item.uid)}
              onFollow={profile && item.uid !== profile.uid ? () => setFollowing(profile.uid, item.uid, true).catch(() => {}) : undefined}
            />
            {feed === 'For you' && index === Math.min(1, (posts?.length ?? 1) - 1) && <ReelsStrip refreshKey={refreshKey} />}
            {feed === 'For you' && index === Math.min(1, (posts?.length ?? 1) - 1) && <MarketStrip />}
          </View>
        )}
      />
    </View>
  );
}

function Quick({ icon, label, primary, onPress }: { icon: 'edit' | 'video' | 'store'; label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 40, borderRadius: 999, marginHorizontal: 3, backgroundColor: primary ? colors.lime : '#FFFFFF', borderWidth: primary ? 0 : 1, borderColor: colors.line }}>
      <Icon name={icon} color={icon === 'video' ? '#EF4444' : icon === 'store' ? colors.navy : colors.navy} size={20} />
      <T style={{ fontSize: 15, fontFamily: fonts.display, color: colors.navy }}>{label}</T>
    </Pressable>
  );
}
