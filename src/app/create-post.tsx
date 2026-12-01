import { dialog } from '../components/Dialog';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canEditVideo } from '../../modules/efuchat-video-edit/src';
import { TownPicker } from '../components/TownPicker';
import { Avatar, Header, Icon, T, ScaledTextInput } from '../components/ui';
import { VideoEditor } from '../components/VideoEditor';
import type { IconName } from '../lib/icons';
import { createPost, hashtagsIn, MAX_POST_PHOTOS, MAX_POST_VIDEO_SECONDS } from '../lib/posts';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';

const MAX = 2000;

export default function CreatePost() {
  const { profile } = useSession();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [poll, setPoll] = useState<string[] | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [video, setVideo] = useState<{ uri: string; secs: number } | null>(null);
  const [editing, setEditing] = useState<{ uri: string; camera: boolean } | null>(null);
  const [town, setTown] = useState<string | null>(profile?.town ?? null);
  const [townOpen, setTownOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  const pollOk = !poll || poll.filter((o) => o.trim()).length >= 2;
  const hasMedia = photos.length > 0 || !!video;
  const canPost = !busy && pollOk && (text.trim().length > 0 || hasMedia || (poll?.filter((o) => o.trim()).length ?? 0) >= 2);

  async function post() {
    if (!profile || !canPost) return;
    setBusy(true);
    setProgress(hasMedia ? 0 : null);
    try {
      await createPost(profile, text, poll ?? undefined, { photos, video: video?.uri, town, onProgress: setProgress });
      router.back();
    } catch (e) {
      dialog('Could not post', e instanceof Error && /You have|under 100 MB|too large/.test(e.message) ? e.message : 'Check your connection and try again.');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function addPhotos() {
    if (video) return dialog('One kind at a time', 'A post can have photos or a video. Remove the video first.');
    if (poll) return dialog('One kind at a time', 'A poll cannot have photos. Remove the poll first.');
    const room = MAX_POST_PHOTOS - photos.length;
    if (room <= 0) return dialog('4 photos at most', 'Remove one to add another.');
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 0.9 });
      if (!r.canceled) setPhotos([...photos, ...r.assets.map((a) => a.uri)].slice(0, MAX_POST_PHOTOS));
    } catch {
      dialog('Could not open your photos', 'Try again.');
    }
  }

  function addVideo() {
    if (photos.length) return dialog('One kind at a time', 'A post can have photos or a video. Remove the photos first.');
    if (poll) return dialog('One kind at a time', 'A poll cannot have a video. Remove the poll first.');
    dialog('Add a video', undefined, [
      { text: 'Record', onPress: () => pickVideo(true) },
      { text: 'Choose from gallery', onPress: () => pickVideo(false) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function pickVideo(camera: boolean) {
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], videoMaxDuration: camera ? MAX_POST_VIDEO_SECONDS : undefined, quality: 1 };
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) return dialog('Camera is off', 'Allow the camera in your phone settings to record a video.');
      }
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      const secs = Math.round((a.duration ?? 0) / 1000);
      if (canEditVideo) setEditing({ uri: a.uri, camera });
      else if (secs > MAX_POST_VIDEO_SECONDS + 1) dialog('Video too long', 'A post video can be up to 3 minutes.');
      else setVideo({ uri: a.uri, secs });
    } catch {
      dialog('Could not open the video', 'Try again.');
    }
  }

  const tags = hashtagsIn(text);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#FFFFFF' }} behavior="padding">
      <Header
        title="New post"
        onBack={() => router.back()}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !canPost }}
            onPress={post}
            disabled={!canPost}
            style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: canPost ? colors.lime : 'rgba(255,255,255,0.18)', justifyContent: 'center', marginRight: 6 }}
          >
            <T style={{ color: canPost ? colors.navy : 'rgba(255,255,255,0.7)', fontFamily: fonts.extrabold }}>{busy ? 'Posting…' : 'Post'}</T>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={profile?.name ?? 'Me'} size={44} uri={profile?.photoURL} />
          <View style={{ gap: 4 }}>
            <T style={{ fontFamily: fonts.bold }}>{profile?.name}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderColor: colors.navy, borderRadius: 999, paddingHorizontal: 10, minHeight: 30 }}>
                <Icon name="globe" color={colors.navy} size={15} />
                <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.navy }}>Everyone</T>
              </View>
              {!!town && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Place: ${town}. Remove`} onPress={() => setTown(null)} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1.5, borderColor: colors.lime600, borderRadius: 999, paddingHorizontal: 10, minHeight: 30 }}>
                  <Icon name="pin" color={colors.lime600} size={15} />
                  <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.lime600 }}>{town}</T>
                  <Icon name="close" color={colors.lime600} size={14} />
                </Pressable>
              )}
            </View>
          </View>
        </View>

        <ScaledTextInput
          accessibilityLabel="What's happening?"
          value={text}
          onChangeText={setText}
          placeholder={poll ? 'Ask a question…' : `What's happening${town ? ` in ${town}` : ''}?`}
          placeholderTextColor="#8A93A8"
          multiline
          autoFocus
          maxLength={MAX}
          style={{ fontFamily: fonts.regular, fontSize: 20, lineHeight: 28, color: colors.ink, minHeight: 110, textAlignVertical: 'top' }}
        />
        {tags.length > 0 && <T style={{ fontSize: 15, color: colors.lime600, fontFamily: fonts.bold }}>{tags.map((t) => `#${t}`).join('  ')}</T>}

        {photos.length > 0 && (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, borderRadius: 14, overflow: 'hidden' }}>
              {photos.map((u, i) => (
                <View key={u + i} style={{ width: photos.length === 1 ? '100%' : '49.4%', height: photos.length === 1 ? 260 : 140 }}>
                  <Image source={{ uri: u }} style={{ flex: 1 }} resizeMode="cover" accessibilityLabel={`Photo ${i + 1}`} />
                  <Pressable accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} hitSlop={8} onPress={() => setPhotos(photos.filter((_, j) => j !== i))} style={{ position: 'absolute', top: 6, right: 6, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="close" color="#FFFFFF" size={18} />
                  </Pressable>
                </View>
              ))}
            </View>
            <T style={{ fontSize: 14, color: colors.muted, textAlign: 'center' }}>{`${photos.length} of ${MAX_POST_PHOTOS} photos`}</T>
          </View>
        )}
        {video && (
          <View style={{ gap: 6 }}>
            <VideoPreview uri={video.uri} secs={video.secs} />
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
              {canEditVideo && (
                <Pressable accessibilityRole="button" onPress={() => setEditing({ uri: video.uri, camera: false })} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
                  <T style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.navy700 }}>Edit video</T>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" onPress={() => setVideo(null)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
                <T style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.danger }}>Remove video</T>
              </Pressable>
            </View>
          </View>
        )}
        {progress !== null && (
          <View style={{ gap: 6 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface100 }}>
              <View style={{ width: `${Math.round(progress * 100)}%`, height: 8, borderRadius: 4, backgroundColor: colors.lime }} />
            </View>
            <T style={{ fontSize: 15, color: colors.muted, textAlign: 'center' }}>{`Uploading… ${Math.round(progress * 100)}%`}</T>
          </View>
        )}

        {poll && (
          <View style={{ gap: 8 }}>
            {poll.map((o, i) => (
              <ScaledTextInput
                key={i}
                accessibilityLabel={`Poll option ${i + 1}`}
                value={o}
                onChangeText={(v) => setPoll(poll.map((x, j) => (j === i ? v : x)))}
                placeholder={`Option ${i + 1}`}
                placeholderTextColor="#8A93A8"
                maxLength={40}
                style={{ height: 46, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface100, borderRadius: 12, paddingHorizontal: 14, fontFamily: fonts.regular, fontSize: 15, color: colors.ink }}
              />
            ))}
            <View style={{ flexDirection: 'row', gap: 16 }}>
              {poll.length < 4 && (
                <Pressable accessibilityRole="button" onPress={() => setPoll([...poll, ''])}>
                  <T style={{ color: colors.lime600, fontFamily: fonts.bold }}>+ Add option</T>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" onPress={() => setPoll(null)}>
                <T style={{ color: colors.danger, fontFamily: fonts.bold }}>Remove poll</T>
              </Pressable>
            </View>
            <T style={{ fontSize: 14, color: colors.muted }}>Polls stay open for 24 hours.</T>
          </View>
        )}

        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Opt icon="poll" label="Poll" on={!!poll} onPress={() => (hasMedia ? dialog('One kind at a time', 'A post with photos or a video cannot be a poll.') : setPoll(poll ?? ['', '']))} />
          <Opt icon="image" label="Photo" on={photos.length > 0} onPress={addPhotos} />
          <Opt icon="reels" label="Video" on={!!video} onPress={addVideo} />
          <Opt icon="pin" label="Location" on={!!town} onPress={() => setTownOpen(true)} />
          <Opt icon="wallet" label="Sell item" tint onPress={() => router.replace('/sell')} />
        </View>
        <T style={{ fontSize: 14, color: colors.muted, paddingBottom: insets.bottom }}>
          {text.length}/{MAX} · Posts follow the EfuChat community rules.
        </T>
      </ScrollView>
      <TownPicker visible={townOpen} onClose={() => setTownOpen(false)} current={town ?? 'No place'} anywhere="No place" counts={() => 0} total={0} noCounts onPick={(t) => { setTown(t === 'No place' ? null : t); setTownOpen(false); }} />
      {editing && (
        <VideoEditor
          uri={editing.uri}
          maxSeconds={MAX_POST_VIDEO_SECONDS}
          startTab={editing.camera ? 'filters' : 'trim'}
          onCancel={() => setEditing(null)}
          onDone={(uri, secs) => {
            setEditing(null);
            setVideo({ uri, secs });
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function Opt({ icon, label, onPress, on, tint }: { icon: IconName; label: string; onPress: () => void; on?: boolean; tint?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: on ? colors.navy : tint ? colors.lime100 : colors.surface100 }}
    >
      <Icon name={icon} color={on ? colors.lime : tint ? colors.lime600 : colors.navy} size={18} />
      <T style={{ fontSize: 15, fontFamily: fonts.bold, color: on ? '#FFFFFF' : colors.ink }}>{label}</T>
    </Pressable>
  );
}

function VideoPreview({ uri, secs }: { uri: string; secs: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <View style={{ height: 280, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000000' }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />
      <View style={{ position: 'absolute', top: 8, right: 8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.bold }}>{`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}</T>
      </View>
    </View>
  );
}
