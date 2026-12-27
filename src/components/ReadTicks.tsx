import { View } from 'react-native';
import { Icon } from './ui';
import { colors } from '../lib/theme';

/** Read ticks drawn as icons: one check when sent, two overlapping checks when read (green unless a colour is given). */
export function ReadTicks({ read, color }: { read: boolean; color?: string }) {
  const c = color ?? (read ? '#22C55E' : colors.muted);
  return (
    <View accessibilityLabel={read ? 'Read' : 'Sent'} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name="check" color={c} size={16} />
      {read && (
        <View style={{ marginLeft: -9 }}>
          <Icon name="check" color={c} size={16} />
        </View>
      )}
    </View>
  );
}
