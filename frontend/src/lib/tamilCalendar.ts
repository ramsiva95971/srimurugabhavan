export interface TamilDateInfo {
  monthIndex: number; // 0 = Chithirai .. 11 = Panguni
  monthName: string;
  monthTamil: string;
  shortTamil: string;
  day: number;
}

export interface VegRushDayInfo {
  iso: string;
  tamil: TamilDateInfo;
  specialTags: string[];
  isVegRush: boolean;
  isCustomMarked: boolean;
}

const TAMIL_MONTHS: Array<{ name: string; tamil: string; short: string; approxStartMonth: number; approxStartDay: number }> = [
  { name: 'Chithirai', tamil: 'சித்திரை', short: 'சித்', approxStartMonth: 4, approxStartDay: 14 },
  { name: 'Vaikasi', tamil: 'வைகாசி', short: 'வை', approxStartMonth: 5, approxStartDay: 15 },
  { name: 'Aani', tamil: 'ஆனி', short: 'ஆனி', approxStartMonth: 6, approxStartDay: 15 },
  { name: 'Aadi', tamil: 'ஆடி', short: 'ஆடி', approxStartMonth: 7, approxStartDay: 17 },
  { name: 'Aavani', tamil: 'ஆவணி', short: 'ஆவ', approxStartMonth: 8, approxStartDay: 17 },
  { name: 'Purattasi', tamil: 'புரட்டாசி', short: 'புர', approxStartMonth: 9, approxStartDay: 17 },
  { name: 'Aippasi', tamil: 'ஐப்பசி', short: 'ஐப்', approxStartMonth: 10, approxStartDay: 18 },
  { name: 'Karthigai', tamil: 'கார்த்திகை', short: 'கார்', approxStartMonth: 11, approxStartDay: 17 },
  { name: 'Margazhi', tamil: 'மார்கழி', short: 'மார்', approxStartMonth: 12, approxStartDay: 16 },
  { name: 'Thai', tamil: 'தை', short: 'தை', approxStartMonth: 1, approxStartDay: 14 },
  { name: 'Maasi', tamil: 'மாசி', short: 'மாசி', approxStartMonth: 2, approxStartDay: 13 },
  { name: 'Panguni', tamil: 'பங்குனி', short: 'பங்', approxStartMonth: 3, approxStartDay: 14 },
];

// Approximate Tamil solar month start (Sankranti) via solar longitude
function toJulianDay(year: number, month: number, day: number, hourUtc = 6): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + hourUtc / 24 + b - 1524.5;
}

function normalizeDeg(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r;
}

// Sun & Moon apparent longitudes (Jean Meeus low-precision, ~0.01 deg accuracy, ideal for Tithi & Sankranti)
function getSolarLunarLongitudes(jd: number): { sunLon: number; moonLon: number } {
  const T = (jd - 2451545.0) / 36525;
  const rad = Math.PI / 180;

  // Sun
  const L0 = normalizeDeg(280.46646 + 36000.76983 * T);
  const M = normalizeDeg(357.52911 + 35999.05029 * T) * rad;
  const C =
    (1.914602 - 0.004817 * T) * Math.sin(M) +
    0.019993 * Math.sin(2 * M) +
    0.000289 * Math.sin(3 * M);
  // Lahiri-style ayanamsa (~24.2 deg around 2026) for sidereal Nirayana longitude
  const ayanamsa = 23.85 + (jd - 2451545.0) / 365.25 * 0.01397;
  const sunLon = normalizeDeg(L0 + C - ayanamsa);

  // Moon
  const Lp = normalizeDeg(218.3164477 + 481267.88123421 * T);
  const D = normalizeDeg(297.8501921 + 445267.1114034 * T) * rad;
  const Mp = normalizeDeg(134.9633964 + 477198.8675055 * T) * rad;
  const F = normalizeDeg(93.272095 + 483202.0175233 * T) * rad;

  const moonCorr =
    6.288774 * Math.sin(Mp) +
    1.274027 * Math.sin(2 * D - Mp) +
    0.658314 * Math.sin(2 * D) +
    0.213618 * Math.sin(2 * Mp) -
    0.185116 * Math.sin(M) -
    0.114332 * Math.sin(2 * F);

  const moonLon = normalizeDeg(Lp + moonCorr - ayanamsa);
  return { sunLon, moonLon };
}

export function getTamilDate(date: Date): TamilDateInfo {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  // Check at 06:00 IST (~00:30 UTC)
  const jdToday = toJulianDay(y, m, d, 0.5);
  const { sunLon } = getSolarLunarLongitudes(jdToday);
  const monthIdx = Math.floor(sunLon / 30) % 12;

  // Walk backward to find when sunLon entered this 30-degree rasi
  let dayCount = 1;
  for (let i = 1; i <= 32; i++) {
    const prev = new Date(y, m - 1, d - i);
    const jdPrev = toJulianDay(prev.getFullYear(), prev.getMonth() + 1, prev.getDate(), 0.5);
    const prevMonthIdx = Math.floor(getSolarLunarLongitudes(jdPrev).sunLon / 30) % 12;
    if (prevMonthIdx !== monthIdx) {
      dayCount = i;
      break;
    }
  }

  const info = TAMIL_MONTHS[monthIdx];
  return {
    monthIndex: monthIdx,
    monthName: info.name,
    monthTamil: info.tamil,
    shortTamil: info.short,
    day: dayCount,
  };
}

export function getTithiNumber(date: Date): number {
  const jd = toJulianDay(date.getFullYear(), date.getMonth() + 1, date.getDate(), 0.5);
  const { sunLon, moonLon } = getSolarLunarLongitudes(jd);
  const diff = normalizeDeg(moonLon - sunLon);
  return Math.floor(diff / 12) + 1; // 1..30
}

const CUSTOM_RUSH_STORAGE_KEY = 'smb_custom_veg_rush_dates';

export function loadCustomVegRushDates(): Set<string> {
  try {
    const raw = localStorage.getItem(CUSTOM_RUSH_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function saveCustomVegRushDates(dates: Set<string>): void {
  try {
    localStorage.setItem(CUSTOM_RUSH_STORAGE_KEY, JSON.stringify(Array.from(dates)));
  } catch {
    // ignore storage errors
  }
}

export function toIsoLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getVegRushInfo(date: Date, customDates: Set<string>): VegRushDayInfo {
  const iso = toIsoLocal(date);
  const tamil = getTamilDate(date);
  const tithi = getTithiNumber(date);
  const weekday = date.getDay(); // 0=Sun .. 6=Sat

  const tags: string[] = [];

  // Lunar Tithi Veg Rush Days
  if (tithi === 30) tags.push('Amavasai (அமாவாசை)');
  else if (tithi === 15) tags.push('Pournami (பௌர்ணமி)');
  else if (tithi === 13 || tithi === 28) tags.push('Pradosham (பிரதோஷம்)');
  else if (tithi === 11 || tithi === 26) tags.push('Ekadashi (ஏகாதசி)');
  else if (tithi === 6 || tithi === 21) tags.push('Sashti (சஷ்டி)');
  else if (tithi === 19) tags.push('Sankatahara Chaturthi');

  // Tamil Month-specific Pure Veg Hotel Rush Days
  if (tamil.monthName === 'Purattasi' && weekday === 6) {
    tags.push('Purattasi Saturday (புரட்டாசி சனி)');
  }
  if (tamil.monthName === 'Karthigai' && weekday === 1) {
    tags.push('Karthigai Somavaram (கார்த்திகை திங்கள்)');
  }
  if (tamil.monthName === 'Aadi' && weekday === 5) {
    tags.push('Aadi Velli (ஆடி வெள்ளி)');
  }
  if (tamil.monthName === 'Margazhi' && weekday === 6) {
    tags.push('Margazhi Saturday');
  }

  const isCustomMarked = customDates.has(iso);
  if (isCustomMarked) {
    tags.push('Custom Veg Rush Day');
  }

  return {
    iso,
    tamil,
    specialTags: tags,
    isVegRush: tags.length > 0,
    isCustomMarked,
  };
}
