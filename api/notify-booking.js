import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const cleanText = (v, max = 120) =>
  typeof v === 'string'
    ? v.replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

const normalizeTicketCode = (raw) => {
  const c = cleanText(raw, 20).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!c) return '';
  if (c.startsWith('HB-')) return c;
  return /^[A-Z0-9]{6}$/.test(c) ? `HB-${c}` : c;
};

const normalizePhone = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  let d = raw.replace(/[^\d+]/g, '');
  if (d.startsWith('+2130')) d = `+213${d.slice(5)}`;
  if (d.startsWith('002130')) d = `+213${d.slice(6)}`;
  if (d.startsWith('00213')) d = `+213${d.slice(5)}`;
  if (d.startsWith('213')) d = `+${d}`;
  if (/^0[567]\d{8}$/.test(d)) return `+213${d.slice(1)}`;
  if (/^0[234]\d{7}$/.test(d)) return `+213${d.slice(1)}`;
  if (d.startsWith('0') && d.length === 10) return `+213${d.slice(1)}`;
  return d.startsWith('+') ? d : `+${d}`;
};

const formatLocalPhoneDisplay = (phone) => {
  const norm = normalizePhone(phone);
  if (/^\+2132\d{7}$/.test(norm)) {
    const d = `0${norm.slice(4)}`;
    return `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
  }
  if (/^\+213\d{9}$/.test(norm)) {
    const d = `0${norm.slice(4)}`;
    return `${d.slice(0, 4)} ${d.slice(4, 6)} ${d.slice(6, 8)} ${d.slice(8, 10)}`;
  }
  return norm || phone || '';
};

const formatPrice = (n) => `${Number(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} DZD`;

async function deliverToSubscriptions({ adminClient, tenantId, payload }) {
  const { data: subs, error: subsErr } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('tenant_id', tenantId)
    .eq('role', 'owner')
    .eq('active', true);

  if (subsErr) {
    console.error('Failed to query push subscriptions:', subsErr.message);
    return { sent: 0, failed: 0, removed: 0 };
  }

  const list = subs || [];
  let sent = 0;
  let failed = 0;
  const expiredIds = [];

  await Promise.all(
    list.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth
            }
          },
          JSON.stringify(payload),
          { TTL: 60 * 60 }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const code = Number(err?.statusCode || 0);
        if (code === 404 || code === 410) {
          expiredIds.push(sub.id);
        } else {
          console.error('Web Push delivery error:', code, err?.message || err);
        }
      }
    })
  );

  if (expiredIds.length > 0) {
    await adminClient
      .from('push_subscriptions')
      .delete()
      .eq('tenant_id', tenantId)
      .in('id', expiredIds);
  }

  return { sent, failed, removed: expiredIds.length };
}

export async function POST(request) {
  try {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    const vapidPublic = process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '';
    const vapidPrivate = process.env.VAPID_PRIVATE_KEY || '';
    const vapidSubject = process.env.VAPID_SUBJECT || 'mailto:contact@hbarber.echosoft.online';

    if (!supabaseUrl || !serviceRoleKey || !vapidPublic || !vapidPrivate) {
      return Response.json(
        { ok: false, configured: false, error: 'Push server secrets not configured.' },
        { status: 200 }
      );
    }

    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    let body = {};
    try {
      body = await request.json();
    } catch {
      return Response.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
    }

    const tenantId = (cleanText(body?.tenantId, 40) || process.env.VITE_TENANT_ID || 'hbarber').toLowerCase();
    const mode = cleanText(body?.mode, 16);

    if (mode === 'test') {
      const authHeader = request.headers.get('authorization') || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return Response.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
      }
      const { data: userRes, error: authErr } = await adminClient.auth.getUser(token);
      if (authErr || !userRes?.user) {
        return Response.json({ ok: false, error: 'Invalid session.' }, { status: 401 });
      }
      const { data: staffAcc } = await adminClient
        .from('staff_accounts')
        .select('role, active')
        .eq('uid', userRes.user.id)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (!staffAcc || staffAcc.active === false || staffAcc.role !== 'owner') {
        return Response.json({ ok: false, error: 'Owner privileges required.' }, { status: 403 });
      }

      const result = await deliverToSubscriptions({
        adminClient,
        tenantId,
        payload: {
          title: 'H BARBER — Test Alerte Téléphone',
          body: 'Les notifications propriétaire fonctionnent sur cet appareil.',
          tag: 'hb-test-push',
          url: '/admin'
        }
      });
      return Response.json({ ok: true, mode: 'test', ...result });
    }

    const ticketCode = normalizeTicketCode(body?.ticketCode);
    const clientPhone = normalizePhone(body?.clientPhone || '');
    if (!ticketCode || !clientPhone) {
      return Response.json({ ok: false, error: 'Missing booking reference.' }, { status: 400 });
    }

    const { data: reservation, error: resErr } = await adminClient
      .from('reservations')
      .select('id, client_name, client_phone, barber_name, date_id, time, service_names, total_price, status, created_at, push_notified_at')
      .eq('tenant_id', tenantId)
      .eq('id', ticketCode)
      .eq('client_phone', clientPhone)
      .maybeSingle();

    if (resErr || !reservation) {
      return Response.json({ ok: false, error: 'Reservation not found.' }, { status: 404 });
    }

    if (reservation.status !== 'confirmed') {
      return Response.json({ ok: true, skipped: true });
    }

    if (Date.now() - Number(reservation.created_at || 0) > 30 * 60 * 1000) {
      return Response.json({ ok: true, skipped: true, reason: 'stale' });
    }

    if (reservation.push_notified_at) {
      return Response.json({ ok: true, alreadyNotified: true });
    }

    const { data: stamped, error: stampErr } = await adminClient
      .from('reservations')
      .update({ push_notified_at: Date.now() })
      .eq('tenant_id', tenantId)
      .eq('id', ticketCode)
      .is('push_notified_at', null)
      .select('id')
      .maybeSingle();

    if (stampErr || !stamped) {
      return Response.json({ ok: true, alreadyNotified: true });
    }

    const servicesList = Array.isArray(reservation.service_names) ? reservation.service_names.join(', ') : '';
    const phoneDisplay = formatLocalPhoneDisplay(reservation.client_phone);
    const bodyText = [
      `${reservation.date_id} à ${reservation.time}`,
      reservation.barber_name,
      servicesList,
      formatPrice(reservation.total_price),
      `Tél: ${phoneDisplay}`
    ]
      .filter(Boolean)
      .join(' • ');

    const result = await deliverToSubscriptions({
      adminClient,
      tenantId,
      payload: {
        title: `Nouveau RDV — ${reservation.client_name}`,
        body: bodyText,
        tag: `hb-booking-${reservation.id}`,
        ticketCode: reservation.id,
        url: '/admin'
      }
    });

    return Response.json({ ok: true, ticketCode: reservation.id, ...result });
  } catch (err) {
    console.error('notify-booking handler crashed:', err);
    return Response.json({ ok: false, error: 'Notification delivery failed.' }, { status: 500 });
  }
}
