import { Linking } from 'react-native';
import { dialog } from '../components/Dialog';

/** EfuLogistix passenger app (Android id). Booking inside EfuChat comes later. */
export const EFULOGISTIX_APP = 'mw.efulogistix.efulogistix_fleet';

/** Opens the EfuLogistix app if it is installed, otherwise its store page. */
export async function openEfuLogistix() {
  try {
    const IntentLauncher = await import('expo-intent-launcher');
    IntentLauncher.openApplication(EFULOGISTIX_APP);
    return;
  } catch {}
  // EfuLogistix is not in the Play Store yet, so a store link would open a "not found" page.
  dialog('EfuLogistix app needed', 'Book a matola, send a parcel or hire a car with the EfuLogistix app. It is not in the Play Store yet: ask us on WhatsApp and we will send it.', [
    { text: 'Ask on WhatsApp', onPress: () => Linking.openURL('https://wa.me/265990011220?text=' + encodeURIComponent('Hello, I would like the EfuLogistix app.')).catch(() => {}) },
    { text: 'Not now', style: 'cancel' },
  ]);
}
