export const MAPS_URL = 'https://maps.app.goo.gl/ZKQUT8uKguSc12VR9';
export const ECHO_URL = 'https://echosoft.online';
export const BUSINESS_TZ = 'Africa/Algiers';
export const CLOSING_MINUTES = 23 * 60;
export const BOOKING_LEAD_TIME_MINUTES = 10;

export const ECHO_PALETTE = [
  '#D81B82', '#1D7AE2', '#795548', '#E63946',
  '#264653', '#F4A261', '#7CB342', '#00E676', '#8B5CF6'
];

export const cleanText = (val, maxLen = 120) =>
  typeof val === 'string'
    ? val.replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen)
    : '';

export const normalizePhone = (raw) => {
  const d = String(raw || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00213')) return `+213${d.slice(5)}`;
  if (d.startsWith('213')) return `+213${d.slice(3)}`;
  if (d.startsWith('0') && d.length === 10) return `+213${d.slice(1)}`;
  if (/^0[2-4]\d{7}$/.test(d)) return `+213${d.slice(1)}`;
  if (d.length === 9 && /^[567]/.test(d)) return `+213${d}`;
  if (/^[2-4]\d{7}$/.test(d)) return `+213${d}`;
  return `+${d}`;
};

export const isValidPhone = (raw) => {
  const n = normalizePhone(raw);
  if (!n || /^\+(\d)\1+$/.test(n)) return false;
  if (n.startsWith('+213')) return /^\+213(?:[567]\d{8}|[2-4]\d{7})$/.test(n);
  return /^\+[1-9]\d{7,14}$/.test(n);
};

export const formatLocalPhoneDisplay = (raw) => {
  const n = normalizePhone(raw);
  if (/^\+213[2-4]\d{7}$/.test(n)) {
    const rest = n.slice(4);
    return `0${rest.slice(0, 2)} ${rest.slice(2, 4)} ${rest.slice(4, 6)} ${rest.slice(6, 8)}`;
  }
  if (/^\+213[567]\d{8}$/.test(n)) {
    const rest = n.slice(4);
    return `0${rest.slice(0, 3)} ${rest.slice(3, 5)} ${rest.slice(5, 7)} ${rest.slice(7, 9)}`;
  }
  return n || cleanText(raw, 30);
};

export const USERNAME_REGEX = /^[a-z0-9._-]{3,32}$/;

export const normalizeUsername = (raw) =>
  String(raw || '')
    .trim()
    .replace(/^@/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 32);

export const isValidUsername = (raw) => USERNAME_REGEX.test(normalizeUsername(raw));

export const buildStaffAuthEmail = (username, tenantId = 'hbarber') => {
  const u = normalizeUsername(username);
  const t = String(tenantId || 'hbarber').trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'hbarber';
  return `${u}.${t}@staff.hbarber.local`;
};

export const validatePasswordChange = ({ currentPassword = '', newPassword = '', confirmPassword = '' } = {}) => {
  if (!String(currentPassword || '')) return { ok: false, error: 'Mot de passe actuel requis.' };
  if (String(newPassword || '').length < 10) return { ok: false, error: 'Nouveau mot de passe trop court (10+ caractères).' };
  if (String(newPassword) !== String(confirmPassword)) return { ok: false, error: 'Les nouveaux mots de passe ne correspondent pas.' };
  return { ok: true, error: null };
};

export const TICKET_CODE_REGEX = /^HB-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;

export const normalizeTicketCode = (raw, { allowShort = false } = {}) => {
  const compact = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^HB[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(compact)) {
    return `HB-${compact.slice(2)}`;
  }
  if (allowShort && /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(compact)) {
    return `HB-${compact}`;
  }
  return cleanText(String(raw || '').toUpperCase(), 24);
};

export const isValidTicketCode = (raw, opts = {}) =>
  TICKET_CODE_REGEX.test(normalizeTicketCode(raw, opts));

export const resolveLookupQuery = ({ ticketCode = '', phone = '' } = {}) => {
  const rawCode = cleanText(ticketCode, 24);
  const rawPhone = cleanText(phone, 32);
  if (!rawCode && !rawPhone) return { ticketCode: '', phone: '', error: 'EMPTY_LOOKUP' };

  if (rawCode && !rawPhone) {
    if (isValidTicketCode(rawCode, { allowShort: true })) {
      return { ticketCode: normalizeTicketCode(rawCode, { allowShort: true }), phone: '', error: null };
    }
    if (isValidPhone(rawCode)) {
      return { ticketCode: '', phone: normalizePhone(rawCode), error: null };
    }
    return { ticketCode: '', phone: '', error: 'INVALID_LOOKUP' };
  }

  if (rawPhone && !rawCode) {
    if (isValidTicketCode(rawPhone)) {
      return { ticketCode: normalizeTicketCode(rawPhone), phone: '', error: null };
    }
    if (isValidPhone(rawPhone)) {
      return { ticketCode: '', phone: normalizePhone(rawPhone), error: null };
    }
    return { ticketCode: '', phone: '', error: 'INVALID_LOOKUP' };
  }

  const normalizedCode = normalizeTicketCode(rawCode, { allowShort: true });
  const normalizedPhone = normalizePhone(rawPhone);
  if (!TICKET_CODE_REGEX.test(normalizedCode) || !isValidPhone(normalizedPhone)) {
    return { ticketCode: '', phone: '', error: 'INVALID_LOOKUP' };
  }
  return { ticketCode: normalizedCode, phone: normalizedPhone, error: null };
};

export const generateUniqueTicketId = () => {
  const alpha = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let out = '';
  const bytes = new Uint8Array(6);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < 6; i++) out += alpha[bytes[i] % alpha.length];
  return `HB-${out}`;
};

export const formatPrice = (amount, locale = 'fr-FR') =>
  Number(amount || 0).toLocaleString(locale);

export const getAlgiersParts = (date = new Date()) => {
  const parts = {};
  new Intl.DateTimeFormat('en-GB', {
    timeZone: BUSINESS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false
  })
    .formatToParts(date)
    .forEach((p) => {
      parts[p.type] = p.value;
    });
  const wMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    dayOfWeek: wMap[parts.weekday] ?? 0,
    dateId: `${parts.year}-${parts.month}-${parts.day}`,
    minutesSinceMidnight: hour * 60 + minute
  };
};

export const timeToMinutes = (t) => {
  if (typeof t !== 'string' || !/^\d{2}:\d{2}$/.test(t)) return -1;
  const [h, m] = t.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59 ? h * 60 + m : -1;
};

export const getOpeningMinutesForDay = (dow) =>
  dow === 0 ? null : dow === 5 ? 15 * 60 : 10 * 60 + 30;

export const isWithinBusinessHours = (dow, start, dur) => {
  const open = getOpeningMinutesForDay(dow);
  const s = timeToMinutes(start);
  return open !== null && s >= open && s + Math.max(15, Number(dur) || 30) <= CLOSING_MINUTES;
};

export const intervalsOverlap = (sA, dA, sB, dB) => {
  const a0 = timeToMinutes(sA);
  const b0 = timeToMinutes(sB);
  return (
    a0 >= 0 &&
    b0 >= 0 &&
    a0 < b0 + Math.max(15, dB || 30) &&
    b0 < a0 + Math.max(15, dA || 30)
  );
};

export const isPastTimeSlot = (dateId, timeStr, nowDate = new Date()) => {
  const now = getAlgiersParts(nowDate);
  if (!dateId || dateId < now.dateId) return true;
  if (dateId > now.dateId) return false;
  return timeToMinutes(timeStr) <= now.minutesSinceMidnight + BOOKING_LEAD_TIME_MINUTES;
};

export const getTimeBuckets = (start, dur) => {
  const s = timeToMinutes(start);
  if (s < 0) return [];
  const arr = [];
  for (let b = Math.floor(s / 15); b < Math.ceil((s + Math.max(15, dur || 30)) / 15); b++) {
    arr.push(b);
  }
  return arr;
};

export const buildNext14Days = (locale = 'fr-FR', nowDate = new Date()) => {
  const now = getAlgiersParts(nowDate);
  const base = Date.UTC(now.year, now.month - 1, now.day, 12, 0, 0);
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(base + i * 86400000);
    const dz = getAlgiersParts(d);
    return {
      id: dz.dateId,
      dayOfWeek: dz.dayOfWeek,
      isClosed: dz.dayOfWeek === 0,
      dayNum: dz.day,
      weekdayShort: d.toLocaleDateString(locale, { weekday: 'short', timeZone: BUSINESS_TZ }),
      weekdayLong: d.toLocaleDateString(locale, { weekday: 'long', timeZone: BUSINESS_TZ }),
      monthShort: d.toLocaleDateString(locale, { month: 'short', timeZone: BUSINESS_TZ })
    };
  });
};

export const getSlotsForDay = (dow) => {
  if (dow === 0) return [];
  const slots = [];
  let h = dow === 5 ? 15 : 10;
  let m = dow === 5 ? 0 : 30;
  while (h < 23) {
    slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    m += 30;
    if (m >= 60) {
      m = 0;
      h += 1;
    }
  }
  return slots;
};

export const parseSafeCommissionRate = (val, fallback = 50) => {
  if (val === '' || val === null || val === undefined || typeof val === 'boolean') return fallback;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : fallback;
};

export const calculateBookingTotals = ({ serviceObjs = [], productObjs = [], appliedBanner = null }) => {
  const rawS = serviceObjs.reduce((s, x) => s + Math.max(0, Number(x.price || 0)), 0);
  let finS = rawS;
  if (appliedBanner && Array.isArray(appliedBanner.serviceIds) && appliedBanner.serviceIds.length > 0) {
    const sIds = new Set(serviceObjs.map((s) => s.id));
    const matchesBanner = appliedBanner.serviceIds.every((id) => sIds.has(id));
    if (matchesBanner) {
      const extraPrice = serviceObjs
        .filter((s) => !appliedBanner.serviceIds.includes(s.id))
        .reduce((sum, s) => sum + Math.max(0, Number(s.price || 0)), 0);
      finS = Math.max(0, Number(appliedBanner.price ?? rawS)) + extraPrice;
    }
  }
  const prodP = productObjs.reduce((s, x) => s + Math.max(0, Number(x.price || 0)) * Math.max(1, Number(x.qty || 1)), 0);
  const dur = serviceObjs.length
    ? Math.max(15, serviceObjs.reduce((s, x) => s + Math.max(15, Number(x.duration || 30)), 0))
    : 30;
  const ratio = rawS > 0 ? finS / rawS : 1;
  const bShare = serviceObjs.reduce(
    (s, x) => s + Math.round((Math.max(0, Number(x.price || 0)) * ratio * parseSafeCommissionRate(x.commRate, 50)) / 100),
    0
  );
  return {
    rawS,
    finS,
    prodP,
    total: finS + prodP,
    dur,
    bShare,
    sShare: Math.max(0, finS - bShare)
  };
};

export const validateAndCompressImage = (file, maxWidth = 480, quality = 0.78, maxDataUrlLen = 340000) =>
  new Promise((resolve, reject) => {
    if (!file || file.size > 4 * 1024 * 1024) return reject(new Error('INVALID_FILE'));
    const hdr = new FileReader();
    hdr.onerror = () => reject(new Error('READ_ERROR'));
    hdr.onload = () => {
      const hex = Array.from(new Uint8Array(hdr.result).subarray(0, 12))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const ok =
        hex.startsWith('ffd8ff') ||
        hex.startsWith('89504e47') ||
        (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250');
      if (!ok) return reject(new Error('BAD_FORMAT'));
      const r = new FileReader();
      r.onload = () => {
        const img = new Image();
        img.onload = () => {
          const s = img.width > maxWidth ? maxWidth / img.width : 1;
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * s));
          c.height = Math.max(1, Math.round(img.height * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const dataUrl = c.toDataURL('image/jpeg', quality);
          if (dataUrl.length > maxDataUrlLen) return reject(new Error('IMAGE_TOO_LARGE'));
          resolve(dataUrl);
        };
        img.onerror = () => reject(new Error('DECODE'));
        img.src = String(r.result || '');
      };
      r.readAsDataURL(file);
    };
    hdr.readAsArrayBuffer(file.slice(0, 12));
  });

export const INITIAL_SERVICES = [
  { id: 'srv-40', name: 'Coupe Complète', nameAr: 'حلاقة كاملة', nameEn: 'Full Haircut', category: 'Coupes', duration: 30, price: 1200, commRate: 50, active: true },
  { id: 'srv-41', name: 'Coupe RDV', nameAr: 'حلاقة بموعد', nameEn: 'Appointment Haircut', category: 'Coupes', duration: 30, price: 1700, commRate: 50, active: true },
  { id: 'srv-50', name: 'Coupe Enfant', nameAr: 'حلاقة أطفال', nameEn: 'Kids Haircut', category: 'Coupes', duration: 30, price: 800, commRate: 50, active: true },
  { id: 'srv-47', name: 'Coupe & Masque', nameAr: 'حلاقة مع ماسك', nameEn: 'Haircut & Mask', category: 'Coupes', duration: 30, price: 3000, commRate: 33.3, active: true },
  { id: 'srv-43', name: 'Lissage', nameAr: 'تمليس الشعر', nameEn: 'Hair Straightening', category: 'Coupes', duration: 60, price: 4000, commRate: 37.5, active: true },
  { id: 'srv-51', name: 'Barbe', nameAr: 'تحديد اللحية', nameEn: 'Beard Trim', category: 'Barbe', duration: 30, price: 500, commRate: 50, active: true },
  { id: 'srv-52', name: 'Brushing', nameAr: 'بروشينغ', nameEn: 'Blow-Dry Styling', category: 'Lissage', duration: 30, price: 500, commRate: 50, active: true },
  { id: 'srv-44', name: 'Protéine 6000', nameAr: 'بروتين 6000', nameEn: 'Protein 6000', category: 'Lissage', duration: 60, price: 6000, commRate: 41.7, active: true },
  { id: 'srv-45', name: 'Protéine 7000', nameAr: 'بروتين 7000', nameEn: 'Protein 7000', category: 'Lissage', duration: 60, price: 7000, commRate: 35.7, active: true },
  { id: 'srv-46', name: 'Protéine 8000', nameAr: 'بروتين 8000', nameEn: 'Protein 8000', category: 'Lissage', duration: 90, price: 8000, commRate: 37.5, active: true },
  { id: 'srv-48', name: 'Soin de Visage', nameAr: 'عناية بالبشرة', nameEn: 'Facial Care', category: 'Soin du Visage', duration: 30, price: 1500, commRate: 33.3, active: true },
  { id: 'srv-49', name: 'Nettoyage de Peau', nameAr: 'تنظيف عميق للبشرة', nameEn: 'Deep Skin Cleansing', category: 'Soin du Visage', duration: 30, price: 4000, commRate: 37.5, active: true },
  { id: 'srv-54', name: 'Coloration Tiramisu', nameAr: 'صبغة تيراميسو', nameEn: 'Tiramisu Color', category: 'Colorations', duration: 30, price: 500, commRate: 50, active: true },
  { id: 'srv-55', name: 'Mèche Caramel', nameAr: 'ميش كراميل', nameEn: 'Caramel Highlights', category: 'Colorations', duration: 30, price: 3000, commRate: 40, active: true },
  { id: 'srv-53', name: 'Coloration Complète', nameAr: 'صبغة كاملة', nameEn: 'Full Coloration', category: 'Colorations', duration: 30, price: 6000, commRate: 33.3, active: true }
];

export const INITIAL_STAFF = [
  { id: 'barber-6', name: 'Hicham', color: '#D81B82', active: true, photo: '' },
  { id: 'barber-7', name: 'Djaafar', color: '#1D7AE2', active: true, photo: '' },
  { id: 'barber-8', name: 'Moh', color: '#795548', active: true, photo: '' },
  { id: 'barber-9', name: 'Amine', color: '#E63946', active: true, photo: '' },
  { id: 'barber-10', name: 'Anis', color: '#264653', active: true, photo: '' },
  { id: 'barber-11', name: 'Mahdi', color: '#F4A261', active: true, photo: '' },
  { id: 'barber-12', name: 'Younes', color: '#7CB342', active: true, photo: '' }
];

export const INITIAL_PRODUCTS = [
  { id: 'prod-48', name: 'CIRE BENDIDO', category: 'Soins', price: 700, stock: 5 },
  { id: 'prod-49', name: 'Crème BENDIDO', category: 'Soins', price: 900, stock: 3 },
  { id: 'prod-47', name: 'Crème REDONE', category: 'Soins', price: 1200, stock: 0 },
  { id: 'prod-46', name: 'Shampoing Flux Care', category: 'Soins', price: 1000, stock: 5 },
  { id: 'prod-45', name: 'Shampoing Kératine', category: 'Soins', price: 1500, stock: 3 },
  { id: 'prod-44', name: 'Gel Crème', category: 'Soins', price: 1000, stock: 5 },
  { id: 'prod-50', name: 'Eau Minérale', category: 'Boissons', price: 50, stock: 12 },
  { id: 'prod-51', name: 'IZEM', category: 'Boissons', price: 150, stock: 8 },
  { id: 'prod-52', name: 'IFRUIT', category: 'Boissons', price: 100, stock: 10 },
  { id: 'prod-53', name: 'ICE TEA', category: 'Boissons', price: 100, stock: 8 },
  { id: 'prod-55', name: 'WHEY BAR', category: 'Boissons', price: 250, stock: 4 },
  { id: 'prod-56', name: 'Crêpe', category: 'Boissons', price: 250, stock: 0 },
  { id: 'prod-54', name: 'Red Bull', category: 'Boissons', price: 700, stock: 6 }
];

export const INITIAL_BANNERS = [
  {
    id: 'ad-1',
    badge: 'OFFRE EXECUTIVE',
    badgeAr: 'عرض خاص',
    badgeEn: 'EXECUTIVE PACK',
    title: 'Pack Royal Hydra',
    titleAr: 'باقة حيدرة الملكية',
    titleEn: 'Hydra Royal Pack',
    subtitle: 'Coupe RDV + Barbe + Soin de Visage',
    subtitleAr: 'حلاقة بموعد + لحية + عناية بالبشرة',
    subtitleEn: 'Appointment Cut + Beard + Facial Care',
    price: 3200,
    originalPrice: 3700,
    serviceIds: ['srv-41', 'srv-51', 'srv-48'],
    image: '',
    active: true
  },
  {
    id: 'ad-2',
    badge: 'LISSAGE PREMIUM',
    badgeAr: 'تمليس فاخر',
    badgeEn: 'PREMIUM SMOOTH',
    title: 'Pack Protéine + Coupe',
    titleAr: 'باقة بروتين + حلاقة',
    titleEn: 'Protein + Haircut Pack',
    subtitle: 'Protéine 6000 + Coupe Complète',
    subtitleAr: 'بروتين 6000 + حلاقة كاملة',
    subtitleEn: 'Protein 6000 + Full Haircut',
    price: 6800,
    originalPrice: 7200,
    serviceIds: ['srv-44', 'srv-40'],
    image: '',
    active: true
  }
];

export const DEFAULT_PUBLIC_SETTINGS = {
  salonName: 'H BARBER',
  location: 'Hydra, Alger • 4.7 ★',
  whatsapp: '+21320068346'
};
