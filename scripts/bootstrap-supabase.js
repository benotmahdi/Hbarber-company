#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import {
  DEFAULT_PUBLIC_SETTINGS,
  INITIAL_BANNERS,
  INITIAL_PRODUCTS,
  INITIAL_SERVICES,
  INITIAL_STAFF,
  buildStaffAuthEmail,
  isValidUsername,
  normalizeUsername
} from '../src/utils/salon.js';

function loadDotEnvIfPresent() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function upsertStaffUser(adminClient, tenantId, acc) {
  const username = normalizeUsername(acc.username || (acc.email || '').split('@')[0]);
  if (!isValidUsername(username)) {
    throw new Error(`Invalid username "${acc.username}" (must be 3-32 chars: a-z, 0-9, ., _, -).`);
  }
  const authEmail = (acc.email || '').trim().toLowerCase() || buildStaffAuthEmail(username, tenantId);

  const { data: existingAccount } = await adminClient
    .from('staff_accounts')
    .select('uid, email')
    .eq('tenant_id', tenantId)
    .ilike('username', username)
    .maybeSingle();

  const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
    page: 1,
    perPage: 1000
  });
  if (listErr) throw listErr;

  let user = (listData?.users || []).find(
    (u) =>
      (existingAccount?.uid && u.id === existingAccount.uid) ||
      String(u.email || '').toLowerCase() === authEmail
  );

  if (!user) {
    if (!acc.password || acc.password.length < 10) {
      throw new Error(`Password (>= 10 chars) required to create ${acc.role} account (@${username}).`);
    }
    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email: authEmail,
      password: acc.password,
      email_confirm: true,
      user_metadata: { name: acc.name, username },
      app_metadata: { tenantId, role: acc.role, active: true }
    });
    if (createErr || !created?.user) throw createErr || new Error('Failed to create user.');
    user = created.user;
  } else {
    const updatePayload = {
      ban_duration: 'none',
      user_metadata: { name: acc.name, username },
      app_metadata: { tenantId, role: acc.role, active: true }
    };
    if (acc.password && acc.password.length >= 10) {
      updatePayload.password = acc.password;
    }
    const { data: updated, error: updateErr } = await adminClient.auth.admin.updateUserById(user.id, updatePayload);
    if (updateErr || !updated?.user) throw updateErr || new Error('Failed to update user.');
    user = updated.user;
  }

  const now = Date.now();
  const { error: accErr } = await adminClient.from('staff_accounts').upsert(
    {
      uid: user.id,
      tenant_id: tenantId,
      username,
      email: user.email || authEmail,
      name: acc.name,
      role: acc.role,
      active: true,
      created_at: now,
      updated_at: now
    },
    { onConflict: 'uid' }
  );
  if (accErr) throw accErr;
  return { uid: user.id, username };
}

async function main() {
  loadDotEnvIfPresent();

  const dryRun = process.argv.includes('--dry-run');
  const confirmed = process.argv.includes('--confirm');
  const seedCatalog = process.argv.includes('--seed-catalog');

  if (!dryRun && !confirmed) {
    throw new Error('Safety guard: pass --dry-run to preview or --confirm (with optional --seed-catalog) to apply.');
  }

  const tenantId = (process.env.TENANT_ID || process.env.VITE_TENANT_ID || 'hbarber').toLowerCase();
  const hostnames = [
    process.env.TENANT_HOSTNAME || process.env.VITE_PUBLIC_DOMAIN || 'hbarber.echosoft.online',
    ...String(process.env.EXTRA_HOSTNAMES || '').split(',').map((s) => s.trim()).filter(Boolean)
  ].map((h) => h.toLowerCase());

  const ownerUsername = normalizeUsername(process.env.OWNER_USERNAME || 'admin');
  const ownerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const ownerPassword = process.env.OWNER_PASSWORD || '';
  const ownerName = process.env.OWNER_NAME || 'H BARBER Owner';

  const cashierUsername = normalizeUsername(process.env.CASHIER_USERNAME || '');
  const cashierEmail = (process.env.CASHIER_EMAIL || '').trim().toLowerCase();
  const cashierPassword = process.env.CASHIER_PASSWORD || '';
  const cashierName = process.env.CASHIER_NAME || 'Tamer';

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'DRY_RUN',
          backend: 'supabase',
          tenantId,
          hostnames,
          seedCatalog,
          supabaseUrlSet: Boolean(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL),
          serviceRoleKeySet: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
          ownerUsername: ownerUsername || '(unset)',
          cashierUsername: cashierUsername || '(optional/unset)',
          catalogCounts: {
            services: INITIAL_SERVICES.length,
            staff: INITIAL_STAFF.length,
            products: INITIAL_PRODUCTS.length,
            banners: INITIAL_BANNERS.length
          }
        },
        null,
        2
      )
    );
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in .env or environment.');
  }
  if (!isValidUsername(ownerUsername)) {
    throw new Error('OWNER_USERNAME (3-32 chars: a-z, 0-9, ., _, -) is required.');
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  await adminClient.from('tenants').upsert(
    { id: tenantId, name: process.env.SALON_NAME || DEFAULT_PUBLIC_SETTINGS.salonName, active: true },
    { onConflict: 'id' }
  );

  for (const host of hostnames) {
    const { error } = await adminClient
      .from('hostnames')
      .upsert({ hostname: host, tenant_id: tenantId, active: true }, { onConflict: 'hostname' });
    if (error) throw error;
  }

  if (seedCatalog) {
    await adminClient.from('public_settings').upsert(
      {
        tenant_id: tenantId,
        id: 'main',
        salon_name: process.env.SALON_NAME || DEFAULT_PUBLIC_SETTINGS.salonName,
        location: process.env.SALON_LOCATION || DEFAULT_PUBLIC_SETTINGS.location,
        whatsapp: process.env.SALON_WHATSAPP || DEFAULT_PUBLIC_SETTINGS.whatsapp,
        updated_at: Date.now()
      },
      { onConflict: 'tenant_id,id' }
    );

    await adminClient.from('services').upsert(
      INITIAL_SERVICES.map((s, idx) => ({
        tenant_id: tenantId,
        id: s.id,
        name: s.name,
        name_ar: s.nameAr || '',
        name_en: s.nameEn || '',
        category: s.category || 'Coupes',
        duration: Number(s.duration || 30),
        price: Number(s.price || 0),
        comm_rate: Number(s.commRate ?? 50),
        active: s.active !== false,
        sort_order: idx + 1
      })),
      { onConflict: 'tenant_id,id' }
    );

    await adminClient.from('staff').upsert(
      INITIAL_STAFF.map((b, idx) => ({
        tenant_id: tenantId,
        id: b.id,
        name: b.name,
        color: b.color || '#00E676',
        active: b.active !== false,
        photo: b.photo || '',
        sort_order: idx + 1
      })),
      { onConflict: 'tenant_id,id' }
    );

    await adminClient.from('products').upsert(
      INITIAL_PRODUCTS.map((p) => ({
        tenant_id: tenantId,
        id: p.id,
        name: p.name,
        category: p.category || 'Soins',
        price: Number(p.price || 0),
        stock: Number(p.stock || 0)
      })),
      { onConflict: 'tenant_id,id' }
    );

    await adminClient.from('banners').upsert(
      INITIAL_BANNERS.map((ad) => ({
        tenant_id: tenantId,
        id: ad.id,
        badge: ad.badge || 'OFFRE',
        badge_ar: ad.badgeAr || '',
        badge_en: ad.badgeEn || '',
        title: ad.title,
        title_ar: ad.titleAr || '',
        title_en: ad.titleEn || '',
        subtitle: ad.subtitle || '',
        subtitle_ar: ad.subtitleAr || '',
        subtitle_en: ad.subtitleEn || '',
        price: Number(ad.price || 0),
        original_price: ad.originalPrice != null ? Number(ad.originalPrice) : null,
        service_ids: ad.serviceIds || [],
        image: ad.image || '',
        active: ad.active !== false
      })),
      { onConflict: 'tenant_id,id' }
    );
  }

  const ownerRes = await upsertStaffUser(adminClient, tenantId, {
    username: ownerUsername,
    email: ownerEmail,
    password: ownerPassword,
    name: ownerName,
    role: 'owner'
  });

  let cashierRes = null;
  if (cashierUsername && (cashierPassword || cashierEmail)) {
    cashierRes = await upsertStaffUser(adminClient, tenantId, {
      username: cashierUsername,
      email: cashierEmail,
      password: cashierPassword,
      name: cashierName,
      role: 'cashier'
    });
  }

  console.log(
    JSON.stringify(
      {
        status: 'SUPABASE_PRODUCTION_BOOTSTRAPPED',
        tenantId,
        hostnames,
        seedCatalog,
        owner: { uid: ownerRes.uid, username: ownerRes.username, role: 'owner' },
        cashier: cashierRes ? { uid: cashierRes.uid, username: cashierRes.username, role: 'cashier' } : null
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Supabase bootstrap failed:', err.message);
  process.exit(1);
});
