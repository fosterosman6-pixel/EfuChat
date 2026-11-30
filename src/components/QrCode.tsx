import QRCode from 'qrcode';
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Draws a QR code for a text, black on white with a quiet border. */
export function QrCode({ value, size = 240 }: { value: string; size?: number }) {
  const { d, n } = useMemo(() => {
    const q = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const n = q.modules.size;
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.modules.get(x, y)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { d, n };
  }, [value]);
  const box = n + 8;
  return (
    <View accessible accessibilityLabel="QR code" style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 8 }}>
      <Svg width={size} height={size} viewBox={`0 0 ${box} ${box}`}>
        <Path d={d} fill="#000000" />
      </Svg>
    </View>
  );
}
