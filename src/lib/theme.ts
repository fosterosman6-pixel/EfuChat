// EfuLogistix brand tokens, used across EfuChat.
// EfuChat theme: Lato, with the palette and text tokens agreed on 28 Dec 2026.
// Existing key names are kept so every screen picks up the change.
export const colors = {
  navy: '#11221B', // was navy blue; now the dark tone
  navy700: '#26332E',
  lime: '#9AE600',
  lime600: '#6CA616',
  lime100: '#EEF8D2',
  surface: '#FFFFFF',
  surface100: '#F4F6F9',
  ink: '#11221B',
  body: '#3B4742',
  muted: '#5E6B65',
  placeholder: '#5A6B5C',
  link: '#4A5550',
  line: '#DCE1EA',
  soft: '#C9D3E8',
  white: '#FFFFFF',
  green: '#6CA616',
  warning: '#9A5B00',
  danger: '#B42318',
  dangerTint: '#FDECEA',
  greyTint: '#E3E8F2',
  verified: '#2563EB', // verified badge blue (approved 30 Dec 2026)
} as const;

// Lato, loaded as font files. Lato-Medium and Lato-SemiBold are not in the Lato package,
// so medium uses Regular and semibold uses Bold (agreed 28 Dec 2026).
export const fonts = {
  regular: 'Lato_400Regular',
  medium: 'Lato_400Regular',
  semibold: 'Lato_700Bold',
  bold: 'Lato_700Bold',
  black: 'Lato_900Black',
  extrabold: 'Lato_900Black',
  displaySemi: 'Lato_700Bold',
  display: 'Lato_900Black',
  displayXb: 'Lato_900Black',
} as const;

export const radius = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24 } as const;

/** Avatar colour pairs, picked by a hash of the name so each person keeps one. */
const avatarPairs = [
  { bg: colors.navy, fg: '#FFFFFF' },
  { bg: colors.lime100, fg: colors.lime600 },
  { bg: colors.greyTint, fg: colors.navy },
  { bg: colors.lime, fg: colors.navy },
];

export function avatarColors(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return avatarPairs[h % avatarPairs.length];
}

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}
