// The countries a reader can pick in Account & Settings, and each one's time
// zones. Zones are saved as IANA names, so daylight saving is automatic.

export type Country = 'US' | 'CA' | 'GB' | 'IE' | 'AU' | 'NZ' | 'PH' | 'SG' | 'ZA' | 'NG';

export const COUNTRIES: readonly { value: Country; label: string }[] = [
  { value: 'US', label: '🇺🇸 United States' },
  { value: 'CA', label: '🇨🇦 Canada' },
  { value: 'GB', label: '🇬🇧 United Kingdom' },
  { value: 'IE', label: '🇮🇪 Ireland' },
  { value: 'AU', label: '🇦🇺 Australia' },
  { value: 'NZ', label: '🇳🇿 New Zealand' },
  { value: 'PH', label: '🇵🇭 Philippines' },
  { value: 'SG', label: '🇸🇬 Singapore' },
  { value: 'ZA', label: '🇿🇦 South Africa' },
  { value: 'NG', label: '🇳🇬 Nigeria' },
];

export type ZoneOption = { value: string; label: string };

const ZONES: Record<Country, readonly ZoneOption[]> = {
  US: [
    { value: 'America/New_York', label: 'Eastern (US)' },
    { value: 'America/Chicago', label: 'Central (US)' },
    { value: 'America/Denver', label: 'Mountain (US)' },
    { value: 'America/Los_Angeles', label: 'Pacific (US)' },
  ],
  CA: [
    { value: 'America/St_Johns', label: "Canada (St. John's)" },
    { value: 'America/Halifax', label: 'Canada (Halifax)' },
    { value: 'America/Toronto', label: 'Canada (Toronto)' },
    { value: 'America/Winnipeg', label: 'Canada (Winnipeg)' },
    { value: 'America/Regina', label: 'Canada (Regina)' },
    { value: 'America/Edmonton', label: 'Canada (Edmonton)' },
    { value: 'America/Vancouver', label: 'Canada (Vancouver)' },
  ],
  GB: [{ value: 'Europe/London', label: 'United Kingdom (London)' }],
  IE: [{ value: 'Europe/Dublin', label: 'Ireland (Dublin)' }],
  AU: [
    { value: 'Australia/Sydney', label: 'Australia (Sydney)' },
    { value: 'Australia/Melbourne', label: 'Australia (Melbourne)' },
    { value: 'Australia/Brisbane', label: 'Australia (Brisbane)' },
    { value: 'Australia/Adelaide', label: 'Australia (Adelaide)' },
    { value: 'Australia/Darwin', label: 'Australia (Darwin)' },
    { value: 'Australia/Perth', label: 'Australia (Perth)' },
    { value: 'Australia/Hobart', label: 'Australia (Hobart)' },
  ],
  NZ: [
    { value: 'Pacific/Auckland', label: 'New Zealand (Auckland)' },
    { value: 'Pacific/Chatham', label: 'New Zealand (Chatham Islands)' },
  ],
  PH: [{ value: 'Asia/Manila', label: 'Philippines (Manila)' }],
  SG: [{ value: 'Asia/Singapore', label: 'Singapore' }],
  ZA: [{ value: 'Africa/Johannesburg', label: 'South Africa (Johannesburg)' }],
  NG: [{ value: 'Africa/Lagos', label: 'Nigeria (Lagos)' }],
};

// A saved country the app doesn't list has no zones of its own.
export function zonesFor(country: string): readonly ZoneOption[] {
  return ZONES[country as Country] ?? [];
}

// The friendly name, or for a zone not on any list (a phone in Arizona, say)
// its city: "America/Phoenix" -> "Phoenix".
export function zoneLabel(zone: string): string {
  for (const zones of Object.values(ZONES)) {
    const match = zones.find((z) => z.value === zone);
    if (match) return match.label;
  }
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
}

// The phone's own zone (IANA name), or null if it can't be read.
export function phoneTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

// The zone to select for a country: the current one if it's on the country's
// list, else its only zone, else the phone's if that's on the list. Otherwise
// the current one stays until the reader picks.
export function zoneForCountry(country: string, current: string): string {
  const zones = zonesFor(country);
  const listed = (zone: string | null) => zones.some((z) => z.value === zone);
  if (listed(current)) return current;
  if (zones.length === 1) return zones[0].value;
  const phone = phoneTimeZone();
  return phone && listed(phone) ? phone : current;
}
