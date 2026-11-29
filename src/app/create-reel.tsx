import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dialog } from '../components/Dialog';
import { Button, Card, Header, ScaledTextInput, T } from '../components/ui';
import { createReel, MAX_REEL_SECONDS, REELS_ENABLED } from '../lib/reels';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';

/** New reel: record or pick a video (up to 60 seconds), write a caption, upload. */
export default function CreateReel() {
  const insets = useSafeAreaInsets();
  const { profile } = useSession();
  const [uri, setUri] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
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

  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], videoMaxDuration: MAX_REEL_SECONDS, quality: 0.7 };
  async function take(camera: boolean) {
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) return dialog('Camera is off', 'Allow the camera in your phone settings to record a reel.');
      }
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      const a = r.canceled ? null : r.assets[0];
      if (!a) return;
      const s = (a.duration ?? 0) / 1000;
      if (s > MAX_REEL_SECONDS + 1) return dialog('Video too long', `A reel can be up to ${MAX_REEL_SECONDS} seconds.`);
      setUri(a.uri);
      setSecs(Math.round(s));
    } catch {
      dialog('Could not open the video', 'Try again.');
    }
  }

  async function post() {
    if (!uri || !profile) return;
    setProgress(0);
    try {
      await createReel(profile, uri, caption, setProgress);
      router.back();
    } catch {
      setProgress(null);
      dialog('Reel not posted', 'Check your connection and try again.');
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.surface100 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header title="New reel" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
        {!uri ? (
          <Card style={{ gap: 12 }}>
            <Button title="Record a video" onPress={() => take(true)} />
            <Button title="Choose from gallery" variant="outline" onPress={() => take(false)} />
            <T style={{ color: colors.muted, fontSize: 15 }}>{`Up to ${MAX_REEL_SECONDS} seconds. With data saver on, videos upload in lower quality.`}</T>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 8 }}>
              <T style={{ fontSize: 17 }}>{`Video ready · ${secs} seconds`}</T>
              <Button title="Choose another" variant="outline" onPress={() => setUri(null)} disabled={progress !== null} />
            </Card>
            <ScaledTextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Write a caption… use #hashtags"
              placeholderTextColor={colors.muted}
              multiline
              maxLength={2000}
              editable={progress === null}
              style={{ minHeight: 110, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, fontSize: 17, textAlignVertical: 'top', color: colors.ink }}
            />
            <Button title={progress === null ? 'Post reel' : `Uploading… ${Math.round(progress * 100)}%`} onPress={post} loading={progress !== null} disabled={progress !== null} />
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
