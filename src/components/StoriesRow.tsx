import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import type { Story } from '../lib/types';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { colors, fonts } from '../lib/theme';
import { Avatar, Icon, T } from './ui';
import { useLang } from '../lib/i18n';
import { useSession } from '../lib/session';
import { StoryGroup, storyPhoto, storyTextColor, subscribeStories } from '../lib/stories';
import { usePeople } from '../lib/usePeople';
import { MyStoryRing, StoryRing } from './StoryRing';

export function useStoryGroups() {
  const { user } = useSession();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  useEffect(() => (user ? subscribeStories(user.uid, setGroups) : undefined), [user]);
  return groups;
}

/** "Your story" (with my photo) plus a ring per person with live stories. */
export function StoriesRow({ light }: { light?: boolean } = {}) {
  const { t } = useLang();
  const { user, profile } = useSession();
  const groups = useStoryGroups();
  const mine = groups.find((g) => g.uid === user?.uid);
  const others = groups.filter((g) => g.uid !== user?.uid);
  const people = usePeople(others.map((g) => g.uid));

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 4, paddingTop: 8 }}>
      <MyStoryRing
        label={t('yourStory')}
        name={profile?.name ?? 'Me'}
        uri={profile?.photoURL}
        hasStories={!!mine}
        onView={() => user && router.push({ pathname: '/story/[uid]', params: { uid: user.uid } })}
        onAdd={() => router.push('/new-story')}
        light={light}
      />
      {others.map((g) => (
        <StoryRing
          key={g.uid}
          name={g.name}
          uri={people[g.uid]?.photoURL}
          label={g.name.split(' ')[0]}
          seen={g.seen}
          light={light}
          onPress={() => router.push({ pathname: '/story/[uid]', params: { uid: g.uid } })}
        />
      ))}
    </ScrollView>
  );
}

/** Facebook-style tall story cards: "Your story" first, then one card per person with live stories. */
export function StoryCards() {
  const { t } = useLang();
  const { user, profile } = useSession();
  const groups = useStoryGroups();
  const mine = groups.find((g) => g.uid === user?.uid);
  const others = groups.filter((g) => g.uid !== user?.uid);
  const people = usePeople(others.map((g) => g.uid));
  const W = 104;
  const H = 176;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mine ? 'Your story' : 'Add to your story'}
        onPress={() => (mine && user ? router.push({ pathname: '/story/[uid]', params: { uid: user.uid } }) : router.push('/new-story'))}
        style={{ width: W, height: H, borderRadius: 16, overflow: 'hidden', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line }}
      >
        <View style={{ height: 112, backgroundColor: colors.navy700, alignItems: 'center', justifyContent: 'center' }}>
          {profile?.photoURL ? (
            <Image source={{ uri: profile.photoURL }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" />
          ) : (
            <Avatar name={profile?.name ?? 'Me'} size={64} rounded={999} />
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add to your story"
          onPress={() => router.push('/new-story')}
          hitSlop={8}
          style={{ position: 'absolute', top: 94, alignSelf: 'center', width: 38, height: 38, borderRadius: 19, backgroundColor: colors.lime, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="plus" color={colors.navy} size={20} />
        </Pressable>
        <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: 10, paddingHorizontal: 4 }}>
          <T style={{ fontFamily: fonts.bold, fontSize: 14, textAlign: 'center' }} numberOfLines={1} fit>
            {t('yourStory')}
          </T>
        </View>
      </Pressable>
      {others.map((g) => {
        const last = g.stories[g.stories.length - 1];
        const bg = last?.bg || colors.navy700;
        return (
          <Pressable
            key={g.uid}
            accessibilityRole="button"
            accessibilityLabel={`Story from ${g.name}${g.seen ? '' : ', new'}`}
            onPress={() => router.push({ pathname: '/story/[uid]', params: { uid: g.uid } })}
            style={{ width: W, height: H, borderRadius: 16, overflow: 'hidden', backgroundColor: bg, padding: 8, justifyContent: 'space-between' }}
          >
            <CardPhoto story={last} />
            <View style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 3, borderColor: g.seen ? colors.soft : colors.lime, padding: 2, backgroundColor: bg }}>
              <Avatar name={g.name} size={32} rounded={999} uri={people[g.uid]?.photoURL} />
            </View>
            {!!last?.text && last.kind === 'text' && (
              <T style={{ color: storyTextColor(bg), fontSize: 14, fontFamily: fonts.bold, textAlign: 'center' }} numberOfLines={3}>
                {last.text}
              </T>
            )}
            <T style={{ color: last?.kind === 'text' ? storyTextColor(bg) : '#FFFFFF', fontSize: 15, fontFamily: fonts.bold, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: last?.kind === 'text' ? 0 : 4 }} numberOfLines={1} fit>
              {g.name.split(' ')[0]}
            </T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Behind a photo story's card: its picture. Video stories show a play mark. */
function CardPhoto({ story }: { story?: Story }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    if (story?.kind === 'image' && story.photo) storyPhoto(story.photo).then(setUri, () => {});
  }, [story?.kind, story?.photo]);
  if (story?.kind === 'video') {
    return (
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.navy }}>
        <Icon name="play" color="#FFFFFF" size={34} />
      </View>
    );
  }
  if (!uri) return null;
  return <Image source={{ uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="cover" />;
}
