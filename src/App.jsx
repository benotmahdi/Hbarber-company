import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Phone } from 'lucide-react';
import { ErrorBoundary, HBarberLogo } from './components/shared/CommonUI.jsx';
import ClientBookingFlow from './components/client/ClientBookingFlow.jsx';
import MyBookingsView from './components/client/MyBookingsView.jsx';
import { I18N } from './utils/i18n.js';
import {
  VAPID_PUBLIC_KEY,
  arrayBufferToBase64Url,
  detectDeviceLabel,
  ensureServiceWorkerRegistration,
  formatBookingAlertSummary,
  isIosDevice,
  isStandalonePwa,
  playBookingAlertChime,
  showSystemBookingNotification,
  urlBase64ToUint8Array
} from './utils/notifications.js';
import {
  DEFAULT_PUBLIC_SETTINGS,
  ECHO_URL,
  INITIAL_BANNERS,
  INITIAL_PRODUCTS,
  INITIAL_SERVICES,
  INITIAL_STAFF,
  buildNext14Days,
  calculateBookingTotals,
  cleanText,
  formatLocalPhoneDisplay,
  getTimeBuckets,
  isPastTimeSlot,
  isValidPhone,
  isValidUsername,
  isWithinBusinessHours,
  normalizePhone,
  normalizeUsername,
  validatePasswordChange
} from './utils/salon.js';
import {
  adjustProductStockRpc,
  cancelReservationRpc,
  changeOwnUsernameRpc,
  completePaidCheckoutRpc,
  createReservationRpc,
  deleteCatalogRow,
  fetchStaffProfile,
  isSupabaseConfigured,
  loadPublicCatalogTable,
  loadStaffTable,
  logOwnPasswordChangeRpc,
  lookupReservationRpc,
  manageStaffAccountEdge,
  removePushSubscriptionRpc,
  rescheduleReservationRpc,
  resolveStaffLoginEmailRpc,
  resolveTenantIdFromHost,
  savePublicSettingsRow,
  sendTestPushNotify,
  subscribePublicCatalog,
  subscribeStaffData,
  supabase,
  toggleBarberAvailabilityRpc,
  triggerBookingPushNotify,
  updateReservationStatusRpc,
  upsertCatalogRow,
  upsertPushSubscriptionRpc
} from './supabase/client.js';

const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard.jsx'));

function getInitialViewFromPath() {
  if (typeof window === 'undefined') return 'client';
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
  if (p === '/mes-rdv' || p === '/my-bookings') return 'myBookings';
  return 'client';
}

function getPathForView(v) {
  if (v === 'admin') return '/admin';
  if (v === 'myBookings') return '/mes-rdv';
  return '/';
}

export default function App() {
  const [lang, setLang] = useState('fr');
  const t = I18N[lang] || I18N.fr;
  const [view, setView] = useState(getInitialViewFromPath);
  const [step, setStep] = useState(1);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [toast, setToast] = useState(null);
  const [tenantId, setTenantId] = useState((import.meta.env.VITE_TENANT_ID || 'hbarber').toLowerCase());

  const [services, setServices] = useState(() => (isSupabaseConfigured ? [] : INITIAL_SERVICES));
  const [staff, setStaff] = useState(() => (isSupabaseConfigured ? [] : INITIAL_STAFF));
  const [products, setProducts] = useState(() => (isSupabaseConfigured ? [] : INITIAL_PRODUCTS));
  const [banners, setBanners] = useState(() => (isSupabaseConfigured ? [] : INITIAL_BANNERS));
  const [salonConfig, setSalonConfig] = useState(DEFAULT_PUBLIC_SETTINGS);
  const [reservations, setReservations] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [slotAvailability, setSlotAvailability] = useState([]);
  const [staffAccounts, setStaffAccounts] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  const days14 = useMemo(() => buildNext14Days(t.locale), [t.locale]);
  const firstOpen = useMemo(() => (days14.find((d) => !d.isClosed) || days14[0])?.id || '', [days14]);
  const [booking, setBooking] = useState({
    serviceIds: [],
    productMap: {},
    appliedBannerId: null,
    barberId: 'ANY',
    dateId: '',
    time: '',
    clientName: '',
    clientPhone: ''
  });
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [latestTicket, setLatestTicket] = useState(null);
  const [verifiedBookings, setVerifiedBookings] = useState([]);
  const [activeAdmin, setActiveAdmin] = useState(null);
  const [adminTab, setAdminTab] = useState('overview');
  const [pushSubscriptions, setPushSubscriptions] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage?.getItem('hb_sound_alerts') !== '0';
    } catch {
      return true;
    }
  });
  const [notifPermission, setNotifPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [devicePushSubscribed, setDevicePushSubscribed] = useState(false);

  const seenReservationIdsRef = useRef(new Set());
  const reservationsSeededRef = useRef(false);
  const sessionStartRef = useRef(Date.now());
  const soundEnabledRef = useRef(soundEnabled);
  const localeRef = useRef(t.locale);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    try {
      window.localStorage?.setItem('hb_sound_alerts', soundEnabled ? '1' : '0');
    } catch {
      // Ignore storage failures in private windows
    }
  }, [soundEnabled]);

  useEffect(() => {
    localeRef.current = t.locale;
  }, [t.locale]);

  const notify = useCallback((msg, type = 'success') => setToast({ msg, type }), []);
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  }, [notify]);

  const triggerLiveBookingAlert = useCallback((resObj) => {
    if (!resObj?.id || seenReservationIdsRef.current.has(resObj.id)) return;
    seenReservationIdsRef.current.add(resObj.id);
    if (resObj.status !== 'confirmed') return;
    const createdAt = Number(resObj.createdAt || 0);
    if (createdAt > 0 && createdAt < sessionStartRef.current - 5 * 60 * 1000) return;

    const summary = formatBookingAlertSummary(resObj, localeRef.current);
    setLiveAlerts((prev) => [{ ...resObj, summary }, ...prev.filter((x) => x.id !== resObj.id)].slice(0, 8));
    notifyRef.current(`${summary.title} • ${resObj.time || ''}`.trim());

    if (soundEnabledRef.current) {
      playBookingAlertChime();
      if (typeof navigator !== 'undefined') {
        navigator.vibrate?.([250, 120, 250]);
      }
    }
    showSystemBookingNotification(summary, '/admin');
  }, []);

  const navigateTo = useCallback((nextView) => {
    setView(nextView);
    if (typeof window === 'undefined') return;
    const targetPath = getPathForView(nextView);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view: nextView }, '', targetPath);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = t.dir;
  }, [lang, t.dir]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const manifestLink = document.getElementById('app-manifest');
    if (manifestLink) {
      manifestLink.setAttribute('href', view === 'admin' ? '/manifest-admin.webmanifest' : '/manifest.webmanifest');
    }
  }, [view]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => setView(getInitialViewFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!booking.dateId && firstOpen) {
      setBooking((p) => ({ ...p, dateId: firstOpen }));
    }
  }, [firstOpen, booking.dateId]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    resolveTenantIdFromHost().then((id) => {
      if (!cancelled && id) setTenantId(id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !tenantId) return;
    return subscribePublicCatalog(tenantId, {
      onSettings: (cfg) => setSalonConfig((prev) => ({ ...prev, ...cfg })),
      onServices: setServices,
      onStaff: setStaff,
      onProducts: setProducts,
      onBanners: setBanners,
      onSlotAvailability: setSlotAvailability
    });
  }, [tenantId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let cancelled = false;
    const syncSession = async (session) => {
      if (!session?.user) {
        if (!cancelled) setActiveAdmin(null);
        return;
      }
      try {
        const profile = await fetchStaffProfile(session.user.id, tenantId);
        if (!cancelled) setActiveAdmin(profile);
      } catch {
        if (!cancelled) setActiveAdmin(null);
      }
    };
    supabase.auth.getSession().then(({ data }) => syncSession(data?.session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      Promise.resolve().then(() => syncSession(session));
    });
    return () => {
      cancelled = true;
      subscription?.unsubscribe();
    };
  }, [tenantId]);

  const syncOwnerPushDevice = useCallback(
    async ({ silent = false } = {}) => {
      if (!isSupabaseConfigured || activeAdmin?.role !== 'owner' || !VAPID_PUBLIC_KEY) {
        return false;
      }
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
        return false;
      }
      const reg = await ensureServiceWorkerRegistration();
      if (!reg?.pushManager) return false;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        });
      }
      const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'));
      const auth = arrayBufferToBase64Url(sub.getKey('auth'));
      if (!p256dh || !auth) return false;

      await upsertPushSubscriptionRpc(tenantId, {
        endpoint: sub.endpoint,
        p256dh,
        auth,
        deviceLabel: detectDeviceLabel(navigator.userAgent, isStandalonePwa())
      });
      setDevicePushSubscribed(true);
      loadStaffTable(tenantId, 'push_subscriptions', { onPushSubscriptions: setPushSubscriptions });
      return true;
    },
    [activeAdmin?.role, tenantId]
  );

  useEffect(() => {
    if (!activeAdmin || typeof window === 'undefined') return;
    if ('Notification' in window) {
      setNotifPermission(Notification.permission);
    }
    let cancelled = false;
    ensureServiceWorkerRegistration().then(async (reg) => {
      const existing = await reg?.pushManager?.getSubscription?.();
      if (!cancelled) setDevicePushSubscribed(Boolean(existing));
      if (!cancelled && 'Notification' in window && Notification.permission === 'granted') {
        try {
          await syncOwnerPushDevice({ silent: true });
        } catch {
          // Migration 007 may not be applied yet; fail silently during auto-sync
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAdmin, syncOwnerPushDevice]);

  useEffect(() => {
    seenReservationIdsRef.current = new Set();
    reservationsSeededRef.current = false;
    sessionStartRef.current = Date.now();
    if (!isSupabaseConfigured || !activeAdmin || !tenantId) {
      setReservations([]);
      setTransactions([]);
      setStaffAccounts([]);
      setAuditLogs([]);
      setPushSubscriptions([]);
      setLiveAlerts([]);
      return;
    }
    return subscribeStaffData(tenantId, activeAdmin.role, {
      onReservations: (rows) => {
        setReservations(rows);
        if (!reservationsSeededRef.current) {
          rows.forEach((r) => seenReservationIdsRef.current.add(r.id));
          reservationsSeededRef.current = true;
          return;
        }
        rows.forEach((r) => {
          if (!seenReservationIdsRef.current.has(r.id)) {
            triggerLiveBookingAlert(r);
          }
        });
      },
      onNewReservation: (newRes) => {
        triggerLiveBookingAlert(newRes);
      },
      onTransactions: setTransactions,
      onStaffAccounts: setStaffAccounts,
      onAuditLogs: setAuditLogs,
      onPushSubscriptions: setPushSubscriptions
    });
  }, [activeAdmin, tenantId, triggerLiveBookingAlert]);

  const activeServices = useMemo(() => services.filter((s) => s.active !== false), [services]);
  const activeBarbers = useMemo(() => staff.filter((b) => b.active !== false), [staff]);
  const activeBanners = useMemo(() => banners.filter((b) => b.active !== false), [banners]);

  useEffect(() => {
    if (booking.barberId !== 'ANY' && !activeBarbers.some((b) => b.id === booking.barberId)) {
      setBooking((p) => ({ ...p, barberId: 'ANY', time: '' }));
    }
  }, [activeBarbers, booking.barberId]);

  const selectedServiceObjs = useMemo(
    () => booking.serviceIds.map((id) => services.find((s) => s.id === id)).filter(Boolean),
    [booking.serviceIds, services]
  );

  const selectedProductObjs = useMemo(
    () =>
      Object.entries(booking.productMap || {})
        .map(([id, qty]) => {
          const prod = products.find((p) => p.id === id);
          if (!prod || Number(prod.stock || 0) <= 0 || qty <= 0) return null;
          return { ...prod, qty: Math.min(Number(prod.stock), Number(qty)) };
        })
        .filter(Boolean),
    [booking.productMap, products]
  );

  const appliedBanner = useMemo(
    () => activeBanners.find((b) => b.id === booking.appliedBannerId) || null,
    [activeBanners, booking.appliedBannerId]
  );

  const totals = useMemo(
    () =>
      calculateBookingTotals({
        serviceObjs: selectedServiceObjs,
        productObjs: selectedProductObjs,
        appliedBanner
      }),
    [selectedServiceObjs, selectedProductObjs, appliedBanner]
  );

  const selectedDay = days14.find((d) => d.id === booking.dateId) || days14[0];

  const slotAvailabilitySet = useMemo(() => {
    const s = new Set();
    slotAvailability.forEach((docItem) => {
      if (docItem.status === 'active') s.add(`${docItem.barberId}_${docItem.dateId}_${docItem.bucket}`);
    });
    return s;
  }, [slotAvailability]);

  const isSlotBlocked = useCallback(
    (dateId, slot, barberId, excludeResId = null, customDur = null) => {
      const dur = customDur || totals.dur;
      if (!dateId || !slot || isPastTimeSlot(dateId, slot)) return true;
      const dObj = days14.find((d) => d.id === dateId);
      if (!dObj || !isWithinBusinessHours(dObj.dayOfWeek, slot, dur)) return true;

      const buckets = getTimeBuckets(slot, dur);
      const ownRes = excludeResId
        ? verifiedBookings.find((x) => x.id === excludeResId) || reservations.find((x) => x.id === excludeResId)
        : null;
      const ownBuckets = new Set(ownRes?.slotBuckets || (ownRes ? getTimeBuckets(ownRes.time, ownRes.totalDuration || 30) : []));
      const checkBarberBusy = (bId) =>
        buckets.some((bk) => {
          if (ownRes && ownRes.barberId === bId && ownRes.dateId === dateId && ownBuckets.has(bk)) return false;
          return slotAvailabilitySet.has(`${bId}_${dateId}_${bk}`);
        });
      if (barberId === 'ANY') {
        return activeBarbers.length === 0 || activeBarbers.every((b) => checkBarberBusy(b.id));
      }
      return checkBarberBusy(barberId);
    },
    [totals.dur, days14, slotAvailabilitySet, verifiedBookings, reservations, activeBarbers]
  );

  const submitBooking = async (e) => {
    e.preventDefault();
    const name = cleanText(booking.clientName, 80);
    if (name.length < 2 || !isValidPhone(booking.clientPhone) || !selectedServiceObjs.length || !booking.time) {
      notify('Vérifiez vos informations.', 'error');
      return;
    }
    if (!isSupabaseConfigured) {
      notify(t.serviceUnavailable, 'error');
      return;
    }

    setSubmittingBooking(true);
    try {
      const res = await createReservationRpc(tenantId, {
        clientName: name,
        clientPhone: normalizePhone(booking.clientPhone),
        dateId: selectedDay.id,
        time: booking.time,
        barberId: booking.barberId,
        serviceIds: selectedServiceObjs.map((s) => s.id),
        bannerId: appliedBanner?.id || '',
        productItems: selectedProductObjs.map((p) => ({ id: p.id, qty: p.qty }))
      });
      triggerBookingPushNotify(tenantId, res.ticketCode, normalizePhone(booking.clientPhone));
      const ticketObj = {
        ...res,
        id: res.ticketCode,
        dateLabel: `${selectedDay.weekdayLong} ${selectedDay.dayNum} ${selectedDay.monthShort}`,
        clientPhone: normalizePhone(booking.clientPhone)
      };
      setVerifiedBookings((prev) => [ticketObj, ...prev.filter((x) => x.id !== ticketObj.id)]);
      setLatestTicket(ticketObj);
      setStep(4);
      loadPublicCatalogTable(tenantId, 'slot_availability', { onSlotAvailability: setSlotAvailability });
      if (activeAdmin) loadStaffTable(tenantId, 'reservations', { onReservations: setReservations });
      notify(t.bookingConfirmed);
    } catch (err) {
      notify(err?.message || 'Erreur lors de la réservation.', 'error');
    } finally {
      setSubmittingBooking(false);
    }
  };

  const handleLookupBooking = async ({ ticketCode = '', phone = '' }) => {
    if (!ticketCode && !phone) {
      notify(t.lookupEmptyError, 'error');
      return;
    }
    if (!isSupabaseConfigured) {
      notify(t.serviceUnavailable, 'error');
      return;
    }
    try {
      const res = await lookupReservationRpc(tenantId, {
        ...(ticketCode ? { ticketCode } : {}),
        ...(phone ? { phone } : {})
      });
      const list = (Array.isArray(res?.bookings) ? res.bookings : [res]).filter(Boolean);
      const items = list.map((item) => ({
        ...item,
        id: item.ticketCode,
        ...(phone ? { clientPhone: phone } : {})
      }));
      setVerifiedBookings((prev) => {
        const ids = new Set(items.map((x) => x.id));
        return [...items, ...prev.filter((x) => !ids.has(x.id))];
      });
      notify(items.length > 1 ? `${items.length} ${t.bookingsFound}` : t.bookingFound);
    } catch {
      notify(t.noBookingsFound, 'error');
    }
  };

  const handleCancelBooking = async (res, asStaff = false) => {
    if (!isSupabaseConfigured) return;
    try {
      await cancelReservationRpc(tenantId, {
        ticketCode: res.id,
        ...(!asStaff && res.clientPhone ? { phone: res.clientPhone } : {})
      });
      setVerifiedBookings((prev) =>
        prev.map((x) => (x.id === res.id ? { ...x, status: 'cancelled' } : x))
      );
      loadPublicCatalogTable(tenantId, 'slot_availability', { onSlotAvailability: setSlotAvailability });
      if (activeAdmin) loadStaffTable(tenantId, 'reservations', { onReservations: setReservations });
      notify('Rendez-vous annulé.');
    } catch (err) {
      notify(err?.message || 'Annulation impossible.', 'error');
    }
  };

  const handleRescheduleBooking = async (res, { newDateId, newTime, newBarberId }) => {
    if (!isSupabaseConfigured) return;
    const dayObj = days14.find((d) => d.id === newDateId);
    const barberObj = activeBarbers.find((b) => b.id === newBarberId);
    try {
      const updated = await rescheduleReservationRpc(tenantId, {
        ticketCode: res.id,
        ...(res.clientPhone ? { phone: res.clientPhone } : {}),
        newDateId,
        newTime,
        newBarberId
      });
      const nextLabel = dayObj ? `${dayObj.weekdayLong} ${dayObj.dayNum} ${dayObj.monthShort}` : newDateId;
      setVerifiedBookings((prev) =>
        prev.map((x) =>
          x.id === res.id
            ? {
                ...x,
                dateId: updated.dateId,
                dateLabel: nextLabel,
                time: updated.time,
                barberId: updated.barberId,
                barberName: updated.barberName || barberObj?.name || x.barberName
              }
            : x
        )
      );
      loadPublicCatalogTable(tenantId, 'slot_availability', { onSlotAvailability: setSlotAvailability });
      if (activeAdmin) loadStaffTable(tenantId, 'reservations', { onReservations: setReservations });
      notify('Horaire mis à jour.');
    } catch (err) {
      notify(err?.message || 'Reprogrammation impossible.', 'error');
    }
  };

  const handleUpdateStatus = async (res, status) => {
    if (!isSupabaseConfigured) return;
    try {
      await updateReservationStatusRpc(tenantId, { reservationId: res.id, status });
      loadPublicCatalogTable(tenantId, 'slot_availability', { onSlotAvailability: setSlotAvailability });
      loadStaffTable(tenantId, 'reservations', { onReservations: setReservations });
      notify('Statut mis à jour.');
    } catch (err) {
      notify(err?.message || 'Erreur statut.', 'error');
    }
  };

  const handleCompletePaidCheckout = async ({ reservation, soldItems, markCompleted }) => {
    if (!isSupabaseConfigured) return;
    try {
      await completePaidCheckoutRpc(tenantId, {
        reservationId: reservation.id,
        soldItems,
        markCompleted
      });
      loadPublicCatalogTable(tenantId, 'products', { onProducts: setProducts });
      loadStaffTable(tenantId, 'reservations', { onReservations: setReservations });
      loadStaffTable(tenantId, 'transactions', { onTransactions: setTransactions });
      notify(t.paidBadge);
    } catch (err) {
      notify(err?.message || 'Erreur encaissement.', 'error');
    }
  };

  const handleStaffLogin = async ({ username, password }) => {
    if (!isSupabaseConfigured || !supabase) {
      notify(t.authUnavailable, 'error');
      return { ok: false, error: t.authUnavailable };
    }
    const cleanUser = cleanText(username, 64).trim().replace(/^@/, '').toLowerCase();
    if (!cleanUser || !password) {
      notify('Identifiants invalides.', 'error');
      return { ok: false, error: 'Identifiants invalides.' };
    }
    try {
      const authEmail = cleanUser.includes('@')
        ? cleanUser
        : await resolveStaffLoginEmailRpc(tenantId, cleanUser);
      if (!authEmail) {
        notify('Identifiants invalides.', 'error');
        return { ok: false, error: 'Identifiants invalides.' };
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password
      });
      if (error || !data?.user) {
        notify('Identifiants invalides.', 'error');
        return { ok: false, error: 'Identifiants invalides.' };
      }
      const profile = await fetchStaffProfile(data.user.id, tenantId);
      if (!profile) {
        await supabase.auth.signOut();
        notify('Compte non autorisé pour ce salon.', 'error');
        return { ok: false, error: 'Compte non autorisé pour ce salon.' };
      }
      setActiveAdmin(profile);
      setAdminTab('overview');
      notify('Connexion réussie.');
      return { ok: true };
    } catch (err) {
      const msg = err?.message || 'Identifiants invalides.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    }
  };

  const handleLogout = async () => {
    if (isSupabaseConfigured && supabase) await supabase.auth.signOut();
    setActiveAdmin(null);
  };

  const upsertCatalogItem = async (tableName, item, prefix) => {
    if (!isSupabaseConfigured) return;
    const id = item.id || `${prefix}-${Date.now()}`;
    try {
      await upsertCatalogRow(tableName, tenantId, { ...item, id });
      loadPublicCatalogTable(tenantId, tableName, {
        onServices: setServices,
        onStaff: setStaff,
        onProducts: setProducts,
        onBanners: setBanners
      });
      notify('Enregistré.');
    } catch (err) {
      notify(err?.message || 'Enregistrement refusé.', 'error');
    }
  };

  const handleToggleBarberAvailability = async (barber) => {
    if (!barber?.id) return;
    const nextActive = barber.active === false;
    if (!isSupabaseConfigured) {
      setStaff((prev) => prev.map((b) => (b.id === barber.id ? { ...b, active: nextActive } : b)));
      notify(`${barber.name} : ${nextActive ? 'ON (visible clients)' : 'OFF (masqué)'}`);
      return;
    }
    setStaff((prev) => prev.map((b) => (b.id === barber.id ? { ...b, active: nextActive } : b)));
    try {
      await toggleBarberAvailabilityRpc(tenantId, barber, nextActive);
      await loadPublicCatalogTable(tenantId, 'staff', { onStaff: setStaff });
      notify(`${barber.name} : ${nextActive ? 'ON (visible clients)' : 'OFF (masqué)'}`);
    } catch (err) {
      setStaff((prev) => prev.map((b) => (b.id === barber.id ? { ...b, active: !nextActive } : b)));
      notify(err?.message || 'Mise à jour disponibilité refusée.', 'error');
    }
  };

  const deleteCatalogItem = async (tableName, id) => {
    if (!isSupabaseConfigured) return;
    try {
      await deleteCatalogRow(tableName, tenantId, id);
      loadPublicCatalogTable(tenantId, tableName, {
        onServices: setServices,
        onStaff: setStaff,
        onProducts: setProducts,
        onBanners: setBanners
      });
      notify('Supprimé.');
    } catch (err) {
      notify(err?.message || 'Suppression refusée.', 'error');
    }
  };

  const handleAdjustStock = async (prod, delta) => {
    if (!isSupabaseConfigured) return;
    try {
      await adjustProductStockRpc(tenantId, prod.id, delta);
      loadPublicCatalogTable(tenantId, 'products', { onProducts: setProducts });
    } catch (err) {
      notify(err?.message || 'Mise à jour stock refusée.', 'error');
    }
  };

  const handleSaveSettings = async (nextSettings) => {
    if (!isSupabaseConfigured) return;
    const cleanSettings = {
      salonName: cleanText(nextSettings.salonName, 80) || 'H BARBER',
      location: cleanText(nextSettings.location, 100),
      whatsapp: normalizePhone(nextSettings.whatsapp) || '+21320068346'
    };
    try {
      await savePublicSettingsRow(tenantId, cleanSettings);
      setSalonConfig((prev) => ({ ...prev, ...cleanSettings }));
      notify('Paramètres enregistrés.');
    } catch (err) {
      notify(err?.message || 'Enregistrement refusé.', 'error');
    }
  };

  const handleManageStaffAccount = async (payload) => {
    if (!isSupabaseConfigured) return;
    try {
      await manageStaffAccountEdge(tenantId, payload);
      loadStaffTable(tenantId, 'staff_accounts', { onStaffAccounts: setStaffAccounts });
      loadStaffTable(tenantId, 'security_audit_logs', { onAuditLogs: setAuditLogs });
      notify('Compte staff mis à jour.');
    } catch (err) {
      notify(err?.message || 'Opération refusée.', 'error');
    }
  };

  const handleChangeOwnUsername = async ({ currentPassword, newUsername }) => {
    if (!isSupabaseConfigured || !supabase || !activeAdmin?.email) {
      return { ok: false, error: t.authUnavailable };
    }
    const cleanNew = normalizeUsername(newUsername);
    if (!isValidUsername(cleanNew)) {
      return { ok: false, error: 'Nom d’utilisateur invalide (3-32 caractères: a-z, 0-9, ., _, -).' };
    }
    if (!currentPassword) {
      return { ok: false, error: 'Mot de passe actuel requis.' };
    }
    try {
      const { error: reauthErr } = await supabase.auth.signInWithPassword({
        email: activeAdmin.email,
        password: currentPassword
      });
      if (reauthErr) {
        return { ok: false, error: 'Mot de passe actuel incorrect.' };
      }
      const res = await changeOwnUsernameRpc(tenantId, cleanNew);
      const nextUsername = res?.username || cleanNew;
      setActiveAdmin((prev) => (prev ? { ...prev, username: nextUsername } : prev));
      loadStaffTable(tenantId, 'staff_accounts', { onStaffAccounts: setStaffAccounts });
      loadStaffTable(tenantId, 'security_audit_logs', { onAuditLogs: setAuditLogs });
      notify(`Nom d’utilisateur mis à jour : @${nextUsername}`);
      return { ok: true, username: nextUsername };
    } catch (err) {
      const msg = String(err?.message || '');
      if (msg.includes('change_own_username')) {
        return {
          ok: false,
          error: 'Exécutez supabase/migrations/005_account_credentials.sql dans Supabase SQL Editor pour activer le changement de nom d’utilisateur.'
        };
      }
      return { ok: false, error: msg || 'Impossible de modifier le nom d’utilisateur.' };
    }
  };

  const handleChangeOwnPassword = async ({ currentPassword, newPassword, confirmPassword }) => {
    if (!isSupabaseConfigured || !supabase || !activeAdmin?.email) {
      return { ok: false, error: t.authUnavailable };
    }
    const check = validatePasswordChange({ currentPassword, newPassword, confirmPassword });
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    try {
      const { error: reauthErr } = await supabase.auth.signInWithPassword({
        email: activeAdmin.email,
        password: currentPassword
      });
      if (reauthErr) {
        return { ok: false, error: 'Mot de passe actuel incorrect.' };
      }
      const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword });
      if (updateErr) {
        return { ok: false, error: updateErr.message || 'Mise à jour du mot de passe refusée.' };
      }
      try {
        await logOwnPasswordChangeRpc(tenantId);
        loadStaffTable(tenantId, 'security_audit_logs', { onAuditLogs: setAuditLogs });
      } catch {
        // Optional audit RPC may not yet be applied in older SQL schemas
      }
      notify('Mot de passe mis à jour.');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || 'Erreur lors du changement de mot de passe.' };
    }
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) playBookingAlertChime();
      return next;
    });
  };

  const handleEnablePhoneNotifications = async () => {
    if (soundEnabled) playBookingAlertChime();
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      notify(
        isIosDevice() && !isStandalonePwa()
          ? 'Sur iPhone : Partager (↑) → « Sur l’écran d’accueil », ouvrez l’icône H BARBER Admin puis activez.'
          : 'Ce navigateur ne supporte pas les notifications système.',
        'error'
      );
      return;
    }

    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm !== 'granted') {
      notify('Autorisation refusée. Activez les notifications dans les réglages du navigateur.', 'error');
      return;
    }

    let pushSaved = false;
    if (VAPID_PUBLIC_KEY && isSupabaseConfigured && activeAdmin?.role === 'owner') {
      try {
        pushSaved = await syncOwnerPushDevice();
      } catch (err) {
        const msg = String(err?.message || '').toLowerCase();
        const code = String(err?.code || '').toUpperCase();
        if (
          msg.includes('upsert_push_subscription') ||
          msg.includes('schema cache') ||
          msg.includes('could not find the function') ||
          code === 'PGRST202' ||
          code === '42883'
        ) {
          notify('Alertes navigateur activées. Exécutez 007_owner_push_notifications.sql dans Supabase pour le push écran verrouillé.');
        } else {
          notify(err?.message || 'Impossible d’enregistrer le push arrière-plan.', 'error');
        }
      }
    }

    await showSystemBookingNotification(
      {
        title: 'H BARBER — Alertes activées',
        body: 'Vous recevrez une alerte sur cet appareil à chaque nouveau RDV.',
        tag: 'hb-notif-enabled'
      },
      '/admin'
    );
    if (pushSaved) {
      notify('Téléphone enregistré pour les notifications même écran verrouillé.');
    } else if (!VAPID_PUBLIC_KEY) {
      notify('Alertes sonores et navigateur activées sur cet appareil.');
    }
  };

  const handleTestPhoneNotification = async () => {
    if (soundEnabled) playBookingAlertChime();
    if (typeof navigator !== 'undefined') navigator.vibrate?.([250, 120, 250]);
    const localSent = await showSystemBookingNotification(
      {
        title: 'H BARBER — Test Alerte RDV',
        body: 'Aperçu d’une notification de nouvelle réservation sur cet appareil.',
        tag: 'hb-test-local'
      },
      '/admin'
    );
    if (activeAdmin?.role === 'owner' && devicePushSubscribed) {
      try {
        const res = await sendTestPushNotify(tenantId);
        if (res?.configured === false) {
          notify('Test local envoyé (VAPID serveur non encore configuré sur Vercel).');
          return;
        }
        notify(`Push envoyé vers ${res?.sent || 0} téléphone(s) enregistré(s).`);
        return;
      } catch (err) {
        notify(err?.message || 'Test serveur échoué.', 'error');
        return;
      }
    }
    if (localSent) {
      notify('Notification de test affichée.');
    } else {
      notify('Test sonore déclenché. Activez les alertes pour afficher les bannières.');
    }
  };

  const handleRemovePushSubscription = async (id) => {
    if (!isSupabaseConfigured || !id) return;
    try {
      await removePushSubscriptionRpc(tenantId, id);
      loadStaffTable(tenantId, 'push_subscriptions', { onPushSubscriptions: setPushSubscriptions });
      notify('Appareil retiré.');
    } catch (err) {
      notify(err?.message || 'Suppression refusée.', 'error');
    }
  };

  const resetBookingFlow = () => {
    setBooking({
      serviceIds: [],
      productMap: {},
      appliedBannerId: null,
      barberId: 'ANY',
      dateId: firstOpen,
      time: '',
      clientName: '',
      clientPhone: ''
    });
    setLatestTicket(null);
    setStep(1);
  };

  return (
    <ErrorBoundary>
      <div dir={t.dir} className="min-h-screen bg-[#050505] text-white flex flex-col">
        {toast && (
          <div
            role="status"
            className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl border text-xs font-bold pointer-events-none shadow-xl ${
              toast.type === 'error'
                ? 'bg-red-950/95 border-red-500/40 text-red-100'
                : 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
            }`}
          >
            {toast.msg}
          </div>
        )}

        <header className="sticky top-0 z-40 bg-[#050505]/90 backdrop-blur-xl border-b border-white/10">
          <div className="max-w-5xl mx-auto px-2.5 sm:px-4 h-16 flex items-center justify-between gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                navigateTo('client');
                setStep(1);
              }}
              className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0"
            >
              <HBarberLogo />
              <div className="text-start">
                <div className="font-display text-xs sm:text-base font-extrabold whitespace-nowrap">
                  {salonConfig.salonName}
                </div>
                <div className="text-[9px] sm:text-[11px] text-neutral-400 whitespace-nowrap">
                  {t.tagline}
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <div className="flex bg-white/5 border border-white/10 rounded-xl p-0.5 text-[10px] sm:text-[11px] font-bold">
                {['fr', 'ar', 'en'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setLang(c)}
                    className={`px-1.5 sm:px-2 py-1 rounded-lg ${
                      lang === c ? 'bg-[#00E676] text-[#050505]' : 'text-neutral-400'
                    }`}
                  >
                    {c === 'ar' ? 'ع' : c.toUpperCase()}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => navigateTo(view === 'myBookings' ? 'client' : 'myBookings')}
                className={`px-2 sm:px-3 py-1.5 rounded-xl border text-[10px] sm:text-xs font-bold whitespace-nowrap ${
                  view === 'myBookings'
                    ? 'bg-white/15 border-white/30 text-white'
                    : 'bg-white/5 border-white/10 text-neutral-200'
                }`}
              >
                {t.myBookings}
              </button>
              <button
                type="button"
                onClick={() => navigateTo(view === 'admin' ? 'client' : 'admin')}
                className="px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-[#00E676] text-[10px] sm:text-xs font-bold flex items-center gap-1 whitespace-nowrap"
              >
                <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 hidden min-[400px]:inline" />
                <span>{view === 'admin' ? t.backToSite : t.adminBtn}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="flex-1">
          {view === 'client' && (
            <ClientBookingFlow
              t={t}
              lang={lang}
              step={step}
              setStep={setStep}
              salonConfig={salonConfig}
              activeBanners={activeBanners}
              activeBarbers={activeBarbers}
              activeServices={activeServices}
              products={products}
              days14={days14}
              selectedDay={selectedDay}
              booking={booking}
              setBooking={setBooking}
              selectedCategory={selectedCategory}
              setSelectedCategory={setSelectedCategory}
              selectedServiceObjs={selectedServiceObjs}
              selectedProductObjs={selectedProductObjs}
              appliedBanner={appliedBanner}
              totals={totals}
              isSlotBlocked={isSlotBlocked}
              submitBooking={submitBooking}
              submittingBooking={submittingBooking}
              latestTicket={latestTicket}
              onResetBooking={resetBookingFlow}
              onOpenMyBookings={() => navigateTo('myBookings')}
            />
          )}

          {view === 'myBookings' && (
            <MyBookingsView
              t={t}
              bookings={verifiedBookings}
              days14={days14}
              activeBarbers={activeBarbers}
              isSlotBlocked={isSlotBlocked}
              onLookup={handleLookupBooking}
              onCancel={(r) => handleCancelBooking(r, false)}
              onReschedule={handleRescheduleBooking}
              onBack={() => navigateTo('client')}
            />
          )}

          {view === 'admin' && (
            <Suspense
              fallback={
                <div className="max-w-5xl mx-auto px-4 py-12 text-center text-xs text-neutral-400">
                  Chargement du tableau de bord...
                </div>
              }
            >
              <AdminDashboard
                t={t}
                activeAdmin={activeAdmin}
                adminTab={adminTab}
                setAdminTab={setAdminTab}
                onStaffLogin={handleStaffLogin}
                onLogout={handleLogout}
                reservations={reservations}
                transactions={transactions}
                services={services}
                staff={staff}
                products={products}
                banners={banners}
                salonConfig={salonConfig}
                staffAccounts={staffAccounts}
                auditLogs={auditLogs}
                onUpdateStatus={handleUpdateStatus}
                onCancelReservation={(r) => handleCancelBooking(r, true)}
                onCompletePaidCheckout={handleCompletePaidCheckout}
                onSaveService={(item) => upsertCatalogItem('services', item, 'srv')}
                onDeleteService={(id) => deleteCatalogItem('services', id)}
                onSaveBarber={(item) => upsertCatalogItem('staff', item, 'barber')}
                onToggleBarber={handleToggleBarberAvailability}
                onDeleteBarber={(id) => deleteCatalogItem('staff', id)}
                onSaveProduct={(item) => upsertCatalogItem('products', item, 'prod')}
                onAdjustStock={handleAdjustStock}
                onDeleteProduct={(id) => deleteCatalogItem('products', id)}
                onSaveBanner={(item) => upsertCatalogItem('banners', item, 'ad')}
                onDeleteBanner={(id) => deleteCatalogItem('banners', id)}
                onSaveSettings={handleSaveSettings}
                onManageStaffAccount={handleManageStaffAccount}
                onChangeOwnUsername={handleChangeOwnUsername}
                onChangeOwnPassword={handleChangeOwnPassword}
                pushSubscriptions={pushSubscriptions}
                liveAlerts={liveAlerts}
                soundEnabled={soundEnabled}
                onToggleSound={handleToggleSound}
                notifPermission={notifPermission}
                devicePushSubscribed={devicePushSubscribed}
                onEnablePhoneNotifications={handleEnablePhoneNotifications}
                onTestPhoneNotification={handleTestPhoneNotification}
                onRemovePushSubscription={handleRemovePushSubscription}
                onDismissAlert={(id) => setLiveAlerts((prev) => prev.filter((x) => x.id !== id))}
                onClearAlerts={() => setLiveAlerts([])}
                notify={notify}
              />
            </Suspense>
          )}
        </div>

        <footer className={`py-6 border-t border-white/10 text-center space-y-2 ${view === 'client' && step >= 1 && step <= 2 && selectedServiceObjs.length > 0 ? 'pb-28' : ''}`}>
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-neutral-300">
            <a
              href={`tel:${normalizePhone(salonConfig.whatsapp || '+21320068346')}`}
              dir="ltr"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 hover:border-[#00E676] hover:text-[#00E676] font-bold transition-colors"
            >
              <Phone className="w-3.5 h-3.5 text-[#00E676]" />
              {formatLocalPhoneDisplay(salonConfig.whatsapp || '+21320068346')}
            </a>
          </div>
          <div>
            <a
              href={ECHO_URL}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-neutral-400 hover:text-[#00E676]"
            >
              {t.madeByEcho}
            </a>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
