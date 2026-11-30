import { Pressable, View } from 'react-native';
import { colors, fonts } from '../lib/theme';
import { Avatar, Icon, T } from './ui';

export function StoryRing({ name, seen, onPress, label, uri, light }: { name: string; seen: boolean; onPress: () => void; label: string; uri?: string | null; /** on a white background */ light?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Story from ${name}${seen ? '' : ', new'}`} onPress={onPress} style={{ alignItems: 'center', gap: 4, width: 90 }}>
      <View style={{ width: 62, height: 62, borderRadius: 999, borderWidth: 3, borderColor: seen ? colors.muted : colors.lime, padding: 3 }}>
        <Avatar name={name} size={50} rounded={999} uri={uri} />
      </View>
      <T style={{ fontSize: 14, color: light ? colors.ink : '#E3E8F2', fontFamily: light ? fonts.semibold : undefined }} numberOfLines={1} fit>
        {label}
      </T>
    </Pressable>
  );
}

/** My own ring: my photo with a + to add; tapping shows my stories when I have some. */
export function MyStoryRing({ label, name, uri, hasStories, onView, onAdd, light }: { label: string; name: string; uri?: string | null; hasStories: boolean; onView: () => void; onAdd: () => void; light?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hasStories ? 'Your story' : 'Add to your story'} onPress={hasStories ? onView : onAdd} style={{ alignItems: 'center', gap: 4, width: 90 }}>
      <View style={{ width: 62, height: 62, borderRadius: 999, borderWidth: hasStories ? 3 : 2, borderStyle: hasStories ? 'solid' : 'dashed', borderColor: hasStories || light ? colors.lime : colors.soft, padding: 3 }}>
        <Avatar name={name} size={hasStories ? 50 : 52} rounded={999} uri={uri} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add to your story"
          onPress={onAdd}
          hitSlop={8}
          style={{ position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.lime, borderWidth: 3, borderColor: light ? '#FFFFFF' : colors.navy, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="plus" color={colors.navy} size={14} />
        </Pressable>
      </View>
      <T style={{ fontSize: 14, color: light ? colors.ink : '#FFFFFF', fontFamily: fonts.bold }} numberOfLines={1} fit>
        {label}
      </T>
    </Pressable>
  );
}

export function AddStoryRing({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Add to your story" onPress={onPress} style={{ alignItems: 'center', gap: 4, width: 90 }}>
      <View style={{ width: 62, height: 62, borderRadius: 999, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="plus" color={colors.lime} size={26} />
      </View>
      <T style={{ fontSize: 14, color: '#FFFFFF', fontFamily: fonts.bold }} numberOfLines={1} fit>
        {label}
      </T>
    </Pressable>
  );
}
