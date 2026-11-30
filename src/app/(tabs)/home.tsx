import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Wordmark } from '../../components/Logo';
import { PostCard } from '../../components/PostCard';
import { StoriesRow } from '../../components/StoriesRow';
import { Button, Header, Icon, IconButton, T } from '../../components/ui';
import { setFollowing, useBlocked, useFollowing } from '../../lib/follows';
import { usePeople } from '../../lib/usePeople';
import { Feed, subscribeFeed } from '../../lib/posts';
import { useSession } from '../../lib/session';
import { colors, fonts } from '../../lib/theme';
import type { Post } from '../../lib/types';


export default function Home() {
  const { profile } = useSession();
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
      : feed === 'Near me' && !profile?.town
        ? 'Add your town in Me to see posts from people near you.'
        : 'No posts yet. Be the first: tap + and choose Post.';

  return (
    <View style={{ flex: 1 }}>
      <Header>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 8 }}>
          <View style={{ flex: 1 }}>
            <Wordmark size={24} />
          </View>
          <IconButton name="bell" label="Notifications" onPress={() => router.push('/notifications')} />
        </View>
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Search posts, people and topics"
          onPress={() => router.push('/explore')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, marginHorizontal: 8, marginTop: 6, paddingHorizontal: 14, borderRadius: 14, backgroundColor: '#FFFFFF' }}
        >
          <Icon name="search" color={colors.muted} size={20} />
          <T style={{ flex: 1, color: colors.muted, fontSize: 16 }} numberOfLines={1}>Search posts, people, topics…</T>
        </Pressable>
        <StoriesRow />
      </Header>

      <FlatList
        data={posts ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 16, gap: 10 }}
        refreshControl={<RefreshControl refreshing={posts === null} onRefresh={() => setRefreshKey((k) => k + 1)} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', paddingTop: 10, paddingBottom: 2 }}>
            {(['For you', 'Reels', 'Following', 'Near me'] as const).map((f) => {
              const on = f === feed;
              return (
                <Pressable
                  key={f}
                  accessibilityRole={f === 'Reels' ? 'button' : 'tab'}
                  accessibilityState={{ selected: on }}
                  onPress={() => (f === 'Reels' ? router.push('/reels') : setFeed(f))}
                  style={{ flex: 1, alignItems: 'center', gap: 6, paddingTop: 6 }}
                >
                  <T
                    numberOfLines={1}
                    fit
                    style={{ fontSize: 17, fontFamily: on ? fonts.extrabold : fonts.semibold, color: on ? colors.ink : colors.muted }}
                  >
                    {f}
                  </T>
                  <View style={{ width: '70%', height: 3, borderRadius: 999, backgroundColor: on ? colors.lime : 'transparent' }} />
                </Pressable>
              );
            })}
          </View>
        }
        ListEmptyComponent={
          posts === null ? undefined : (
            <View style={{ alignItems: 'center', gap: 14, paddingTop: 40, paddingHorizontal: 24 }}>
              <T style={{ textAlign: 'center', color: colors.muted, lineHeight: 21 }}>{empty}</T>
              {feed === 'For you' && <Button title="Write a post" icon="edit" onPress={() => router.push('/create-post')} style={{ alignSelf: 'stretch' }} />}
            </View>
          )
        }
        renderItem={({ item }) => (
          <PostCard
            post={item}
            photo={people[item.uid]?.photoURL}
            following={followSet.has(item.uid)}
            onFollow={profile && item.uid !== profile.uid ? () => setFollowing(profile.uid, item.uid, true).catch(() => {}) : undefined}
          />
        )}
      />
    </View>
  );
}
