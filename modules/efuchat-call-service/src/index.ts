import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Native = { start(title: string, text: string, video: boolean): boolean; stop(): boolean };
const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('EfuchatCallService') : null;

/** Shows the ongoing-call notification so the call keeps its microphone when the app is in the background. */
export function startCallService(title: string, text: string, video: boolean) {
  try {
    return native?.start(title, text, video) ?? false;
  } catch {
    return false;
  }
}

export function stopCallService() {
  try {
    native?.stop();
  } catch {}
}
