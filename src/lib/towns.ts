/** Malawi towns and trading centres for the Market, by region, with rough map positions (for "Use my location"). */
export type Region = 'Southern' | 'Central' | 'Northern';
export type Town = { name: string; region: Region; lat: number; lng: number };

export const TOWNS: Town[] = [
  // Southern
  { name: 'Blantyre', region: 'Southern', lat: -15.786, lng: 35.006 },
  { name: 'Limbe', region: 'Southern', lat: -15.815, lng: 35.05 },
  { name: 'Zomba', region: 'Southern', lat: -15.386, lng: 35.318 },
  { name: 'Mangochi', region: 'Southern', lat: -14.478, lng: 35.264 },
  { name: 'Monkey Bay', region: 'Southern', lat: -14.083, lng: 34.917 },
  { name: 'Namwera', region: 'Southern', lat: -14.37, lng: 35.48 },
  { name: 'Liwonde', region: 'Southern', lat: -15.067, lng: 35.233 },
  { name: 'Balaka', region: 'Southern', lat: -14.979, lng: 34.956 },
  { name: 'Machinga', region: 'Southern', lat: -15.17, lng: 35.3 },
  { name: 'Ntcheu', region: 'Southern', lat: -14.817, lng: 34.633 },
  { name: 'Mulanje', region: 'Southern', lat: -16.031, lng: 35.5 },
  { name: 'Thyolo', region: 'Southern', lat: -16.067, lng: 35.133 },
  { name: 'Luchenza', region: 'Southern', lat: -16.0, lng: 35.31 },
  { name: 'Chiradzulu', region: 'Southern', lat: -15.7, lng: 35.183 },
  { name: 'Phalombe', region: 'Southern', lat: -15.8, lng: 35.65 },
  { name: 'Lunzu', region: 'Southern', lat: -15.65, lng: 35.0 },
  { name: 'Chikwawa', region: 'Southern', lat: -16.033, lng: 34.8 },
  { name: 'Nsanje', region: 'Southern', lat: -16.917, lng: 35.267 },
  { name: 'Mwanza', region: 'Southern', lat: -15.6, lng: 34.517 },
  { name: 'Neno', region: 'Southern', lat: -15.4, lng: 34.65 },
  // Central
  { name: 'Lilongwe', region: 'Central', lat: -13.963, lng: 33.787 },
  { name: 'Kasungu', region: 'Central', lat: -13.033, lng: 33.483 },
  { name: 'Salima', region: 'Central', lat: -13.783, lng: 34.433 },
  { name: 'Senga Bay', region: 'Central', lat: -13.717, lng: 34.617 },
  { name: 'Dedza', region: 'Central', lat: -14.378, lng: 34.333 },
  { name: 'Nkhotakota', region: 'Central', lat: -12.927, lng: 34.296 },
  { name: 'Mchinji', region: 'Central', lat: -13.8, lng: 32.88 },
  { name: 'Dowa', region: 'Central', lat: -13.65, lng: 33.933 },
  { name: 'Mponela', region: 'Central', lat: -13.533, lng: 33.733 },
  { name: 'Ntchisi', region: 'Central', lat: -13.375, lng: 33.917 },
  { name: 'Madisi', region: 'Central', lat: -13.35, lng: 33.95 },
  { name: 'Chipoka', region: 'Central', lat: -13.99, lng: 34.5 },
  // Northern
  { name: 'Mzuzu', region: 'Northern', lat: -11.465, lng: 34.02 },
  { name: 'Karonga', region: 'Northern', lat: -9.933, lng: 33.933 },
  { name: 'Rumphi', region: 'Northern', lat: -11.017, lng: 33.867 },
  { name: 'Nkhata Bay', region: 'Northern', lat: -11.607, lng: 34.296 },
  { name: 'Chintheche', region: 'Northern', lat: -11.85, lng: 34.17 },
  { name: 'Mzimba', region: 'Northern', lat: -11.9, lng: 33.6 },
  { name: 'Ekwendeni', region: 'Northern', lat: -11.36, lng: 33.88 },
  { name: 'Chitipa', region: 'Northern', lat: -9.7, lng: 33.267 },
  { name: 'Likoma', region: 'Northern', lat: -12.06, lng: 34.73 },
];

export const REGIONS: Region[] = ['Southern', 'Central', 'Northern'];

/** The closest town to a point (straight-line distance, km). */
export function nearestTown(lat: number, lng: number): { town: Town; km: number } {
  const rad = (d: number) => (d * Math.PI) / 180;
  let best = TOWNS[0];
  let bestKm = Infinity;
  for (const t of TOWNS) {
    const dLat = rad(t.lat - lat);
    const dLng = rad(t.lng - lng);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(t.lat)) * Math.sin(dLng / 2) ** 2;
    const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (km < bestKm) {
      best = t;
      bestKm = km;
    }
  }
  return { town: best, km: bestKm };
}
