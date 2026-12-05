import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  Camera,
  Check,
  Edit3,
  KeyRound,
  LogOut,
  Megaphone,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { BarberAvatar, PaymentBadge, StatusBadge } from '../shared/CommonUI.jsx';
import AdminCheckoutModal from './AdminCheckoutModal.jsx';
import {
  VAPID_PUBLIC_KEY,
  isIosDevice,
  isStandalonePwa
} from '../../utils/notifications.js';
import {
  ECHO_PALETTE,
  formatLocalPhoneDisplay,
  formatPrice,
  getAlgiersParts,
  validateAndCompressImage
} from '../../utils/salon.js';

const EMPTY_SERVICE = {
  id: '', name: '', nameAr: '', nameEn: '', category: 'Coupes', duration: 30, price: 1000, commRate: 50, active: true
};
const EMPTY_STAFF = { id: '', name: '', color: '#00E676', active: true, photo: '' };
const EMPTY_PRODUCT = { id: '', name: '', category: 'Soins', price: 500, stock: 5 };
const EMPTY_BANNER = {
  id: '', badge: 'OFFRE', badgeAr: 'عرض خاص', badgeEn: 'OFFER',
  title: '', titleAr: '', titleEn: '', subtitle: '', subtitleAr: '', subtitleEn: '',
  price: 2500, originalPrice: 3000, serviceIds: [], image: '', active: true
};

export default function AdminDashboard({
  t,
  activeAdmin,
  adminTab,
  setAdminTab,
  onStaffLogin,
  onLogout,
  reservations,
  transactions,
  services,
  staff,
  products,
  banners,
  salonConfig,
  staffAccounts,
  auditLogs,
  onUpdateStatus,
  onCancelReservation,
  onCompletePaidCheckout,
  onSaveService,
  onDeleteService,
  onSaveBarber,
  onToggleBarber,
  onDeleteBarber,
  onSaveProduct,
  onAdjustStock,
  onDeleteProduct,
  onSaveBanner,
  onDeleteBanner,
  onSaveSettings,
  onManageStaffAccount,
  onChangeOwnUsername,
  onChangeOwnPassword,
  pushSubscriptions = [],
  liveAlerts = [],
  soundEnabled = true,
  onToggleSound,
  notifPermission = 'default',
  devicePushSubscribed = false,
  onEnablePhoneNotifications,
  onTestPhoneNotification,
  onRemovePushSubscription,
  onDismissAlert,
  onClearAlerts,
  notify
}) {
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  const [resSearch, setResSearch] = useState('');
  const [resDateFilter, setResDateFilter] = useState('ALL');
  const [resStatusFilter, setResStatusFilter] = useState('ALL');
  const [checkoutTargetId, setCheckoutTargetId] = useState(null);
  const [confirmCancelId, setConfirmCancelId] = useState(null);

  const checkoutTarget = useMemo(
    () => reservations.find((r) => r.id === checkoutTargetId) || null,
    [reservations, checkoutTargetId]
  );

  const [srvForm, setSrvForm] = useState(EMPTY_SERVICE);
  const [barberForm, setBarberForm] = useState(EMPTY_STAFF);
  const [showBarberForm, setShowBarberForm] = useState(false);
  const [showPushPanel, setShowPushPanel] = useState(false);
  const [dismissedPushPrompt, setDismissedPushPrompt] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage?.getItem('hb_push_prompt_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [togglingBarberId, setTogglingBarberId] = useState(null);
  const [prodForm, setProdForm] = useState(EMPTY_PRODUCT);
  const [invFilter, setInvFilter] = useState('ALL');
  const [bannerForm, setBannerForm] = useState(EMPTY_BANNER);

  const [settingsForm, setSettingsForm] = useState({
    salonName: salonConfig.salonName || 'H BARBER',
    location: salonConfig.location || 'Hydra, Alger • 4.7 ★',
    whatsapp: salonConfig.whatsapp || '+21320068346'
  });

  useEffect(() => {
    setSettingsForm({
      salonName: salonConfig.salonName || 'H BARBER',
      location: salonConfig.location || 'Hydra, Alger • 4.7 ★',
      whatsapp: salonConfig.whatsapp || '+21320068346'
    });
  }, [salonConfig.salonName, salonConfig.location, salonConfig.whatsapp]);
  const [newAccountForm, setNewAccountForm] = useState({
    name: '', username: '', password: '', role: 'cashier'
  });
  const [accountBusy, setAccountBusy] = useState(false);

  const [usernameForm, setUsernameForm] = useState({
    newUsername: '', currentPassword: ''
  });
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [usernameError, setUsernameError] = useState('');

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '', newPassword: '', confirmPassword: ''
  });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (activeAdmin?.username) {
      setUsernameForm((prev) => ({ ...prev, newUsername: prev.newUsername || activeAdmin.username }));
    }
  }, [activeAdmin?.username]);

  const todayId = getAlgiersParts().dateId;
  const isOwner = activeAdmin?.role === 'owner';

  const metrics = useMemo(() => {
    const todayTx = transactions.filter((tx) => tx.businessDate === todayId);
    const todayRevenue = todayTx.reduce((sum, tx) => sum + Number(tx.totalPaid || 0), 0);
    const totalRevenue = transactions.reduce((sum, tx) => sum + Number(tx.totalPaid || 0), 0);
    const unpaidRes = reservations.filter((r) => r.status !== 'cancelled' && r.status !== 'no_show' && r.paymentStatus !== 'paid');
    const pendingAmount = unpaidRes.reduce((sum, r) => sum + Number(r.totalPrice || 0), 0);
    const todayBookings = reservations.filter((r) => r.dateId === todayId && r.status !== 'cancelled').length;
    const lowStockCount = products.filter((p) => Number(p.stock || 0) <= 2).length;
    return { todayRevenue, totalRevenue, pendingAmount, unpaidCount: unpaidRes.length, todayBookings, lowStockCount };
  }, [transactions, reservations, products, todayId]);

  const barberReport = useMemo(() => {
    const map = new Map();
    staff.forEach((b) => map.set(b.id, { id: b.id, name: b.name, color: b.color, count: 0, paidCount: 0, barberShare: 0, salonShare: 0, total: 0 }));
    reservations.forEach((r) => {
      if (r.status === 'cancelled' || r.status === 'no_show') return;
      const cur = map.get(r.barberId) || { id: r.barberId, name: r.barberName || r.barberId, color: '#00E676', count: 0, paidCount: 0, barberShare: 0, salonShare: 0, total: 0 };
      cur.count += 1;
      if (r.paymentStatus === 'paid') {
        cur.paidCount += 1;
        cur.barberShare += Number(r.barberShare || 0);
        cur.salonShare += Number(r.salonShare ?? Math.max(0, Number(r.paidAmount || r.totalPrice || 0) - Number(r.barberShare || 0)));
        cur.total += Number(r.paidAmount ?? r.totalPrice ?? 0);
      }
      map.set(cur.id, cur);
    });
    return Array.from(map.values());
  }, [staff, reservations]);

  const filteredReservations = useMemo(() => {
    const q = resSearch.trim().toLowerCase();
    return reservations.filter((r) => {
      if (resDateFilter === 'TODAY' && r.dateId !== todayId) return false;
      if (resStatusFilter === 'UNPAID' && (r.paymentStatus === 'paid' || r.status === 'cancelled')) return false;
      if (!['ALL', 'UNPAID'].includes(resStatusFilter) && r.status !== resStatusFilter) return false;
      if (!q) return true;
      return (
        String(r.id || '').toLowerCase().includes(q) ||
        String(r.clientName || '').toLowerCase().includes(q) ||
        String(r.clientPhone || '').toLowerCase().includes(q) ||
        String(r.barberName || '').toLowerCase().includes(q)
      );
    });
  }, [reservations, resSearch, resDateFilter, resStatusFilter, todayId]);

  const onBarbersCount = useMemo(
    () => staff.filter((b) => b.active !== false).length,
    [staff]
  );

  if (!activeAdmin) {
    return (
      <main className="max-w-md mx-auto px-4 py-10">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setLoginBusy(true);
            setLoginError('');
            try {
              const res = await onStaffLogin({ username: loginUsername, password: loginPassword });
              if (res && res.ok === false) {
                setLoginError(res.error || 'Identifiants invalides.');
              }
              setLoginPassword('');
            } finally {
              setLoginBusy(false);
            }
          }}
          className="p-6 rounded-3xl bg-[#0B0B0D] border border-emerald-500/30 space-y-4"
        >
          <div className="w-11 h-11 rounded-2xl bg-[#00E676]/15 border border-[#00E676]/40 text-[#00E676] flex items-center justify-center mx-auto">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="font-display text-xl font-extrabold text-center">{t.adminTitle}</h1>
          {loginError && (
            <div role="alert" className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-red-300 text-xs font-medium text-center">
              {loginError}
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="admin-username" className="block text-xs font-bold text-neutral-400">{t.usernameLabel}</label>
            <input
              id="admin-username"
              required
              dir="ltr"
              type="text"
              autoComplete="username"
              value={loginUsername}
              onChange={(e) => {
                setLoginUsername(e.target.value);
                if (loginError) setLoginError('');
              }}
              placeholder={t.usernamePlaceholder}
              className="w-full p-3 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-sm placeholder:text-neutral-600"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="admin-password" className="block text-xs font-bold text-neutral-400">{t.passwordLabel}</label>
            <input
              id="admin-password"
              required
              dir="ltr"
              type="password"
              autoComplete="current-password"
              value={loginPassword}
              onChange={(e) => {
                setLoginPassword(e.target.value);
                if (loginError) setLoginError('');
              }}
              placeholder={t.passwordLabel}
              className="w-full p-3 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-sm placeholder:text-neutral-600"
            />
          </div>
          <button
            type="submit"
            disabled={loginBusy}
            className="w-full py-3 rounded-xl bg-[#00E676] text-[#050505] font-extrabold text-sm disabled:opacity-40"
          >
            {loginBusy ? '...' : t.loginBtn}
          </button>
        </form>
      </main>
    );
  }

  const handleToggleBarber = async (barber) => {
    if (!onToggleBarber || togglingBarberId === barber.id) return;
    setTogglingBarberId(barber.id);
    try {
      await onToggleBarber(barber);
    } finally {
      setTogglingBarberId(null);
    }
  };

  const tabs = [
    { id: 'overview', label: t.adminOverview, icon: Store },
    { id: 'appointments', label: `${t.adminAppointments} (${reservations.length})`, icon: Calendar },
    { id: 'services', label: t.adminServices, icon: Sparkles },
    { id: 'staff', label: `${t.adminStaff} (${onBarbersCount}/${staff.length})`, icon: Users },
    { id: 'inventory', label: t.adminInventory, icon: Package },
    { id: 'banners', label: t.adminBanners, icon: Megaphone },
    ...(isOwner ? [{ id: 'settings', label: t.adminSettings, icon: UserPlus }] : [])
  ];

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await validateAndCompressImage(file);
      setBarberForm((prev) => ({ ...prev, photo: dataUrl }));
      notify('Photo compressée et prête.');
    } catch {
      notify('Image invalide ou trop lourde (max 4 Mo, JPG/PNG/WebP).', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleBannerImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await validateAndCompressImage(file, 720, 0.8, 450000);
      setBannerForm((prev) => ({ ...prev, image: dataUrl }));
      notify('Image offre/pack compressée et prête.');
    } catch {
      notify('Image invalide ou trop lourde (max 4 Mo, JPG/PNG/WebP).', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 py-6 pb-20 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-[#0B0B0D] border border-white/10">
        <div>
          <div className="font-display text-lg font-extrabold flex flex-wrap items-center gap-2">
            <span>{activeAdmin.name}</span>
            {activeAdmin.username && (
              <span className="font-mono text-xs text-neutral-400">@{activeAdmin.username}</span>
            )}
            <span className="px-2 py-0.5 rounded-lg bg-[#00E676]/15 border border-[#00E676]/40 text-[#00E676] text-[11px] font-extrabold uppercase">
              {activeAdmin.role}
            </span>
          </div>
          <div className="text-[11px] text-neutral-400">
            {t.liveModeBanner}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleSound?.()}
            aria-label={soundEnabled ? 'Couper le son' : 'Activer le son'}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
              soundEnabled
                ? 'bg-white/5 border-white/15 text-neutral-200 hover:border-white/30'
                : 'bg-white/5 border-white/10 text-neutral-500'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#00E676]" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundEnabled ? 'Son ON' : 'Muet'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPushPanel((p) => !p)}
            aria-expanded={showPushPanel}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
              notifPermission === 'granted'
                ? 'bg-[#00E676]/15 border-[#00E676]/40 text-[#00E676]'
                : 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:border-amber-400'
            }`}
          >
            {notifPermission === 'granted' ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
            <span>{notifPermission === 'granted' ? 'Alertes ON' : 'Alertes Tél'}</span>
            {isOwner && pushSubscriptions.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-black/40 text-[10px]">
                {pushSubscriptions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-bold"
          >
            <LogOut className="w-3.5 h-3.5" /> {t.logout}
          </button>
        </div>
      </div>

      {!showPushPanel &&
        !dismissedPushPrompt &&
        ((isIosDevice() && !isStandalonePwa()) ||
          notifPermission === 'default' ||
          (isOwner && VAPID_PUBLIC_KEY && notifPermission === 'granted' && !devicePushSubscribed)) && (
          <div className="p-4 rounded-2xl bg-emerald-500/10 border border-[#00E676]/55 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-xl bg-[#00E676]/20 text-[#00E676] flex items-center justify-center shrink-0 mt-0.5">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="font-display text-sm font-extrabold text-white">
                  {isIosDevice() && !isStandalonePwa()
                    ? 'Activez les notifications sur cet iPhone'
                    : 'Activer les alertes automatiques Nouveau RDV'}
                </div>
                <p className="text-[11px] text-neutral-300 leading-relaxed">
                  {isIosDevice() && !isStandalonePwa()
                    ? '1. Touchez Partager (↑) en bas de Safari → « Sur l’écran d’accueil » • 2. Ouvrez l’icône H BARBER Admin → 3. Touchez Activer une seule fois.'
                    : 'Autorisez une seule fois : ensuite, votre téléphone sonne et affiche automatiquement chaque nouveau rendez-vous.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!(isIosDevice() && !isStandalonePwa()) && (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={async () => {
                    if (!onEnablePhoneNotifications || pushBusy) return;
                    setPushBusy(true);
                    try {
                      await onEnablePhoneNotifications();
                    } finally {
                      setPushBusy(false);
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-50 touch-manipulation"
                >
                  {pushBusy ? 'Activation...' : 'Activer maintenant'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDismissedPushPrompt(true);
                  try {
                    window.sessionStorage?.setItem('hb_push_prompt_dismissed', '1');
                  } catch {
                    // Ignore storage failures
                  }
                }}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-neutral-300"
              >
                Plus tard
              </button>
            </div>
          </div>
        )}

      {showPushPanel && (
        <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/35 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-display text-sm font-extrabold flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#00E676]" />
                Notifications Nouveau RDV (Téléphone Propriétaire)
              </div>
              <p className="text-[11px] text-neutral-400 mt-0.5">
                Recevez une alerte sonore et une notification sur votre téléphone dès qu’un client confirme un rendez-vous.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPushPanel(false)}
              aria-label="Fermer panneau alertes"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-neutral-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {isIosDevice() && !isStandalonePwa() && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs leading-relaxed">
              <strong>Sur iPhone / iPad :</strong> ouvrez <span className="font-mono">/admin</span> dans Safari, touchez <strong>Partager</strong> puis <strong>« Sur l’écran d’accueil »</strong>, ouvrez l’icône <strong>H BARBER Admin</strong>, et activez les notifications ici.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pushBusy}
              onClick={async () => {
                if (!onEnablePhoneNotifications || pushBusy) return;
                setPushBusy(true);
                try {
                  await onEnablePhoneNotifications();
                } finally {
                  setPushBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-50"
            >
              <BellRing className="w-4 h-4" />
              {pushBusy
                ? 'Activation...'
                : devicePushSubscribed
                ? 'Appareil activé • Synchroniser'
                : 'Activer sur ce téléphone'}
            </button>
            <button
              type="button"
              disabled={pushBusy}
              onClick={async () => {
                if (!onTestPhoneNotification || pushBusy) return;
                setPushBusy(true);
                try {
                  await onTestPhoneNotification();
                } finally {
                  setPushBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold disabled:opacity-50"
            >
              Tester l’alerte
            </button>
          </div>

          <div className="text-[11px] text-neutral-400 space-y-1">
            <div>
              Permission navigateur :{' '}
              <span className={notifPermission === 'granted' ? 'text-[#00E676] font-bold' : 'text-amber-300 font-bold'}>
                {notifPermission === 'granted'
                  ? 'Autorisée'
                  : notifPermission === 'denied'
                  ? 'Bloquée (réactivez dans les réglages du navigateur)'
                  : notifPermission === 'unsupported'
                  ? 'Non supportée sur ce navigateur'
                  : 'En attente d’activation'}
              </span>
              {' • '}
              Push arrière-plan (écran verrouillé) :{' '}
              <span className={devicePushSubscribed ? 'text-[#00E676] font-bold' : 'text-neutral-300 font-bold'}>
                {devicePushSubscribed
                  ? 'Actif'
                  : VAPID_PUBLIC_KEY
                  ? 'Non abonné sur cet appareil'
                  : 'Mode direct (ajoutez VAPID sur Vercel pour écran verrouillé)'}
              </span>
            </div>
          </div>

          {isOwner && pushSubscriptions.length > 0 && (
            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <div className="text-[11px] font-bold text-neutral-400">
                Téléphones enregistrés ({pushSubscriptions.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {pushSubscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="px-3 py-2 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">{sub.deviceLabel}</div>
                      <div className="text-[10px] text-neutral-500">
                        {new Date(sub.updatedAt || sub.createdAt || Date.now()).toLocaleDateString(t.locale)}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Retirer ${sub.deviceLabel}`}
                      onClick={() => onRemovePushSubscription?.(sub.id)}
                      className="p-1.5 rounded-lg bg-red-500/10 text-red-300 hover:bg-red-500/20 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {liveAlerts.length > 0 && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-[#00E676] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-display text-sm font-extrabold text-[#00E676] flex items-center gap-2">
              <BellRing className="w-4 h-4 animate-pulse" />
              Nouveaux Rendez-vous reçus ({liveAlerts.length})
            </div>
            <button
              type="button"
              onClick={() => onClearAlerts?.()}
              className="text-[11px] font-bold text-neutral-300 hover:text-white"
            >
              Tout masquer
            </button>
          </div>
          <div className="space-y-2">
            {liveAlerts.map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-xl bg-black/70 border border-[#00E676]/35 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-extrabold flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[#00E676]">{item.id}</span>
                    <span>{item.clientName}</span>
                    <span className="text-[#00E676]">{formatPrice(item.totalPrice || 0, t.locale)} DZD</span>
                  </div>
                  <div className="text-[11px] text-neutral-300">
                    {item.dateId} • {item.time} • {item.barberName}
                    {Array.isArray(item.serviceNames) && item.serviceNames.length > 0
                      ? ` • ${item.serviceNames.join(', ')}`
                      : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.clientPhone && (
                    <a
                      href={`tel:${item.clientPhone}`}
                      dir="ltr"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 text-[11px] font-bold"
                    >
                      <Phone className="w-3 h-3 text-[#00E676]" />
                      {formatLocalPhoneDisplay(item.clientPhone)}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setAdminTab('appointments')}
                    className="px-2.5 py-1.5 rounded-lg bg-[#00E676] text-[#050505] text-[11px] font-extrabold"
                  >
                    Voir RDV
                  </button>
                  <button
                    type="button"
                    aria-label="Fermer alerte"
                    onClick={() => onDismissAlert?.(item.id)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-neutral-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = adminTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAdminTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                  : 'bg-[#0B0B0D] border-white/10 text-neutral-300 hover:border-white/25'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {tab.label}
            </button>
          );
        })}
      </div>

      {adminTab === 'overview' && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/25 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-display text-sm font-extrabold flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#00E676]" />
                  Présence Équipe (1 tap ON / OFF)
                </div>
                <p className="text-[11px] text-neutral-400">
                  Appuyez sur un barbier pour l’activer ou le masquer instantanément sur le site client.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#00E676]/15 border border-[#00E676]/35 text-[#00E676] text-xs font-extrabold">
                {onBarbersCount} / {staff.length} ON
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {staff.map((b) => {
                const isOn = b.active !== false;
                const busy = togglingBarberId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="switch"
                    aria-checked={isOn}
                    aria-label={`Basculer ${b.name} ${isOn ? 'OFF' : 'ON'}`}
                    disabled={busy}
                    onClick={() => handleToggleBarber(b)}
                    className={`min-h-[54px] px-3 py-2.5 rounded-2xl border flex items-center justify-between gap-2 text-start transition-all touch-manipulation active:scale-[0.98] disabled:opacity-50 ${
                      isOn
                        ? 'bg-[#00E676]/10 border-[#00E676]/45 text-white'
                        : 'bg-black/40 border-white/10 text-neutral-500'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: isOn ? b.color || '#00E676' : '#525252' }}
                      />
                      <span className="text-xs font-extrabold truncate">{b.name}</span>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        isOn
                          ? 'bg-[#00E676] text-[#050505]'
                          : 'bg-white/10 text-neutral-400'
                      }`}
                    >
                      {isOn ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30">
              <div className="text-[11px] text-neutral-400">Encaissements Jour</div>
              <div className="font-display text-xl font-extrabold text-[#00E676] mt-1">
                {formatPrice(metrics.todayRevenue, t.locale)} DZD
              </div>
              <div className="text-[10px] text-neutral-500 mt-0.5">Total cumulé: {formatPrice(metrics.totalRevenue, t.locale)} DZD</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10">
              <div className="text-[11px] text-neutral-400">Impayés Actifs ({metrics.unpaidCount})</div>
              <div className="font-display text-xl font-extrabold text-orange-300 mt-1">
                {formatPrice(metrics.pendingAmount, t.locale)} DZD
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10">
              <div className="text-[11px] text-neutral-400">RDV Aujourd’hui</div>
              <div className="font-display text-xl font-extrabold mt-1">{metrics.todayBookings}</div>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10">
              <div className="text-[11px] text-neutral-400">Alertes Stock (≤ 2)</div>
              <div className={`font-display text-xl font-extrabold mt-1 ${metrics.lowStockCount > 0 ? 'text-red-300' : 'text-[#00E676]'}`}>
                {metrics.lowStockCount}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-3">
            <h2 className="font-display text-base font-extrabold">Répartition & Commissions Équipe</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="text-neutral-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 text-start">Barbier</th>
                    <th className="py-2 text-end">RDV</th>
                    <th className="py-2 text-end">Payés</th>
                    <th className="py-2 text-end">Part Barbier</th>
                    <th className="py-2 text-end">Part Salon</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {barberReport.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 font-bold">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: row.color || '#00E676' }} />
                          <span>{row.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 text-end">{row.count}</td>
                      <td className="py-2.5 text-end">{row.paidCount}</td>
                      <td className="py-2.5 text-end text-emerald-300 font-bold">{formatPrice(row.barberShare, t.locale)} DZD</td>
                      <td className="py-2.5 text-end text-[#00E676] font-extrabold">{formatPrice(row.salonShare, t.locale)} DZD</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-3">
            <h2 className="font-display text-base font-extrabold">Dernières Transactions ({transactions.length})</h2>
            {transactions.length === 0 ? (
              <p className="text-xs text-neutral-500">Aucun encaissement enregistré pour le moment.</p>
            ) : (
              <div className="space-y-2">
                {transactions.slice(0, 12).map((tx) => (
                  <div key={tx.id} className="p-3 rounded-xl bg-black/60 border border-white/10 flex flex-wrap justify-between items-center gap-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#00E676]">{tx.id}</span>
                      <span className="text-neutral-400"> • {tx.businessDate} • {tx.cashierName || 'Staff'}</span>
                      {tx.soldProducts?.length > 0 && (
                        <div className="text-[11px] text-neutral-400">
                          Articles: {tx.soldProducts.map((p) => `${p.name} ×${p.qty}`).join(', ')}
                        </div>
                      )}
                    </div>
                    <span className="font-display font-extrabold text-[#00E676]">{formatPrice(tx.totalPaid, t.locale)} DZD</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {adminTab === 'appointments' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-neutral-400 absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={resSearch}
                onChange={(e) => setResSearch(e.target.value)}
                placeholder="Rechercher ticket, nom, téléphone, barbier..."
                className="w-full ps-9 pe-3 py-2.5 rounded-xl bg-[#0B0B0D] border border-white/15 text-xs outline-none focus:border-[#00E676]"
              />
            </div>
            <select
              value={resDateFilter}
              onChange={(e) => setResDateFilter(e.target.value)}
              aria-label="Filtrer par date"
              className="px-3 py-2 rounded-xl bg-[#0B0B0D] border border-white/15 text-xs font-bold"
            >
              <option value="ALL">Toutes dates</option>
              <option value="TODAY">Aujourd’hui</option>
            </select>
            <select
              value={resStatusFilter}
              onChange={(e) => setResStatusFilter(e.target.value)}
              aria-label="Filtrer par statut"
              className="px-3 py-2 rounded-xl bg-[#0B0B0D] border border-white/15 text-xs font-bold"
            >
              <option value="ALL">Tous statuts</option>
              <option value="UNPAID">Non payés</option>
              <option value="confirmed">Confirmés</option>
              <option value="arrived">Arrivés</option>
              <option value="completed">Terminés</option>
              <option value="no_show">Absents</option>
              <option value="cancelled">Annulés</option>
            </select>
          </div>

          {filteredReservations.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0B0B0D] border border-white/10 text-center text-xs text-neutral-400">
              Aucun rendez-vous correspondant.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReservations.map((r) => {
                const isLocked = r.status === 'cancelled' || r.status === 'no_show';
                const canPay = !isLocked && r.paymentStatus !== 'paid';
                return (
                  <div key={r.id} className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-3">
                    <div className="flex flex-wrap justify-between items-start gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-extrabold text-[#00E676]">{r.id}</span>
                          <StatusBadge status={r.status} t={t} />
                          <PaymentBadge paymentStatus={r.paymentStatus} t={t} />
                        </div>
                        <div className="text-sm font-bold">
                          {r.clientName} — {r.dateLabel || r.dateId} à {r.time} ({r.barberName})
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-400">
                          {r.clientPhone && (
                            <a href={`tel:${r.clientPhone}`} dir="ltr" className="inline-flex items-center gap-1 hover:text-[#00E676]">
                              <Phone className="w-3 h-3" /> {r.clientPhone}
                            </a>
                          )}
                          <span>{(r.serviceNames || []).join(' + ')} ({r.totalDuration || 30} min)</span>
                        </div>
                        {r.requestedProducts?.length > 0 && (
                          <div className="text-[11px] text-emerald-300/80">
                            Lounge demandé: {r.requestedProducts.map((p) => `${p.name} ×${p.qty}`).join(', ')}
                          </div>
                        )}
                      </div>
                      <div className="text-end">
                        <div className="font-display text-lg font-extrabold text-[#00E676]">
                          {formatPrice(r.paidAmount ?? r.totalPrice, t.locale)} DZD
                        </div>
                      </div>
                    </div>

                    {!isLocked && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                        {r.status === 'confirmed' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(r, 'arrived')}
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold"
                          >
                            Arrivé
                          </button>
                        )}
                        {(r.status === 'confirmed' || r.status === 'arrived') && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(r, 'completed')}
                            className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold"
                          >
                            Terminé
                          </button>
                        )}
                        {r.paymentStatus !== 'paid' && r.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(r, 'no_show')}
                            className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 text-neutral-300 text-xs font-bold"
                          >
                            Absent
                          </button>
                        )}
                        {r.paymentStatus !== 'paid' && (
                          confirmCancelId === r.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  await onCancelReservation(r);
                                  setConfirmCancelId(null);
                                }}
                                className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-extrabold"
                              >
                                Confirmer annulation
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmCancelId(null)}
                                className="px-2.5 py-1.5 rounded-xl bg-white/10 text-xs font-bold"
                              >
                                Non
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(r.id)}
                              className="px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold"
                            >
                              Annuler
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          disabled={!canPay}
                          onClick={() => setCheckoutTargetId(r.id)}
                          className="ms-auto px-4 py-1.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-40"
                        >
                          {r.paymentStatus === 'paid' ? t.paidBadge : t.checkoutBtn}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {adminTab === 'services' && (
        <div className="space-y-5">
          {isOwner && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onSaveService(srvForm);
                setSrvForm(EMPTY_SERVICE);
              }}
              className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30 space-y-3"
            >
              <div className="font-display text-sm font-extrabold">
                {srvForm.id ? 'Modifier prestation' : 'Nouvelle prestation'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input required value={srvForm.name} onChange={(e) => setSrvForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nom FR" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input value={srvForm.nameAr} onChange={(e) => setSrvForm((p) => ({ ...p, nameAr: e.target.value }))} placeholder="Nom AR" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input value={srvForm.nameEn} onChange={(e) => setSrvForm((p) => ({ ...p, nameEn: e.target.value }))} placeholder="Nom EN" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required value={srvForm.category} onChange={(e) => setSrvForm((p) => ({ ...p, category: e.target.value }))} placeholder="Catégorie" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required type="number" min={15} max={360} step={15} value={srvForm.duration} onChange={(e) => setSrvForm((p) => ({ ...p, duration: Number(e.target.value) }))} placeholder="Durée (min)" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required type="number" min={0} value={srvForm.price} onChange={(e) => setSrvForm((p) => ({ ...p, price: Number(e.target.value) }))} placeholder="Prix (DZD)" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required type="number" min={0} max={100} step={0.1} value={srvForm.commRate} onChange={(e) => setSrvForm((p) => ({ ...p, commRate: Number(e.target.value) }))} placeholder="Commission %" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <label className="flex items-center gap-2 text-xs font-bold px-2">
                  <input type="checkbox" checked={srvForm.active !== false} onChange={(e) => setSrvForm((p) => ({ ...p, active: e.target.checked }))} className="accent-[#00E676]" />
                  Actif
                </label>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold">
                  {srvForm.id ? 'Mettre à jour' : 'Ajouter'}
                </button>
                {srvForm.id && (
                  <button type="button" onClick={() => setSrvForm(EMPTY_SERVICE)} className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold">
                    Annuler
                  </button>
                )}
              </div>
            </form>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {services.map((s) => (
              <div key={s.id} className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 flex justify-between items-center gap-3">
                <div>
                  <div className="text-sm font-bold flex items-center gap-2">
                    {s.name}
                    {s.active === false && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/20 text-red-300">Inactif</span>}
                  </div>
                  <div className="text-xs text-neutral-400">
                    {s.category} • {s.duration} min • {s.commRate}% barbier
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold text-[#00E676]">{formatPrice(s.price, t.locale)} DZD</span>
                  {isOwner && (
                    <>
                      <button type="button" aria-label={`Modifier ${s.name}`} onClick={() => setSrvForm(s)} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15">
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" aria-label={`Supprimer ${s.name}`} onClick={() => onDeleteService(s.id)} className="p-1.5 rounded-lg bg-red-500/10 text-red-300 hover:bg-red-500/20">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {adminTab === 'staff' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-2xl bg-[#0B0B0D] border border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display text-sm font-extrabold">Disponibilité des barbiers (ON / OFF)</div>
              <p className="text-[11px] text-neutral-400">
                Basculez chaque barbier en <span className="text-[#00E676] font-bold">ON</span> ou <span className="text-neutral-300 font-bold">OFF</span>. Seuls les barbiers en <span className="text-[#00E676] font-bold">ON</span> s’affichent sur le site de réservation.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-full bg-[#00E676]/15 border border-[#00E676]/35 text-[#00E676] text-xs font-extrabold">
                {onBarbersCount} / {staff.length} ON
              </span>
              {isOwner && !showBarberForm && !barberForm.id && (
                <button
                  type="button"
                  onClick={() => {
                    setBarberForm(EMPTY_STAFF);
                    setShowBarberForm(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5 text-[#00E676]" /> Ajouter
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {staff.map((b) => {
              const isOn = b.active !== false;
              const busy = togglingBarberId === b.id;
              return (
                <div
                  key={b.id}
                  className={`p-3.5 sm:p-4 rounded-2xl bg-[#0B0B0D] border flex items-center justify-between gap-3 transition-opacity ${
                    isOn ? 'border-emerald-500/25' : 'border-white/5 opacity-70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BarberAvatar photo={b.photo} name={b.name} color={b.color} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: b.color }} />
                        <span className="truncate">{b.name}</span>
                      </div>
                      <div className={`text-[11px] font-bold ${isOn ? 'text-[#00E676]' : 'text-neutral-500'}`}>
                        {isOn ? 'ON • Visible clients' : 'OFF • Masqué'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isOn}
                      aria-label={`Disponibilité ${b.name}`}
                      disabled={busy}
                      onClick={() => handleToggleBarber(b)}
                      className={`min-h-[42px] min-w-[78px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-full border text-xs font-extrabold transition-all touch-manipulation active:scale-[0.97] disabled:opacity-50 ${
                        isOn
                          ? 'bg-[#00E676]/15 border-[#00E676]/45 text-[#00E676]'
                          : 'bg-white/5 border-white/15 text-neutral-400'
                      }`}
                    >
                      <span className={`relative w-8 h-4 rounded-full transition-colors ${isOn ? 'bg-[#00E676]' : 'bg-neutral-700'}`}>
                        <span
                          className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-[#050505] transition-transform ${
                            isOn ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                      <span className="w-6 text-center">{isOn ? 'ON' : 'OFF'}</span>
                    </button>
                    {isOwner && (
                      <div className="flex gap-1">
                        <button
                          type="button"
                          aria-label={`Modifier ${b.name}`}
                          onClick={() => {
                            setBarberForm(b);
                            setShowBarberForm(true);
                          }}
                          className="p-2 rounded-lg bg-white/5 hover:bg-white/15"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Supprimer ${b.name}`}
                          onClick={() => onDeleteBarber(b.id)}
                          className="p-2 rounded-lg bg-red-500/10 text-red-300 hover:bg-red-500/20"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {isOwner && (showBarberForm || Boolean(barberForm.id)) && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onSaveBarber(barberForm);
                setBarberForm(EMPTY_STAFF);
                setShowBarberForm(false);
              }}
              className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30 space-y-3"
            >
              <div className="font-display text-sm font-extrabold">
                {barberForm.id ? 'Modifier barbier' : 'Ajouter un barbier'}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <BarberAvatar photo={barberForm.photo} name={barberForm.name || 'B'} color={barberForm.color} />
                <div className="flex-1 min-w-[200px] space-y-2.5">
                  <input required value={barberForm.name} onChange={(e) => setBarberForm((p) => ({ ...p, name: e.target.value }))} placeholder="Prénom du barbier" className="w-full p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ECHO_PALETTE.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Couleur ${c}`}
                        onClick={() => setBarberForm((p) => ({ ...p, color: c }))}
                        className={`w-6 h-6 rounded-full border-2 ${barberForm.color === c ? 'border-white scale-110' : 'border-transparent'}`}
                        style={{ background: c }}
                      />
                    ))}
                    <label className="inline-flex items-center gap-1.5 ms-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/15 text-[11px] font-bold text-neutral-300 cursor-pointer">
                      <input
                        type="color"
                        aria-label="Couleur personnalisée"
                        value={barberForm.color || '#00E676'}
                        onChange={(e) => setBarberForm((p) => ({ ...p, color: e.target.value.toUpperCase() }))}
                        className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                      />
                      Couleur
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 hover:border-[#00E676]/50 text-xs font-bold cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-[#00E676]" />
                      {barberForm.photo ? 'Changer la photo' : 'Ajouter une photo (optionnel)'}
                      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handlePhotoUpload} className="hidden" />
                    </label>
                    {barberForm.photo && (
                      <button type="button" onClick={() => setBarberForm((p) => ({ ...p, photo: '' }))} className="px-2.5 py-1.5 rounded-xl bg-red-500/15 text-red-300 text-xs font-bold">
                        Retirer photo
                      </button>
                    )}
                    <label className="flex items-center gap-2 text-xs font-bold">
                      <input type="checkbox" checked={barberForm.active !== false} onChange={(e) => setBarberForm((p) => ({ ...p, active: e.target.checked }))} className="accent-[#00E676]" />
                      Disponible (ON sur le site)
                    </label>
                  </div>
                  {!barberForm.photo && (
                    <p className="text-[11px] text-neutral-400">
                      Sans photo, l’avatar client conserve exactement la couleur sélectionnée ci-dessus.
                    </p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold">
                  {barberForm.id ? 'Mettre à jour' : 'Ajouter'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBarberForm(EMPTY_STAFF);
                    setShowBarberForm(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold"
                >
                  Annuler
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {adminTab === 'inventory' && (
        <div className="space-y-5">
          {isOwner && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onSaveProduct(prodForm);
                setProdForm(EMPTY_PRODUCT);
              }}
              className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30 space-y-3"
            >
              <div className="font-display text-sm font-extrabold">
                {prodForm.id ? 'Modifier article' : 'Nouvel article / boisson'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <input required value={prodForm.name} onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nom" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <select value={prodForm.category} onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))} className="p-2.5 rounded-xl bg-black border border-white/15 text-xs">
                  <option value="Soins">Soins</option>
                  <option value="Boissons">Boissons</option>
                </select>
                <input required type="number" min={0} value={prodForm.price} onChange={(e) => setProdForm((p) => ({ ...p, price: Number(e.target.value) }))} placeholder="Prix (DZD)" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required type="number" min={0} max={100000} value={prodForm.stock} onChange={(e) => setProdForm((p) => ({ ...p, stock: Number(e.target.value) }))} placeholder="Stock" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold">
                  {prodForm.id ? 'Mettre à jour' : 'Ajouter'}
                </button>
                {prodForm.id && (
                  <button type="button" onClick={() => setProdForm(EMPTY_PRODUCT)} className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold">
                    Annuler
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="flex gap-2">
            {['ALL', 'Soins', 'Boissons'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setInvFilter(c)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${
                  invFilter === c ? 'bg-[#00E676] text-[#050505] border-[#00E676]' : 'bg-[#0B0B0D] border-white/10 text-neutral-300'
                }`}
              >
                {c === 'ALL' ? 'Tous' : c}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {products
              .filter((p) => invFilter === 'ALL' || p.category === invFilter)
              .map((p) => (
                <div key={p.id} className="p-3.5 rounded-2xl bg-[#0B0B0D] border border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold">{p.name}</div>
                    <div className="text-xs text-neutral-400">
                      {p.category} • <span className="text-[#00E676] font-bold">{formatPrice(p.price, t.locale)} DZD</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={p.stock <= 0} onClick={() => onAdjustStock(p, -1)} className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center disabled:opacity-30">
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className={`w-8 text-center text-xs font-extrabold ${p.stock <= 0 ? 'text-red-400' : p.stock <= 2 ? 'text-amber-300' : 'text-white'}`}>
                      {p.stock}
                    </span>
                    <button type="button" onClick={() => onAdjustStock(p, 1)} className="w-7 h-7 rounded-lg bg-[#00E676] text-[#050505] flex items-center justify-center">
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    {isOwner && (
                      <>
                        <button type="button" aria-label={`Modifier ${p.name}`} onClick={() => setProdForm(p)} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" aria-label={`Supprimer ${p.name}`} onClick={() => onDeleteProduct(p.id)} className="p-1.5 rounded-lg bg-red-500/10 text-red-300">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {adminTab === 'banners' && (
        <div className="space-y-5">
          {isOwner && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!bannerForm.serviceIds.length) { notify('Sélectionnez au moins 1 prestation.', 'error'); return; }
                const orig = bannerForm.serviceIds.reduce((s, sid) => s + Number(services.find((x) => x.id === sid)?.price || 0), 0);
                await onSaveBanner({ ...bannerForm, originalPrice: orig });
                setBannerForm(EMPTY_BANNER);
              }}
              className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30 space-y-3"
            >
              <div className="font-display text-sm font-extrabold">
                {bannerForm.id ? 'Modifier offre' : 'Nouvelle offre / pack'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input required value={bannerForm.badge} onChange={(e) => setBannerForm((p) => ({ ...p, badge: e.target.value }))} placeholder="Badge FR" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required value={bannerForm.title} onChange={(e) => setBannerForm((p) => ({ ...p, title: e.target.value }))} placeholder="Titre FR" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required value={bannerForm.subtitle} onChange={(e) => setBannerForm((p) => ({ ...p, subtitle: e.target.value }))} placeholder="Sous-titre FR" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input value={bannerForm.titleAr} onChange={(e) => setBannerForm((p) => ({ ...p, titleAr: e.target.value }))} placeholder="Titre AR" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input value={bannerForm.titleEn} onChange={(e) => setBannerForm((p) => ({ ...p, titleEn: e.target.value }))} placeholder="Titre EN" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
                <input required type="number" min={0} value={bannerForm.price} onChange={(e) => setBannerForm((p) => ({ ...p, price: Number(e.target.value) }))} placeholder="Prix Pack (DZD)" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {bannerForm.image && (
                  <img
                    src={bannerForm.image}
                    alt={bannerForm.title || 'Aperçu pack'}
                    className="w-28 h-16 rounded-xl object-cover border border-white/15 shrink-0"
                  />
                )}
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/15 hover:border-[#00E676]/50 text-xs font-bold cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-[#00E676]" />
                  {bannerForm.image ? 'Changer image du pack' : 'Ajouter image du pack (optionnel)'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleBannerImageUpload} className="hidden" />
                </label>
                {bannerForm.image && (
                  <button type="button" onClick={() => setBannerForm((p) => ({ ...p, image: '' }))} className="px-2.5 py-1.5 rounded-xl bg-red-500/15 text-red-300 text-xs font-bold">
                    Retirer image
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {services.filter((s) => s.active !== false).map((s) => {
                  const picked = bannerForm.serviceIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        setBannerForm((p) => ({
                          ...p,
                          serviceIds: picked ? p.serviceIds.filter((i) => i !== s.id) : [...p.serviceIds, s.id]
                        }))
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                        picked ? 'bg-[#00E676] text-[#050505] border-[#00E676]' : 'bg-black border-white/15 text-neutral-300'
                      }`}
                    >
                      {s.name} ({s.price})
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold">
                  {bannerForm.id ? 'Mettre à jour' : 'Ajouter'}
                </button>
                {bannerForm.id && (
                  <button type="button" onClick={() => setBannerForm(EMPTY_BANNER)} className="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold">
                    Annuler
                  </button>
                )}
              </div>
            </form>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {banners.map((ad) => (
              <div key={ad.id} className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 flex justify-between items-start gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {ad.image && (
                    <img
                      src={ad.image}
                      alt={ad.title}
                      className="w-16 h-16 rounded-xl object-cover border border-white/10 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold text-[#00E676]">{ad.badge}</div>
                    <div className="text-sm font-bold truncate">{ad.title}</div>
                    <div className="text-xs text-neutral-400">{ad.subtitle}</div>
                    <div className="text-xs font-extrabold text-[#00E676] mt-1">{formatPrice(ad.price, t.locale)} DZD</div>
                  </div>
                </div>
                {isOwner && (
                  <div className="flex gap-1.5">
                    <button type="button" aria-label={`Modifier ${ad.title}`} onClick={() => setBannerForm(ad)} className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" aria-label={`Supprimer ${ad.title}`} onClick={() => onDeleteBanner(ad.id)} className="p-1.5 rounded-lg bg-red-500/10 text-red-300">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {adminTab === 'settings' && isOwner && (
        <div className="space-y-6">
          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#00E676]" /> Mon Compte Admin
              </h2>
              {activeAdmin?.username && (
                <span className="font-mono text-xs text-[#00E676]">@{activeAdmin.username}</span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setUsernameBusy(true);
                  setUsernameError('');
                  try {
                    const res = await onChangeOwnUsername(usernameForm);
                    if (res?.ok) {
                      setUsernameForm({ newUsername: res.username, currentPassword: '' });
                    } else if (res?.error) {
                      setUsernameError(res.error);
                    }
                  } finally {
                    setUsernameBusy(false);
                  }
                }}
                className="p-3.5 rounded-xl bg-black/60 border border-white/10 space-y-2.5"
              >
                <div className="text-xs font-extrabold text-white">Changer le nom d’utilisateur</div>
                {usernameError && (
                  <p className="text-[11px] text-red-400 font-medium">{usernameError}</p>
                )}
                <input
                  required
                  dir="ltr"
                  type="text"
                  minLength={3}
                  maxLength={32}
                  value={usernameForm.newUsername}
                  onChange={(e) => {
                    setUsernameForm((p) => ({
                      ...p,
                      newUsername: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '')
                    }));
                    if (usernameError) setUsernameError('');
                  }}
                  placeholder="Nouveau nom d’utilisateur"
                  className="w-full p-2.5 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-xs"
                />
                <input
                  required
                  dir="ltr"
                  type="password"
                  value={usernameForm.currentPassword}
                  onChange={(e) => {
                    setUsernameForm((p) => ({ ...p, currentPassword: e.target.value }));
                    if (usernameError) setUsernameError('');
                  }}
                  placeholder="Mot de passe actuel"
                  className="w-full p-2.5 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-xs"
                />
                <button
                  type="submit"
                  disabled={usernameBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" /> {usernameBusy ? '...' : 'Mettre à jour'}
                </button>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPasswordBusy(true);
                  setPasswordError('');
                  try {
                    const res = await onChangeOwnPassword(passwordForm);
                    if (res?.ok) {
                      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                    } else if (res?.error) {
                      setPasswordError(res.error);
                    }
                  } finally {
                    setPasswordBusy(false);
                  }
                }}
                className="p-3.5 rounded-xl bg-black/60 border border-white/10 space-y-2.5"
              >
                <div className="text-xs font-extrabold text-white">Changer le mot de passe</div>
                {passwordError && (
                  <p className="text-[11px] text-red-400 font-medium">{passwordError}</p>
                )}
                <input
                  required
                  dir="ltr"
                  type="password"
                  value={passwordForm.currentPassword}
                  onChange={(e) => {
                    setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }));
                    if (passwordError) setPasswordError('');
                  }}
                  placeholder="Mot de passe actuel"
                  className="w-full p-2.5 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-xs"
                />
                <input
                  required
                  dir="ltr"
                  type="password"
                  minLength={10}
                  value={passwordForm.newPassword}
                  onChange={(e) => {
                    setPasswordForm((p) => ({ ...p, newPassword: e.target.value }));
                    if (passwordError) setPasswordError('');
                  }}
                  placeholder="Nouveau mot de passe (10+ car.)"
                  className="w-full p-2.5 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-xs"
                />
                <input
                  required
                  dir="ltr"
                  type="password"
                  minLength={10}
                  value={passwordForm.confirmPassword}
                  onChange={(e) => {
                    setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }));
                    if (passwordError) setPasswordError('');
                  }}
                  placeholder="Confirmer le nouveau mot de passe"
                  className="w-full p-2.5 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-xs"
                />
                <button
                  type="submit"
                  disabled={passwordBusy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" /> {passwordBusy ? '...' : 'Changer le mot de passe'}
                </button>
              </form>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onSaveSettings(settingsForm);
            }}
            className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-3"
          >
            <h2 className="font-display text-base font-extrabold">Paramètres Publics du Salon</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input required value={settingsForm.salonName} onChange={(e) => setSettingsForm((p) => ({ ...p, salonName: e.target.value }))} placeholder="Nom du salon" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              <input value={settingsForm.location} onChange={(e) => setSettingsForm((p) => ({ ...p, location: e.target.value }))} placeholder="Sous-titre / Note" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              <input required dir="ltr" value={settingsForm.whatsapp} onChange={(e) => setSettingsForm((p) => ({ ...p, whatsapp: e.target.value }))} placeholder="020 06 83 46 / +213..." className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
            </div>
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold">
              <Check className="w-3.5 h-3.5" /> Enregistrer
            </button>
          </form>

          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-4">
            <h2 className="font-display text-base font-extrabold">Comptes Staff ({staffAccounts.length})</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAccountBusy(true);
                try {
                  await onManageStaffAccount({ action: 'create', ...newAccountForm });
                  setNewAccountForm({ name: '', username: '', password: '', role: 'cashier' });
                } finally {
                  setAccountBusy(false);
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input required value={newAccountForm.name} onChange={(e) => setNewAccountForm((p) => ({ ...p, name: e.target.value }))} placeholder="Nom complet" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              <input required type="text" dir="ltr" value={newAccountForm.username} onChange={(e) => setNewAccountForm((p) => ({ ...p, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') }))} placeholder="Nom d’utilisateur (ex: tamer)" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              <input required type="password" minLength={10} dir="ltr" value={newAccountForm.password} onChange={(e) => setNewAccountForm((p) => ({ ...p, password: e.target.value }))} placeholder="Mot de passe (10+ car.)" className="p-2.5 rounded-xl bg-black border border-white/15 text-xs" />
              <div className="flex gap-2">
                <select value={newAccountForm.role} onChange={(e) => setNewAccountForm((p) => ({ ...p, role: e.target.value }))} className="p-2.5 rounded-xl bg-black border border-white/15 text-xs flex-1">
                  <option value="cashier">Caissier</option>
                  <option value="owner">Owner</option>
                </select>
                <button type="submit" disabled={accountBusy} className="px-4 py-2 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-40">
                  Créer
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {staffAccounts.map((acc) => (
                <div key={acc.uid || acc.id} className="p-3 rounded-xl bg-black/60 border border-white/10 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <div className="font-bold">{acc.name} <span className="text-[#00E676] font-mono">@{acc.username || acc.email}</span></div>
                    <div className="text-[11px] text-neutral-400">Rôle: {acc.role} • {acc.active ? 'Actif' : 'Désactivé'}</div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onManageStaffAccount({ action: 'toggleActive', uid: acc.uid || acc.id, active: !acc.active })}
                      className="px-3 py-1 rounded-lg bg-white/10 font-bold"
                    >
                      {acc.active ? 'Désactiver' : 'Activer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onManageStaffAccount({ action: 'updateRole', uid: acc.uid || acc.id, role: acc.role === 'owner' ? 'cashier' : 'owner' })}
                      className="px-3 py-1 rounded-lg bg-emerald-500/15 text-[#00E676] font-bold"
                    >
                      Passer {acc.role === 'owner' ? 'Cashier' : 'Owner'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-2.5">
            <h2 className="font-display text-base font-extrabold">Journal d’Audit Sécurité ({auditLogs.length})</h2>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-neutral-500">Aucun événement enregistré.</p>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1.5 text-[11px]">
                {auditLogs.slice(0, 25).map((log, i) => (
                  <div key={log.id || i} className="p-2 rounded-lg bg-black/60 border border-white/5 flex justify-between gap-2">
                    <span>
                      <strong className="text-[#00E676]">{log.action}</strong> • {log.targetId} ({log.actorName})
                    </span>
                    <span className="text-neutral-500 shrink-0">
                      {new Date(log.createdAt || Date.now()).toLocaleString(t.locale)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <AdminCheckoutModal
        reservation={checkoutTarget}
        products={products}
        t={t}
        onClose={() => setCheckoutTargetId(null)}
        onConfirmCheckout={onCompletePaidCheckout}
      />
    </main>
  );
}
