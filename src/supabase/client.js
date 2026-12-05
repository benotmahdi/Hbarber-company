import { createClient } from '@supabase/supabase-js';
import {
  mapAuditLogFromDb,
  mapBannerFromDb,
  mapBannerToDb,
  mapProductFromDb,
  mapProductToDb,
  mapPushSubscriptionFromDb,
  mapReservationFromDb,
  mapServiceFromDb,
  mapServiceToDb,
  mapSettingsFromDb,
  mapSlotAvailabilityFromDb,
  mapStaffAccountFromDb,
  mapStaffFromDb,
  mapStaffToDb,
  mapTransactionFromDb
} from './mappers.js';

const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const FALLBACK_TENANT_ID = String(import.meta.env.VITE_TENANT_ID || 'hbarber').trim().toLowerCase();

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  /^https?:\/\//i.test(SUPABASE_URL) &&
  !SUPABASE_URL.includes('your-project')
);

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null;

function throwIfError(err, fallback = 'Erreur serveur.') {
  if (!err) return;
  throw new Error(err.message || fallback);
}

export async function resolveTenantIdFromHost() {
  if (!supabase || typeof window === 'undefined') return FALLBACK_TENANT_ID;
  try {
    const host = window.location.hostname.toLowerCase();
    const { data, error } = await supabase
      .from('hostnames')
      .select('tenant_id, active')
      .eq('hostname', host)
      .eq('active', true)
      .maybeSingle();
    if (!error && data?.tenant_id) {
      return String(data.tenant_id).toLowerCase();
    }
  } catch {
    // Fallback to VITE_TENANT_ID
  }
  return FALLBACK_TENANT_ID;
}

export async function resolveStaffLoginEmailRpc(tenantId, username) {
  if (!supabase || !username) return null;
  const { data, error } = await supabase.rpc('resolve_staff_login_email', {
    p_tenant_id: tenantId,
    p_username: username
  });
  if (error) {
    throw new Error(error.message || 'Identifiants invalides.');
  }
  return typeof data === 'string' && data ? data : null;
}

export async function fetchStaffProfile(uid, tenantId) {
  if (!supabase || !uid || !tenantId) return null;
  const { data, error } = await supabase
    .from('staff_accounts')
    .select('uid, tenant_id, username, email, name, role, active')
    .eq('uid', uid)
    .eq('tenant_id', tenantId)
    .maybeSingle();

  if (error || !data || data.active !== true || !['owner', 'cashier'].includes(data.role)) {
    return null;
  }

  return {
    uid: data.uid,
    username: data.username || String(data.email || '').split('@')[0],
    email: data.email || '',
    name: data.name || data.username || 'Staff',
    role: data.role,
    tenantId: data.tenant_id
  };
}

export async function loadPublicCatalogTable(tenantId, table, setters) {
  if (!supabase) return;
  if (table === 'public_settings') {
    const { data } = await supabase
      .from('public_settings')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', 'main')
      .maybeSingle();
    if (data) setters.onSettings?.(mapSettingsFromDb(data));
  } else if (table === 'services') {
    const { data } = await supabase
      .from('services')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true });
    if (data) setters.onServices?.(data.map(mapServiceFromDb));
  } else if (table === 'staff') {
    const { data } = await supabase
      .from('staff')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true });
    if (data) setters.onStaff?.(data.map(mapStaffFromDb));
  } else if (table === 'products') {
    const { data } = await supabase
      .from('products')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('id', { ascending: true });
    if (data) setters.onProducts?.(data.map(mapProductFromDb));
  } else if (table === 'banners') {
    const { data } = await supabase
      .from('banners')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('id', { ascending: true });
    if (data) setters.onBanners?.(data.map(mapBannerFromDb));
  } else if (table === 'slot_availability') {
    const { data } = await supabase
      .from('slot_availability')
      .select('*')
      .eq('tenant_id', tenantId);
    if (data) setters.onSlotAvailability?.(data.map(mapSlotAvailabilityFromDb));
  }
}

export function subscribePublicCatalog(tenantId, setters) {
  if (!supabase || !tenantId) return () => {};
  const tables = ['public_settings', 'services', 'staff', 'products', 'banners', 'slot_availability'];
  Promise.all(tables.map((t) => loadPublicCatalogTable(tenantId, t, setters)));

  const channel = supabase.channel(`public-${tenantId}`);
  tables.forEach((table) => {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `tenant_id=eq.${tenantId}` },
      () => {
        loadPublicCatalogTable(tenantId, table, setters);
      }
    );
  });
  channel.subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function loadStaffTable(tenantId, table, setters) {
  if (!supabase) return;
  if (table === 'reservations') {
    const { data } = await supabase
      .from('reservations')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (data) setters.onReservations?.(data.map(mapReservationFromDb));
  } else if (table === 'transactions') {
    const { data } = await supabase
      .from('transactions')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (data) setters.onTransactions?.(data.map(mapTransactionFromDb));
  } else if (table === 'staff_accounts') {
    const { data } = await supabase
      .from('staff_accounts')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false });
    if (data) setters.onStaffAccounts?.(data.map(mapStaffAccountFromDb));
  } else if (table === 'security_audit_logs') {
    const { data } = await supabase
      .from('security_audit_logs')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (data) setters.onAuditLogs?.(data.map(mapAuditLogFromDb));
  } else if (table === 'push_subscriptions') {
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('id, tenant_id, uid, role, endpoint, device_label, active, created_at, updated_at')
      .eq('tenant_id', tenantId)
      .order('updated_at', { ascending: false });
    if (!error && data) setters.onPushSubscriptions?.(data.map(mapPushSubscriptionFromDb));
  }
}

export function subscribeStaffData(tenantId, role, setters) {
  if (!supabase || !tenantId || !role) return () => {};
  const tables = ['reservations', 'transactions'];
  if (role === 'owner') {
    tables.push('staff_accounts', 'security_audit_logs', 'push_subscriptions');
  }
  Promise.all(tables.map((t) => loadStaffTable(tenantId, t, setters)));

  const channel = supabase.channel(`staff-${tenantId}-${role}`);
  tables.forEach((table) => {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `tenant_id=eq.${tenantId}` },
      (payload) => {
        if (table === 'reservations' && payload?.eventType === 'INSERT' && payload?.new) {
          setters.onNewReservation?.(mapReservationFromDb(payload.new));
        }
        loadStaffTable(tenantId, table, setters);
      }
    );
  });
  channel.subscribe();

  const syncReservations = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      loadStaffTable(tenantId, 'reservations', setters);
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', syncReservations);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', syncReservations);
  }
  const pollTimer = typeof setInterval !== 'undefined' ? setInterval(syncReservations, 20000) : null;

  return () => {
    if (pollTimer) clearInterval(pollTimer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', syncReservations);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', syncReservations);
    }
    supabase.removeChannel(channel);
  };
}

export async function createReservationRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('create_reservation', {
    p_tenant_id: tenantId,
    p_client_name: payload.clientName,
    p_client_phone: payload.clientPhone,
    p_date_id: payload.dateId,
    p_time: payload.time,
    p_barber_id: payload.barberId || 'ANY',
    p_service_ids: payload.serviceIds || [],
    p_banner_id: payload.bannerId || '',
    p_product_items: payload.productItems || []
  });
  throwIfError(error, 'Erreur lors de la réservation.');
  return data;
}

export async function lookupReservationRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('lookup_customer_reservation', {
    p_tenant_id: tenantId,
    p_ticket_code: payload.ticketCode || '',
    p_phone: payload.phone || ''
  });
  throwIfError(error, 'Aucun rendez-vous trouvé.');
  return data;
}

export async function cancelReservationRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('cancel_reservation', {
    p_tenant_id: tenantId,
    p_ticket_code: payload.ticketCode,
    p_phone: payload.phone || ''
  });
  throwIfError(error, 'Annulation impossible.');
  return data;
}

export async function rescheduleReservationRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('reschedule_reservation', {
    p_tenant_id: tenantId,
    p_ticket_code: payload.ticketCode,
    p_new_date_id: payload.newDateId,
    p_new_time: payload.newTime,
    p_new_barber_id: payload.newBarberId,
    p_phone: payload.phone || ''
  });
  throwIfError(error, 'Reprogrammation impossible.');
  return data;
}

export async function updateReservationStatusRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('update_reservation_status', {
    p_tenant_id: tenantId,
    p_reservation_id: payload.reservationId,
    p_status: payload.status
  });
  throwIfError(error, 'Erreur statut.');
  return data;
}

export async function completePaidCheckoutRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('complete_paid_checkout', {
    p_tenant_id: tenantId,
    p_reservation_id: payload.reservationId,
    p_sold_items: payload.soldItems || [],
    p_mark_completed: payload.markCompleted !== false
  });
  throwIfError(error, 'Erreur encaissement.');
  return data;
}

export async function adjustProductStockRpc(tenantId, productId, delta) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('adjust_product_stock', {
    p_tenant_id: tenantId,
    p_product_id: productId,
    p_delta: Number(delta || 0)
  });
  throwIfError(error, 'Mise à jour stock refusée.');
  return data;
}

export async function upsertCatalogRow(table, tenantId, item) {
  if (!supabase) throw new Error('Supabase non configuré.');
  let row;
  if (table === 'services') row = mapServiceToDb(tenantId, item);
  else if (table === 'staff') row = mapStaffToDb(tenantId, item);
  else if (table === 'products') row = mapProductToDb(tenantId, item);
  else if (table === 'banners') row = mapBannerToDb(tenantId, item);
  else throw new Error('Table non supportée.');

  const { error } = await supabase.from(table).upsert(row, { onConflict: 'tenant_id,id' });
  throwIfError(error, 'Enregistrement refusé.');
}

export async function deleteCatalogRow(table, tenantId, id) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.from(table).delete().eq('tenant_id', tenantId).eq('id', String(id));
  throwIfError(error, 'Suppression refusée.');
}

export async function savePublicSettingsRow(tenantId, settings) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.from('public_settings').upsert(
    {
      tenant_id: tenantId,
      id: 'main',
      salon_name: settings.salonName,
      location: settings.location || '',
      whatsapp: settings.whatsapp,
      updated_at: Date.now()
    },
    { onConflict: 'tenant_id,id' }
  );
  throwIfError(error, 'Enregistrement refusé.');
}

export async function manageStaffAccountEdge(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.functions.invoke('manage-staff-account', {
    body: { tenantId, ...payload }
  });
  if (error) {
    throw new Error(error.message || 'Opération refusée.');
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}

export async function changeOwnUsernameRpc(tenantId, newUsername) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('change_own_username', {
    p_tenant_id: tenantId,
    p_new_username: newUsername
  });
  throwIfError(error, 'Impossible de modifier le nom d’utilisateur.');
  return data;
}

export async function logOwnPasswordChangeRpc(tenantId) {
  if (!supabase) return;
  await supabase.rpc('log_own_password_change', { p_tenant_id: tenantId });
}

export async function toggleBarberAvailabilityRpc(tenantId, barber, nextActive) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const activeFlag = Boolean(nextActive);
  const { data, error } = await supabase.rpc('toggle_barber_availability', {
    p_tenant_id: tenantId,
    p_barber_id: barber.id,
    p_active: activeFlag
  });
  if (!error) return data;

  const msg = String(error?.message || '').toLowerCase();
  const fnMissing =
    error?.code === '42883' ||
    error?.code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('toggle_barber_availability');

  if (fnMissing) {
    await upsertCatalogRow('staff', tenantId, { ...barber, active: activeFlag });
    return { id: barber.id, name: barber.name, active: activeFlag };
  }

  throwIfError(error, 'Mise à jour disponibilité refusée.');
}

export async function upsertPushSubscriptionRpc(tenantId, payload) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { data, error } = await supabase.rpc('upsert_push_subscription', {
    p_tenant_id: tenantId,
    p_endpoint: payload.endpoint,
    p_p256dh: payload.p256dh,
    p_auth: payload.auth,
    p_device_label: payload.deviceLabel || 'Téléphone'
  });
  throwIfError(error, 'Impossible d’enregistrer cet appareil.');
  return data;
}

export async function removePushSubscriptionRpc(tenantId, id) {
  if (!supabase) throw new Error('Supabase non configuré.');
  const { error } = await supabase.rpc('remove_push_subscription', {
    p_tenant_id: tenantId,
    p_id: id
  });
  throwIfError(error, 'Impossible de retirer cet appareil.');
}

export async function triggerBookingPushNotify(tenantId, ticketCode, clientPhone) {
  if (typeof fetch !== 'function' || !ticketCode || !clientPhone) return null;
  try {
    const resp = await fetch('/api/notify-booking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, ticketCode, clientPhone }),
      keepalive: true
    });
    if (!resp.ok) return null;
    return await resp.json().catch(() => null);
  } catch {
    return null;
  }
}

export async function sendTestPushNotify(tenantId) {
  if (!supabase || typeof fetch !== 'function') {
    throw new Error('Service push indisponible.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Session expirée.');
  const resp = await fetch('/api/notify-booking', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ tenantId, mode: 'test' })
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(json?.error || 'Échec du test push.');
  }
  return json;
}
