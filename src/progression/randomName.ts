const PREFIXES = [
  'Demir',
  'Karan',
  'Gölge',
  'Alev',
  'Bozkurt',
  'Kızıl',
  'Ayaz',
  'Şahin',
  'Yıldız',
  'Kaya',
  'Fırtına',
  'Altın',
  'Zümrüt',
  'Kuzey',
  'Bora',
  'Kalkan',
  'Kartal',
  'Ejder',
  'Rüzgar',
  'Tunç',
];

const SUFFIXES = [
  'Yürek',
  'Kılıç',
  'Avcı',
  'Muhafız',
  'Savaşçı',
  'Büyücü',
  'Gözcü',
  'Han',
  'Bey',
  'Usta',
  'Kıvılcım',
  'Pençe',
  'Aydın',
  'Sancak',
  'Demirci',
  'Gezgin',
  'Körfez',
  'Doruk',
];

export const USERNAME_MIN_LENGTH = 2;
export const USERNAME_MAX_LENGTH = 24;

export function sanitizeUsernameInput(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, USERNAME_MAX_LENGTH);
}

export function isValidUsername(raw: string): boolean {
  const cleaned = sanitizeUsernameInput(raw);
  return cleaned.length >= USERNAME_MIN_LENGTH && cleaned.length <= USERNAME_MAX_LENGTH;
}

export function generateRandomPlayerName(seed = Math.random()): string {
  const s1 = Math.abs(Math.floor(seed * 9973)) || Math.floor(Math.random() * 9973);
  const s2 = Math.abs(Math.floor((seed * 7919 + 37) % 10000)) || Math.floor(Math.random() * 9973);
  const s3 = Math.abs(Math.floor((seed * 3571 + 11) % 90)) + 10;
  const prefix = PREFIXES[s1 % PREFIXES.length];
  const suffix = SUFFIXES[s2 % SUFFIXES.length];
  const combined = `${prefix}${suffix}${s3}`;
  return combined.slice(0, USERNAME_MAX_LENGTH);
}
