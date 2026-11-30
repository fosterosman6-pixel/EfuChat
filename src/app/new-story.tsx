import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { dialog } from '../components/Dialog';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconButton, T, ScaledTextInput } from '../components/ui';
import { useSession } from '../lib/session';
import { MAX_STORY_SECONDS, postMediaStory, postTextStory, STORY_BACKGROUNDS, storyTextColor } from '../lib/stories';
import type { IconName } from '../lib/icons';
import { colors, fonts } from '../lib/theme';

type Picked = { kind: 'image' | 'video'; uri: string; secs: number };

/** Add to story: choose Camera, Gallery or Text; photos and videos get a preview with a caption before posting. */
export default function NewStory() {
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'pick' | 'text'>('pick');
  const [media, setMedia] = useState<Picked | null>(null);

  async function choose(camera: boolean) {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images', 'videos'], videoMaxDuration: MAX_STORY_SECONDS, quality: 0.8 };
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) return dialog('Camera is off', 'Allow the camera in your phone settings to add a photo or video.');
      }
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      const video = a.type === 'video';
      const secs = Math.round((a.duration ?? 0) / 1000);
      if (video && secs > MAX_STORY_SECONDS + 1) return dialog('Video too long', `A story video can be up to ${MAX_STORY_SECONDS} seconds.`);
      setMedia({ kind: video ? 'video' : 'image', uri: a.uri, secs });
    } catch {
      dialog('Could not open it', 'Try again.');
    }
  }

  if (media) return <MediaPreview media={media} onClose={() => setMedia(null)} />;
  if (mode === 'pick') {
    return (
      <View style={{ flex: 1, backgroundColor: '#0F1B38', paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <IconButton name="close" label="Close" onPress={() => router.back()} />
          <T style={{ flex: 1, textAlign: 'center', color: '#FFFFFF', fontSize: 20, fontFamily: fonts.extrabold, marginRight: 48 }}>Add to story</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 40 }}>
          <Choice icon="camera" title="Camera" sub="Photo or video" onPress={() => choose(true)} />
          <Choice icon="image" title="Gallery" sub="Pick from phone" onPress={() => choose(false)} />
        </View>
        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          <Choice icon="edit" title="Text" sub="Words on a colour" lime onPress={() => setMode('text')} />
        </View>
        <View style={{ flex: 1 }} />
        <T style={{ textAlign: 'center', color: colors.soft, fontSize: 15 }}>{`Stories disappear after 24 hours. Videos up to ${MAX_STORY_SECONDS} seconds.`}</T>
      </View>
    );
  }
  return <TextStory onBack={() => setMode('pick')} />;
}

function Choice({ icon, title, sub, lime, onPress }: { icon: IconName; title: string; sub: string; lime?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minHeight: 150, borderRadius: 20, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: lime ? colors.lime : pressed ? colors.navy : colors.navy700 })}
    >
      <Icon name={icon} color={lime ? colors.navy : '#FFFFFF'} size={38} />
      <T style={{ fontSize: 18, fontFamily: fonts.extrabold, color: lime ? colors.navy : '#FFFFFF' }}>{title}</T>
      <T style={{ fontSize: 15, color: lime ? colors.navy : colors.soft }}>{sub}</T>
    </Pressable>
  );
}

function MediaPreview({ media, onClose }: { media: Picked; onClose: () => void }) {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const player = useVideoPlayer(media.kind === 'video' ? { uri: media.uri } : null, (p) => {
    p.loop = true;
    p.play();
  });

  async function post() {
    if (!profile || progress !== null) return;
    setProgress(0);
    try {
      await postMediaStory(profile, media.kind, media.uri, caption, setProgress);
      router.back();
    } catch (e) {
      setProgress(null);
      dialog('Story not posted', e instanceof Error && /too large|You have/.test(e.message) ? e.message : 'Check your connection and try again.');
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#000000' }} behavior="padding">
      {media.kind === 'image' ? (
        <Image source={{ uri: media.uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} resizeMode="contain" />
      ) : (
        <VideoView player={player} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="contain" nativeControls={false} />
      )}
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton name="close" label="Discard" onPress={onClose} />
        {media.kind === 'video' && (
          <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.5)', marginRight: 8 }}>
            <T style={{ color: '#FFFFFF', fontSize: 15, fontFamily: fonts.bold }}>{`${Math.floor(media.secs / 60)}:${String(media.secs % 60).padStart(2, '0')} / 1:00`}</T>
          </View>
        )}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
        <ScaledTextInput
          accessibilityLabel="Caption"
          value={caption}
          onChangeText={setCaption}
          placeholder="Add a caption…"
          placeholderTextColor="rgba(255,255,255,0.7)"
          maxLength={280}
          style={{ minHeight: 52, borderRadius: 26, paddingHorizontal: 18, backgroundColor: 'rgba(0,0,0,0.55)', color: '#FFFFFF', fontSize: 16 }}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, paddingBottom: insets.bottom + 14, backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6 }}>
          <Icon name="lock" color="#FFFFFF" size={16} />
          <T style={{ color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 15 }} numberOfLines={1} fit>
            {progress === null ? 'Seen by: people on EfuChat' : media.kind === 'video' ? `Uploading ${Math.round(progress * 100)}%…` : 'Posting…'}
          </T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Post story"
          onPress={post}
          disabled={progress !== null}
          style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}
        >
          {progress !== null ? <ActivityIndicator color={colors.navy} /> : <Icon name="send" color={colors.navy} size={24} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function TextStory({ onBack }: { onBack: () => void }) {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [bg, setBg] = useState<string>(STORY_BACKGROUNDS[0]);
  const [busy, setBusy] = useState(false);
  const fg = storyTextColor(bg);

  async function post() {
    if (!profile || !text.trim()) return;
    setBusy(true);
    try {
      await postTextStory(profile, text, bg);
      router.back();
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: bg }} behavior="padding">
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
        <IconButton name="back" label="Back" color={fg} onPress={onBack} />
      </View>

      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 28 }}>
        <ScaledTextInput
          accessibilityLabel="Story text"
          value={text}
          onChangeText={setText}
          placeholder="Type a status"
          placeholderTextColor={fg === '#FFFFFF' ? 'rgba(255,255,255,0.6)' : 'rgba(10,34,83,0.5)'}
          multiline
          autoFocus
          maxLength={280}
          style={{ color: fg, fontSize: 32, lineHeight: 42, fontFamily: fonts.extrabold, textAlign: 'center' }}
        />
      </View>

      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, paddingBottom: 16 }}>
        {STORY_BACKGROUNDS.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="radio"
            accessibilityLabel={`Background ${c}`}
            accessibilityState={{ checked: c === bg }}
            onPress={() => setBg(c)}
            style={{ width: 36, height: 36, borderRadius: 999, backgroundColor: c, borderWidth: c === bg ? 3 : 2, borderColor: c === bg ? '#FFFFFF' : 'rgba(255,255,255,0.4)' }}
          />
        ))}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, paddingBottom: insets.bottom + 14, backgroundColor: 'rgba(0,0,0,0.18)' }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6 }}>
          <Icon name="lock" color="#FFFFFF" size={16} />
          <T style={{ color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 15 }} numberOfLines={1} fit>Seen by: people on EfuChat</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Post story"
          onPress={post}
          disabled={busy || !text.trim()}
          style={{ width: 56, height: 56, borderRadius: 999, backgroundColor: text.trim() ? colors.lime : 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' }}
        >
          {busy ? <ActivityIndicator color={colors.navy} /> : <Icon name="send" color={text.trim() ? colors.navy : 'rgba(255,255,255,0.7)'} size={24} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
