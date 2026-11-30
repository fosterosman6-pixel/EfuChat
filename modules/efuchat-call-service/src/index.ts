import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type Native = {
  start(title: string, text: string, video: boolean): boolean;
  stop(): boolean;
  overLockScreen(on: boolean): boolean;
  cancelIncoming(callId: string): boolean;
  ringStatus(): { fullScreen: boolean; battery: boolean };
  openFullScreenSettings(): boolean;
  openBatterySettings(): boolean;
};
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

/** Lets the call screen show over the lock screen (on) while a call opened from the ringing notification runs. */
export function callOverLockScreen(on: boolean) {
  try {
    native?.overLockScreen?.(on);
  } catch {}
}

/** Stops the ringing notification for this call. */
export function cancelIncomingRing(callId: string) {
  try {
    native?.cancelIncoming?.(callId);
  } catch {}
}

/** What could stop calls ringing: the full-screen call permission (Android 14+) and battery limits. */
export function ringStatus(): { fullScreen: boolean; battery: boolean } {
  try {
    return native?.ringStatus?.() ?? { fullScreen: true, battery: true };
  } catch {
    return { fullScreen: true, battery: true };
  }
}

export function openFullScreenSettings() {
  try {
    native?.openFullScreenSettings?.();
  } catch {}
}

export function openBatterySettings() {
  try {
    native?.openBatterySettings?.();
  } catch {}
}
