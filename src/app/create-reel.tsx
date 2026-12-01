import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { canEditVideo } from '../../modules/efuchat-video-edit/src';
import { dialog } from '../components/Dialog';
import { Header, Icon, ScaledTextInput, T } from '../components/ui';
import { VideoEditor } from '../components/VideoEditor';
import type { IconName } from '../lib/icons';
import { createReel, MAX_REEL_SECONDS, REELS_ENABLED } from '../lib/reels';
import { useSession } from '../lib/session';
import { colors, fonts } from '../lib/theme';

const MAX_CAPTION = 2000;

/** New reel: record or pick a video, trim / crop / filter it, preview it, write a caption, upload. */
export default function CreateReel() {
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const [picked, setPicked] = useState<{ uri: string; camera: boolean } | null>(null);
  const [video, setVideo] = useState<{ uri: string; secs: number } | null>(null);
  const [caption, setCaption] = useState('');
  const [progress, setProgress] = useState<number | null>(null);

  if (!REELS_ENABLED) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.surface100 }}>
        <Header title="New reel" onBack={() => router.back()} />
        <T style={{ padding: 24, fontSize: 17, lineHeight: 25 }}>Reels are not switched on yet.</T>
      </View>
    );
  }

  async function take(camera: boolean) {
    // Long gallery videos are allowed in: the editor trims them to 60 seconds.
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], videoMaxDuration: camera ? MAX_REEL_SECONDS : undefined, quality: 1 };
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) return dialog('Camera is off', 'Allow the camera in your phone settings to record a reel.');
      }
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      const s = Math.round((a.duration ?? 0) / 1000);
      if (canEditVideo) setPicked({ uri: a.uri, camera });
      else if (s > MAX_REEL_SECONDS + 1) dialog('Video too long', `A reel can be up to ${MAX_REEL_SECONDS} seconds.`);
      else setVideo({ uri: a.uri, secs: s });
    } catch {
      dialog('Could not open the video', 'Try again.');
    }
  }

  async function post() {
    if (!video || !profile) return;
    setProgress(0);
    try {
      await createReel(profile, video.uri, caption, setProgress);
      router.back();
    } catch (e) {
      setProgress(null);
      dialog('Reel not posted', e instanceof Error && /You have|under 100 MB/.test(e.message) ? e.message : 'Check your connection and try again.');
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.surface100 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title="New reel" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        {!video ? (
          <>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Tile icon="video" title="Record" sub={`Up to ${MAX_REEL_SECONDS} s`} lime onPress={() => take(true)} />
              <Tile icon="image" title="Gallery" sub="Pick a video" onPress={() => take(false)} />
            </View>
            <T style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>
              {canEditVideo ? 'After you pick, you can trim, crop and add a filter. Big videos are made smaller so they use less data.' : `Up to ${MAX_REEL_SECONDS} seconds.`}
            </T>
          </>
        ) : (
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, gap: 12 }}>
            <Preview uri={video.uri} secs={video.secs} />
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
              {canEditVideo && (
                <Pressable accessibilityRole="button" disabled={progress !== null} onPress={() => setPicked({ uri: video.uri, camera: false })} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
                  <T style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.navy700 }}>Edit video</T>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" disabled={progress !== null} onPress={() => setVideo(null)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
                <T style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.navy700 }}>Change video</T>
              </Pressable>
            </View>
            <View>
              <ScaledTextInput
                accessibilityLabel="Caption"
                value={caption}
                onChangeText={setCaption}
                placeholder="Write a caption… use #hashtags"
                placeholderTextColor={colors.muted}
                multiline
                maxLength={MAX_CAPTION}
                editable={progress === null}
                style={{ minHeight: 100, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, padding: 14, paddingBottom: 26, fontSize: 17, textAlignVertical: 'top', color: colors.ink }}
              />
              <T style={{ position: 'absolute', right: 12, bottom: 6, fontSize: 13, color: colors.muted }}>{`${caption.length}/${MAX_CAPTION}`}</T>
            </View>
            {progress !== null && (
              <View style={{ gap: 6 }}>
                <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface100 }}>
                  <View style={{ width: `${Math.round(progress * 100)}%`, height: 8, borderRadius: 4, backgroundColor: colors.lime }} />
                </View>
                <T style={{ fontSize: 15, color: colors.muted, textAlign: 'center' }}>{`Uploading… ${Math.round(progress * 100)}%`}</T>
              </View>
            )}
            <Pressable accessibilityRole="button" onPress={post} disabled={progress !== null} style={{ minHeight: 52, borderRadius: 14, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', opacity: progress !== null ? 0.6 : 1 }}>
              <T style={{ fontFamily: fonts.extrabold, fontSize: 17, color: colors.navy }}>{progress === null ? 'Post reel' : 'Posting…'}</T>
            </Pressable>
          </View>
        )}
      </ScrollView>
      {picked && (
        <VideoEditor
          uri={picked.uri}
          maxSeconds={MAX_REEL_SECONDS}
          startTab={picked.camera ? 'filters' : 'trim'}
          onCancel={() => setPicked(null)}
          onDone={(uri, secs) => {
            setPicked(null);
            setVideo({ uri, secs });
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function Tile({ icon, title, sub, lime, onPress }: { icon: IconName; title: string; sub: string; lime?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minHeight: 150, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: lime ? colors.lime : '#FFFFFF', borderWidth: lime ? 0 : 2, borderColor: colors.navy, opacity: pressed ? 0.85 : 1 })}
    >
      <Icon name={icon} color={colors.navy} size={36} />
      <T style={{ fontFamily: fonts.extrabold, fontSize: 18, color: colors.navy }}>{title}</T>
      <T style={{ fontSize: 15, color: colors.navy }}>{sub}</T>
    </Pressable>
  );
}

/** The picked video, playing in a tall frame, with its length. */
function Preview({ uri, secs }: { uri: string; secs: number }) {
  const player = useVideoPlayer({ uri }, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <View style={{ alignSelf: 'center', width: 200, height: 356, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000000' }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />
      <View style={{ position: 'absolute', top: 8, right: 8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <T style={{ color: '#FFFFFF', fontSize: 14, fontFamily: fonts.bold }}>{`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`}</T>
      </View>
    </View>
  );
}
