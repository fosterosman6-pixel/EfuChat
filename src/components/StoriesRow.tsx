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
  // Round tiles, as in the approved Home draft: a ring for unseen stories, the name under it.
  const R = 68;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 14 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mine ? 'Your story' : 'Add to your story'}
        onPress={() => (mine && user ? router.push({ pathname: '/story/[uid]', params: { uid: user.uid } }) : router.push('/new-story'))}
        style={{ width: 84, alignItems: 'center', gap: 6 }}
      >
        <View style={{ width: R + 8, height: R + 8, alignItems: 'center', justifyContent: 'center' }}>
          <Avatar name={profile?.name ?? 'Me'} size={R} rounded={999} uri={profile?.photoURL} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add to your story"
            onPress={() => router.push('/new-story')}
            hitSlop={8}
            style={{ position: 'absolute', right: 0, bottom: 0, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.lime, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="plus" color={colors.navy} size={14} />
          </Pressable>
        </View>
        <T style={{ fontFamily: fonts.bold, fontSize: 15, textAlign: 'center' }} numberOfLines={1} fit>
          {t('yourStory')}
        </T>
      </Pressable>
      {others.map((g) => (
        <Pressable
          key={g.uid}
          accessibilityRole="button"
          accessibilityLabel={`Story from ${g.name}${g.seen ? '' : ', new'}`}
          onPress={() => router.push({ pathname: '/story/[uid]', params: { uid: g.uid } })}
          style={{ width: 84, alignItems: 'center', gap: 6 }}
        >
          <View style={{ width: R + 8, height: R + 8, borderRadius: (R + 8) / 2, borderWidth: 3, borderColor: g.seen ? colors.soft : colors.lime, alignItems: 'center', justifyContent: 'center' }}>
            <Avatar name={g.name} size={R} rounded={999} uri={people[g.uid]?.photoURL} />
          </View>
          <T style={{ fontSize: 15, fontFamily: fonts.bold, textAlign: 'center' }} numberOfLines={1} fit>
            {g.name.split(' ')[0]}
          </T>
        </Pressable>
      ))}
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
