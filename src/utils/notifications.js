import { formatLocalPhoneDisplay, formatPrice } from './salon.js';

export const VAPID_PUBLIC_KEY = (import.meta.env?.VITE_VAPID_PUBLIC_KEY || '').trim();

export function urlBase64ToUint8Array(base64String) {
  const clean = String(base64String || '').trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = typeof atob === 'function'
    ? atob(base64)
    : Buffer.from(base64, 'base64').toString('binary');
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function arrayBufferToBase64Url(buffer) {
  if (!buffer) return '';
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = typeof btoa === 'function'
    ? btoa(binary)
    : Buffer.from(binary, 'binary').toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function formatBookingAlertSummary(res, locale = 'fr-FR') {
  if (!res) {
    return { title: 'Nouveau RDV — H BARBER', body: '', tag: 'hb-booking' };
  }
  const phoneDisplay = formatLocalPhoneDisplay(res.clientPhone || '');
  const servicesText = Array.isArray(res.serviceNames) ? res.serviceNames.join(', ') : '';
  const priceText = `${formatPrice(res.totalPrice || 0, locale)} DZD`;
  const parts = [
    res.dateId && res.time ? `${res.dateId} à ${res.time}` : res.time || res.dateId || '',
    res.barberName || '',
    servicesText,
    priceText,
    phoneDisplay ? `Tél: ${phoneDisplay}` : ''
  ].filter(Boolean);

  return {
    title: `Nouveau RDV — ${res.clientName || 'Client'}`,
    body: parts.join(' • '),
    tag: `hb-booking-${res.id || res.ticketCode || Date.now()}`,
    phoneDisplay,
    priceText,
    servicesText
  };
}

export function detectDeviceLabel(userAgent = '', isStandalone = false) {
  const ua = String(userAgent || '');
  const suffix = isStandalone ? ' (App)' : '';
  if (/iPhone/i.test(ua)) return `iPhone${suffix}`;
  if (/iPad/i.test(ua)) return `iPad${suffix}`;
  if (/Android/i.test(ua)) return `Android${suffix}`;
  if (/Macintosh|Mac OS/i.test(ua)) return `Mac${suffix}`;
  if (/Windows/i.test(ua)) return `Windows${suffix}`;
  return `Navigateur${suffix}`;
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

export function playBookingAlertChime() {
  if (typeof window === 'undefined') return false;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return false;
  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const tones = [
      { freq: 880, start: 0, dur: 0.14 },
      { freq: 1174.66, start: 0.14, dur: 0.22 }
    ];
    tones.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.22, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });
    setTimeout(() => {
      ctx.close?.().catch?.(() => {});
    }, 800);
    return true;
  } catch {
    return false;
  }
}

export async function ensureServiceWorkerRegistration() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    const ready = await Promise.race([
      navigator.serviceWorker.ready.catch(() => reg),
      new Promise((resolve) => setTimeout(() => resolve(reg), 2500))
    ]);
    return ready || reg;
  } catch {
    return null;
  }
}

export async function showSystemBookingNotification(summary, url = '/admin') {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  const options = {
    body: summary.body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: summary.tag || 'hb-booking',
    renotify: true,
    vibrate: [250, 120, 250],
    data: { url }
  };
  try {
    const reg = await ensureServiceWorkerRegistration();
    if (reg?.showNotification) {
      await reg.showNotification(summary.title, options);
      return true;
    }
  } catch {
    // Fallback to Notification constructor below
  }
  try {
    const n = new Notification(summary.title, options);
    n.onclick = () => {
      window.focus?.();
    };
    return true;
  } catch {
    return false;
  }
}
