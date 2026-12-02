import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const cleanText = (v: unknown, max = 120) =>
  typeof v === 'string'
    ? v.replace(/[\u0000-\u001F\u007F<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration incomplete.' }, 500);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData?.user) {
      return jsonResponse({ error: 'Authentication required.' }, 401);
    }

    const callerUid = userData.user.id;
    const body = await req.json();
    const action = cleanText(body?.action, 30);
    const reqTenant = cleanText(body?.tenantId || userData.user.app_metadata?.tenantId || 'hbarber', 40).toLowerCase();

    const { data: ownerRow } = await adminClient
      .from('staff_accounts')
      .select('uid, tenant_id, name, role, active')
      .eq('uid', callerUid)
      .eq('tenant_id', reqTenant)
      .maybeSingle();

    if (!ownerRow || !ownerRow.active || ownerRow.role !== 'owner') {
      return jsonResponse({ error: 'Owner permissions required.' }, 403);
    }

    const now = Date.now();

    if (action === 'create') {
      const rawUsername = cleanText(body?.username, 32).replace(/^@/, '').toLowerCase();
      const rawEmail = cleanText(body?.email, 120).toLowerCase();
      const username = rawUsername || (rawEmail ? rawEmail.split('@')[0].replace(/[^a-z0-9._-]/g, '').slice(0, 32) : '');
      const email = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
        ? rawEmail
        : `${username}.${ownerRow.tenant_id}@staff.hbarber.local`;
      const name = cleanText(body?.name, 60);
      const password = typeof body?.password === 'string' ? body.password : '';
      const role = body?.role === 'owner' ? 'owner' : 'cashier';

      if (!/^[a-z0-9._-]{3,32}$/.test(username) || name.length < 2 || password.length < 10) {
        return jsonResponse({ error: 'Nom d’utilisateur (3-32 car.), nom et mot de passe (10+ car.) requis.' }, 400);
      }

      const { data: existingUsername } = await adminClient
        .from('staff_accounts')
        .select('uid')
        .eq('tenant_id', ownerRow.tenant_id)
        .ilike('username', username)
        .maybeSingle();
      if (existingUsername) {
        return jsonResponse({ error: 'Ce nom d’utilisateur existe déjà.' }, 409);
      }

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { name, username },
        app_metadata: { tenantId: ownerRow.tenant_id, role, active: true }
      });

      if (createErr || !created?.user) {
        return jsonResponse({ error: createErr?.message || 'Could not create user.' }, 400);
      }

      const meta = {
        uid: created.user.id,
        tenant_id: ownerRow.tenant_id,
        username,
        email,
        name,
        role,
        active: true,
        created_at: now,
        updated_at: now
      };

      const { error: insertErr } = await adminClient.from('staff_accounts').insert(meta);
      if (insertErr) {
        return jsonResponse({ error: insertErr.message }, 400);
      }

      await adminClient.from('security_audit_logs').insert({
        tenant_id: ownerRow.tenant_id,
        action: 'STAFF_ACCOUNT_CREATED',
        target_id: created.user.id,
        actor_uid: callerUid,
        actor_name: ownerRow.name,
        actor_role: ownerRow.role,
        details: { username, role },
        created_at: now
      });

      return jsonResponse({ account: { ...meta, tenantId: meta.tenant_id, createdAt: meta.created_at } });
    }

    if (action === 'toggleActive') {
      const uid = cleanText(body?.uid, 128);
      const active = Boolean(body?.active);
      if (!uid) return jsonResponse({ error: 'uid required.' }, 400);
      if (uid === callerUid && !active) {
        return jsonResponse({ error: 'Cannot deactivate your own account.' }, 400);
      }

      const { data: target } = await adminClient
        .from('staff_accounts')
        .select('uid, tenant_id, role')
        .eq('uid', uid)
        .eq('tenant_id', ownerRow.tenant_id)
        .maybeSingle();

      if (!target) return jsonResponse({ error: 'Staff account not found.' }, 404);

      const { error: authErr } = await adminClient.auth.admin.updateUserById(uid, {
        ban_duration: active ? 'none' : '876000h',
        app_metadata: { tenantId: ownerRow.tenant_id, role: target.role, active }
      });
      if (authErr) return jsonResponse({ error: authErr.message }, 400);

      await Promise.all([
        adminClient.from('staff_accounts').update({ active, updated_at: now }).eq('uid', uid),
        adminClient.from('security_audit_logs').insert({
          tenant_id: ownerRow.tenant_id,
          action: 'STAFF_ACCOUNT_TOGGLED',
          target_id: uid,
          actor_uid: callerUid,
          actor_name: ownerRow.name,
          actor_role: ownerRow.role,
          details: { active },
          created_at: now
        })
      ]);

      return jsonResponse({ uid, active });
    }

    if (action === 'updateRole') {
      const uid = cleanText(body?.uid, 128);
      const role = body?.role === 'owner' ? 'owner' : body?.role === 'cashier' ? 'cashier' : '';
      if (!uid || !role) return jsonResponse({ error: 'Invalid role update.' }, 400);
      if (uid === callerUid && role !== 'owner') {
        return jsonResponse({ error: 'Cannot demote your own account.' }, 400);
      }

      const { data: target } = await adminClient
        .from('staff_accounts')
        .select('uid, tenant_id, active')
        .eq('uid', uid)
        .eq('tenant_id', ownerRow.tenant_id)
        .maybeSingle();

      if (!target) return jsonResponse({ error: 'Staff account not found.' }, 404);

      const { error: authErr } = await adminClient.auth.admin.updateUserById(uid, {
        app_metadata: { tenantId: ownerRow.tenant_id, role, active: target.active === true }
      });
      if (authErr) return jsonResponse({ error: authErr.message }, 400);

      await Promise.all([
        adminClient.from('staff_accounts').update({ role, updated_at: now }).eq('uid', uid),
        adminClient.from('security_audit_logs').insert({
          tenant_id: ownerRow.tenant_id,
          action: 'STAFF_ROLE_UPDATED',
          target_id: uid,
          actor_uid: callerUid,
          actor_name: ownerRow.name,
          actor_role: ownerRow.role,
          details: { role },
          created_at: now
        })
      ]);

      return jsonResponse({ uid, role });
    }

    if (action === 'updateCredentials') {
      const uid = cleanText(body?.uid, 128);
      const nextUsernameRaw = cleanText(body?.username, 32).replace(/^@/, '').toLowerCase();
      const nextPassword = typeof body?.password === 'string' ? body.password : '';
      if (!uid || (!nextUsernameRaw && !nextPassword)) {
        return jsonResponse({ error: 'uid and username or password required.' }, 400);
      }

      const { data: target } = await adminClient
        .from('staff_accounts')
        .select('uid, tenant_id, username, name, role, active')
        .eq('uid', uid)
        .eq('tenant_id', ownerRow.tenant_id)
        .maybeSingle();

      if (!target) return jsonResponse({ error: 'Staff account not found.' }, 404);

      const updatesDb: Record<string, unknown> = { updated_at: now };
      const updatesAuth: Record<string, unknown> = {};

      if (nextUsernameRaw && nextUsernameRaw !== target.username) {
        if (!/^[a-z0-9._-]{3,32}$/.test(nextUsernameRaw)) {
          return jsonResponse({ error: 'Nom d’utilisateur invalide (3-32 caractères).' }, 400);
        }
        const { data: dup } = await adminClient
          .from('staff_accounts')
          .select('uid')
          .eq('tenant_id', ownerRow.tenant_id)
          .ilike('username', nextUsernameRaw)
          .neq('uid', uid)
          .maybeSingle();
        if (dup) return jsonResponse({ error: 'Ce nom d’utilisateur est déjà utilisé.' }, 409);

        updatesDb.username = nextUsernameRaw;
        updatesAuth.user_metadata = { name: target.name, username: nextUsernameRaw };
      }

      if (nextPassword) {
        if (nextPassword.length < 10) {
          return jsonResponse({ error: 'Mot de passe trop court (10+ caractères).' }, 400);
        }
        updatesAuth.password = nextPassword;
      }

      if (Object.keys(updatesAuth).length > 0) {
        const { error: authErr } = await adminClient.auth.admin.updateUserById(uid, updatesAuth);
        if (authErr) return jsonResponse({ error: authErr.message }, 400);
      }

      await Promise.all([
        adminClient.from('staff_accounts').update(updatesDb).eq('uid', uid),
        adminClient.from('security_audit_logs').insert({
          tenant_id: ownerRow.tenant_id,
          action: 'STAFF_CREDENTIALS_UPDATED',
          target_id: uid,
          actor_uid: callerUid,
          actor_name: ownerRow.name,
          actor_role: ownerRow.role,
          details: {
            usernameChanged: Boolean(updatesDb.username),
            passwordChanged: Boolean(nextPassword)
          },
          created_at: now
        })
      ]);

      return jsonResponse({ uid, username: updatesDb.username || target.username });
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
