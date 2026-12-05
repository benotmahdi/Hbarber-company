import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone,
  isValidPhone,
  formatLocalPhoneDisplay,
  normalizeUsername,
  isValidUsername,
  buildStaffAuthEmail,
  validatePasswordChange,
  normalizeTicketCode,
  isValidTicketCode,
  resolveLookupQuery,
  timeToMinutes,
  getOpeningMinutesForDay,
  isWithinBusinessHours,
  intervalsOverlap,
  getTimeBuckets,
  getSlotsForDay,
  buildNext14Days,
  calculateBookingTotals,
  INITIAL_SERVICES,
  INITIAL_BANNERS
} from '../src/utils/salon.js';
import {
  arrayBufferToBase64Url,
  detectDeviceLabel,
  formatBookingAlertSummary,
  urlBase64ToUint8Array
} from '../src/utils/notifications.js';
import {
  mapServiceFromDb,
  mapServiceToDb,
  mapBannerFromDb,
  mapReservationFromDb,
  mapStaffAccountFromDb,
  mapTransactionFromDb
} from '../src/supabase/mappers.js';

test('Phone normalization and validation handle Algerian formats and reject malformed numbers', () => {
  assert.equal(normalizePhone('0555 12 34 56'), '+213555123456');
  assert.equal(normalizePhone('00213 666 62 70 98'), '+213666627098');
  assert.equal(normalizePhone('020068346'), '+21320068346');
  assert.equal(formatLocalPhoneDisplay('020068346'), '020 06 83 46');
  assert.equal(isValidPhone('0555123456'), true);
  assert.equal(isValidPhone('020068346'), true);
  assert.equal(isValidPhone('+213770123456'), true);
  assert.equal(isValidPhone('002130555112233'), false);
  assert.equal(isValidPhone('0000000000'), false);
  assert.equal(isValidPhone('123'), false);
});

test('Hydra Algiers business hours open Sundays (7/7), Friday 15:00-23:00, and enforce closing cap', () => {
  assert.equal(getOpeningMinutesForDay(0), 10 * 60 + 30);
  assert.equal(getOpeningMinutesForDay(5), 15 * 60);
  assert.equal(getOpeningMinutesForDay(1), 10 * 60 + 30);

  assert.equal(getSlotsForDay(0)[0], '10:30');
  assert.equal(getSlotsForDay(0).at(-1), '22:30');
  assert.equal(getSlotsForDay(5)[0], '15:00');
  assert.equal(getSlotsForDay(1)[0], '10:30');

  assert.equal(isWithinBusinessHours(0, '10:00', 30), false);
  assert.equal(isWithinBusinessHours(0, '12:00', 30), true);
  assert.equal(isWithinBusinessHours(0, '22:30', 30), true);
  assert.equal(isWithinBusinessHours(0, '22:30', 60), false);
  assert.equal(isWithinBusinessHours(5, '14:30', 30), false);
  assert.equal(isWithinBusinessHours(5, '15:00', 30), true);
  assert.equal(isWithinBusinessHours(1, '22:30', 30), true);
  assert.equal(isWithinBusinessHours(1, '22:30', 60), false);

  const days = buildNext14Days('fr-FR');
  assert.equal(days.length, 14);
  assert.equal(days.every((d) => d.isClosed === false), true);
});

test('Duration-aware overlap and 15-min bucket allocation stay consistent', () => {
  assert.equal(intervalsOverlap('14:00', 60, '14:30', 30), true);
  assert.equal(intervalsOverlap('14:00', 60, '15:00', 30), false);
  assert.deepEqual(getTimeBuckets('14:00', 30), [56, 57]);
  assert.deepEqual(getTimeBuckets('14:00', 60), [56, 57, 58, 59]);
  assert.equal(timeToMinutes('23:00'), 23 * 60);
});

test('Promotional pack pricing, commission scaling, and unpaid lounge separation compute accurately', () => {
  const pack = INITIAL_BANNERS[0];
  const serviceObjs = pack.serviceIds.map((id) => INITIAL_SERVICES.find((s) => s.id === id));
  const productObjs = [{ id: 'prod-48', price: 700, qty: 2 }];

  const totals = calculateBookingTotals({ serviceObjs, productObjs, appliedBanner: pack });
  assert.equal(totals.rawS, 3700);
  assert.equal(totals.finS, 3200);
  assert.equal(totals.prodP, 1400);
  assert.equal(totals.total, 4600);
  assert.equal(totals.dur, 90);
  assert.equal(totals.sShare, totals.finS - totals.bShare);
});

test('RDV lookup supports phone-only, code-only (with or without HB-), cross-field entry, and rejects invalid inputs', () => {
  assert.equal(normalizeTicketCode('hb7k9m2p'), 'HB-7K9M2P');
  assert.equal(normalizeTicketCode('7k9m2p', { allowShort: true }), 'HB-7K9M2P');
  assert.equal(isValidTicketCode('HB-7K9M2P'), true);

  assert.deepEqual(resolveLookupQuery({ phone: '0555 12 34 56' }), {
    ticketCode: '',
    phone: '+213555123456',
    error: null
  });
  assert.deepEqual(resolveLookupQuery({ ticketCode: 'hb-7k9m2p' }), {
    ticketCode: 'HB-7K9M2P',
    phone: '',
    error: null
  });
  assert.deepEqual(resolveLookupQuery({ ticketCode: '7k9m2p' }), {
    ticketCode: 'HB-7K9M2P',
    phone: '',
    error: null
  });
  assert.deepEqual(resolveLookupQuery({ ticketCode: '0555123456' }), {
    ticketCode: '',
    phone: '+213555123456',
    error: null
  });
  assert.deepEqual(resolveLookupQuery({ phone: 'hb7k9m2p' }), {
    ticketCode: 'HB-7K9M2P',
    phone: '',
    error: null
  });
  assert.deepEqual(resolveLookupQuery({ ticketCode: 'HB-7K9M2P', phone: '0555 12 34 56' }), {
    ticketCode: 'HB-7K9M2P',
    phone: '+213555123456',
    error: null
  });
  assert.equal(resolveLookupQuery({}).error, 'EMPTY_LOOKUP');
  assert.equal(resolveLookupQuery({ phone: '123' }).error, 'INVALID_LOOKUP');
  assert.equal(resolveLookupQuery({ ticketCode: 'HB-7K9M2P', phone: '123' }).error, 'INVALID_LOOKUP');
});

test('Supabase row mappers convert snake_case DB rows to camelCase UI objects cleanly', () => {
  const srv = INITIAL_SERVICES[0];
  const dbRow = mapServiceToDb('hbarber', srv);
  assert.equal(dbRow.tenant_id, 'hbarber');
  assert.equal(dbRow.comm_rate, srv.commRate);
  assert.deepEqual(mapServiceFromDb(dbRow), srv);

  const banner = mapBannerFromDb({
    id: 'ad-1',
    badge: 'OFFRE',
    title: 'Pack Royal',
    price: 3200,
    original_price: 3700,
    service_ids: ['srv-41', 'srv-51'],
    image: 'data:image/jpeg;base64,abc',
    active: true
  });
  assert.equal(banner.originalPrice, 3700);
  assert.deepEqual(banner.serviceIds, ['srv-41', 'srv-51']);
  assert.equal(banner.image, 'data:image/jpeg;base64,abc');

  const res = mapReservationFromDb({
    id: 'HB-7K9M2P',
    tenant_id: 'hbarber',
    client_name: 'Amine',
    client_phone: '+213555123456',
    barber_id: 'barber-6',
    barber_name: 'Hicham',
    date_id: '2026-12-02',
    time: '14:00',
    total_price: 1700,
    status: 'confirmed',
    payment_status: 'unpaid',
    created_at: 1733000000000
  });
  assert.equal(res.clientPhone, '+213555123456');
  assert.equal(res.paymentStatus, 'unpaid');

  const tx = mapTransactionFromDb({
    id: 'TX-HB-7K9M2P',
    reservation_id: 'HB-7K9M2P',
    business_date: '2026-12-02',
    cashier_name: 'Tamer',
    total_paid: 2400,
    created_at: 1733000500000
  });
  assert.equal(tx.businessDate, '2026-12-02');
  assert.equal(tx.totalPaid, 2400);

  assert.equal(normalizeUsername(' @Admin '), 'admin');
  assert.equal(isValidUsername('admin'), true);
  assert.equal(isValidUsername('ab'), false);
  assert.equal(buildStaffAuthEmail('Admin', 'hbarber'), 'admin.hbarber@staff.hbarber.local');
  const acc = mapStaffAccountFromDb({
    uid: 'u1',
    tenant_id: 'hbarber',
    username: 'admin',
    email: 'admin.hbarber@staff.hbarber.local',
    name: 'H BARBER Owner',
    role: 'owner',
    active: true
  });
  assert.equal(acc.username, 'admin');

  assert.equal(validatePasswordChange({ currentPassword: '', newPassword: 'LongPassword123!', confirmPassword: 'LongPassword123!' }).ok, false);
  assert.equal(validatePasswordChange({ currentPassword: 'old', newPassword: 'short', confirmPassword: 'short' }).ok, false);
  assert.equal(validatePasswordChange({ currentPassword: 'old', newPassword: 'LongPassword123!', confirmPassword: 'Mismatch123!' }).ok, false);
  assert.equal(validatePasswordChange({ currentPassword: 'old', newPassword: 'LongPassword123!', confirmPassword: 'LongPassword123!' }).ok, true);
});

test('Booking alert formatter, device detector, and VAPID base64url conversion work accurately', () => {
  const samplePub = 'BGSCYP8vPOB2kZbj2F6mNnSdaaVi7TxvuFAG5gDI27KuQSx5RBh9aYHc-8zBeVqeBWo-9HotC0Y4EM_goTCPP7Q';
  const bytes = urlBase64ToUint8Array(samplePub);
  assert.equal(bytes.length, 65);
  assert.equal(arrayBufferToBase64Url(bytes), samplePub);

  const alert = formatBookingAlertSummary(
    {
      id: 'HB-7K9M2P',
      clientName: 'Karim',
      clientPhone: '+213555123456',
      barberName: 'Hicham',
      dateId: '2026-12-06',
      time: '14:30',
      serviceNames: ['Coupe Complète', 'Barbe'],
      totalPrice: 1700
    },
    'fr-FR'
  );
  assert.equal(alert.title, 'Nouveau RDV — Karim');
  assert.equal(alert.tag, 'hb-booking-HB-7K9M2P');
  assert.match(alert.body, /2026-12-06 à 14:30/);
  assert.match(alert.body, /Hicham/);
  assert.match(alert.body, /1\s?700 DZD/);
  assert.match(alert.body, /0555 12 34 56/);

  assert.equal(detectDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', true), 'iPhone (App)');
  assert.equal(detectDeviceLabel('Mozilla/5.0 (Linux; Android 14)', false), 'Android');
});
