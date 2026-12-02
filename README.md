# H BARBER — Reservation Engine & Salon Operations (ECHO)

Official full-stack repository for **H BARBER (Hydra, Algiers)** built on **React + Vite + Supabase + Vercel** (`hbarber.echosoft.online`).

## Architecture (100% Supabase)
- **Trilingual Customer Storefront (`/`)**: French (default), Arabic (full RTL), and English, 4-step booking flow, promotional packs, 14-day `Africa/Algiers` slot scheduling, optional request-only Products & Drinks Lounge, WhatsApp confirmation & Google Maps link.
- **Self-Service `Mes RDV` (`/mes-rdv`)**: Lookup by **phone number OR ticket code**, reschedule, and cancellation.
- **Admin & POS Dashboard (`/admin`)**: Authenticated Staff & Owner portal powered by Supabase Auth + Row-Level Security + PostgreSQL ACID RPCs (`Overview`, `Appointments` + counter checkout `Encaisser`, `Services`, `Team`, `Inventory`, `Offers & Packs`, `Settings & Staff Accounts`, and `Security Audit Logs`).
- **Database Security (`supabase/migrations/001_hbarber_schema.sql`)**: Strict RLS per tenant, database-level slot locks (`PRIMARY KEY` + advisory transaction locks), server-enforced pack pricing, idempotent POS stock deduction, rate limiting, and audit logs.
- **Staff Account Edge Function (`supabase/functions/manage-staff-account/index.ts`)**: Owner-only endpoint to create staff accounts, enable/disable access, or switch roles.

## Quick Setup & Deployment
1. **Install dependencies**
   ```bash
   npm install
   ```
2. **Create database schema & catalog seed in Supabase**
   - Open your Supabase project -> **SQL Editor** -> paste and run [`supabase/migrations/001_hbarber_schema.sql`](supabase/migrations/001_hbarber_schema.sql) (or push via `supabase db push`).
3. **Configure `.env`**
   - Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` (for local Vite) and add the same `VITE_*` variables in **Vercel -> Project Settings -> Environment Variables**.
4. **Create Owner & Cashier accounts**
   - Fill `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OWNER_USERNAME` (`admin`), and `OWNER_PASSWORD` (10+ characters) in `.env`, then run:
     ```bash
     npm run bootstrap:prod -- --dry-run
     npm run bootstrap:prod -- --confirm
     ```
   - Staff then sign in at `/admin` using their **username** and **password**.
5. **(Optional) Deploy in-app Staff Management Edge Function**
   ```bash
   supabase functions deploy manage-staff-account
   ```
6. **Verify & Deploy**
   ```bash
   npm test
   npm run build
   ```
   Deploy directly to **Vercel** (SPA rewrites and CSP headers are preconfigured in `vercel.json`).

Made by **ECHO** • [echosoft.online](https://echosoft.online)
