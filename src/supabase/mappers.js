export const mapSettingsFromDb = (row) =>
  row
    ? {
        salonName: row.salon_name ?? row.salonName ?? 'H BARBER',
        location: row.location ?? 'Hydra, Alger • 4.7 ★',
        whatsapp: row.whatsapp ?? '+21320068346'
      }
    : null;

export const mapServiceFromDb = (row) => ({
  id: row.id,
  name: row.name,
  nameAr: row.name_ar ?? row.nameAr ?? '',
  nameEn: row.name_en ?? row.nameEn ?? '',
  category: row.category ?? 'Coupes',
  duration: Number(row.duration ?? 30),
  price: Number(row.price ?? 0),
  commRate: Number(row.comm_rate ?? row.commRate ?? 50),
  active: row.active !== false
});

export const mapServiceToDb = (tenantId, item) => ({
  tenant_id: tenantId,
  id: item.id,
  name: item.name,
  name_ar: item.nameAr || '',
  name_en: item.nameEn || '',
  category: item.category || 'Coupes',
  duration: Number(item.duration || 30),
  price: Number(item.price || 0),
  comm_rate: Number(item.commRate ?? 50),
  active: item.active !== false
});

export const mapStaffFromDb = (row) => ({
  id: row.id,
  name: row.name,
  color: row.color || '#00E676',
  active: row.active !== false,
  photo: row.photo || ''
});

export const mapStaffToDb = (tenantId, item) => ({
  tenant_id: tenantId,
  id: item.id,
  name: item.name,
  color: item.color || '#00E676',
  active: item.active !== false,
  photo: item.photo || ''
});

export const mapProductFromDb = (row) => ({
  id: row.id,
  name: row.name,
  category: row.category || 'Soins',
  price: Number(row.price ?? 0),
  stock: Number(row.stock ?? 0),
  updatedAt: row.updated_at ?? row.updatedAt ?? null,
  updatedBy: row.updated_by ?? row.updatedBy ?? null
});

export const mapProductToDb = (tenantId, item) => ({
  tenant_id: tenantId,
  id: item.id,
  name: item.name,
  category: item.category || 'Soins',
  price: Number(item.price || 0),
  stock: Number(item.stock ?? 0)
});

export const mapBannerFromDb = (row) => ({
  id: row.id,
  badge: row.badge || 'OFFRE',
  badgeAr: row.badge_ar ?? row.badgeAr ?? '',
  badgeEn: row.badge_en ?? row.badgeEn ?? '',
  title: row.title,
  titleAr: row.title_ar ?? row.titleAr ?? '',
  titleEn: row.title_en ?? row.titleEn ?? '',
  subtitle: row.subtitle || '',
  subtitleAr: row.subtitle_ar ?? row.subtitleAr ?? '',
  subtitleEn: row.subtitle_en ?? row.subtitleEn ?? '',
  price: Number(row.price ?? 0),
  originalPrice: row.original_price != null ? Number(row.original_price) : Number(row.originalPrice ?? 0),
  serviceIds: Array.isArray(row.service_ids) ? row.service_ids : Array.isArray(row.serviceIds) ? row.serviceIds : [],
  image: row.image || '',
  active: row.active !== false
});

export const mapBannerToDb = (tenantId, item) => ({
  tenant_id: tenantId,
  id: item.id,
  badge: item.badge || 'OFFRE',
  badge_ar: item.badgeAr || '',
  badge_en: item.badgeEn || '',
  title: item.title,
  title_ar: item.titleAr || '',
  title_en: item.titleEn || '',
  subtitle: item.subtitle || '',
  subtitle_ar: item.subtitleAr || '',
  subtitle_en: item.subtitleEn || '',
  price: Number(item.price || 0),
  original_price: item.originalPrice != null ? Number(item.originalPrice) : null,
  service_ids: Array.isArray(item.serviceIds) ? item.serviceIds : [],
  image: item.image || '',
  active: item.active !== false
});

export const mapSlotAvailabilityFromDb = (row) => ({
  id: row.id,
  barberId: row.barber_id ?? row.barberId,
  dateId: row.date_id ?? row.dateId,
  bucket: Number(row.bucket),
  status: row.status
});

export const mapReservationFromDb = (row) => ({
  id: row.id,
  tenantId: row.tenant_id ?? row.tenantId,
  clientName: row.client_name ?? row.clientName,
  clientPhone: row.client_phone ?? row.clientPhone,
  serviceIds: row.service_ids ?? row.serviceIds ?? [],
  serviceNames: row.service_names ?? row.serviceNames ?? [],
  appliedBannerId: row.applied_banner_id ?? row.appliedBannerId ?? null,
  appliedBannerTitle: row.applied_banner_title ?? row.appliedBannerTitle ?? null,
  requestedProducts: row.requested_products ?? row.requestedProducts ?? [],
  soldProducts: row.sold_products ?? row.soldProducts ?? [],
  inventoryDeducted: Boolean(row.inventory_deducted ?? row.inventoryDeducted),
  inventoryDeductionId: row.inventory_deduction_id ?? row.inventoryDeductionId ?? null,
  barberId: row.barber_id ?? row.barberId,
  barberName: row.barber_name ?? row.barberName,
  dateId: row.date_id ?? row.dateId,
  time: row.time,
  slotBuckets: row.slot_buckets ?? row.slotBuckets ?? [],
  rawServicesPrice: Number(row.raw_services_price ?? row.rawServicesPrice ?? 0),
  servicesFinalPrice: Number(row.services_final_price ?? row.servicesFinalPrice ?? 0),
  productsPrice: Number(row.products_price ?? row.productsPrice ?? 0),
  totalPrice: Number(row.total_price ?? row.totalPrice ?? 0),
  barberShare: Number(row.barber_share ?? row.barberShare ?? 0),
  salonShare: Number(row.salon_share ?? row.salonShare ?? 0),
  totalDuration: Number(row.total_duration ?? row.totalDuration ?? 30),
  status: row.status,
  paymentStatus: row.payment_status ?? row.paymentStatus,
  checkoutId: row.checkout_id ?? row.checkoutId ?? null,
  paidAmount: row.paid_amount != null ? Number(row.paid_amount) : row.paidAmount ?? null,
  paidAt: row.paid_at ?? row.paidAt ?? null,
  createdAt: Number(row.created_at ?? row.createdAt ?? 0),
  updatedAt: row.updated_at ?? row.updatedAt ?? null
});

export const mapTransactionFromDb = (row) => ({
  id: row.id,
  tenantId: row.tenant_id ?? row.tenantId,
  reservationId: row.reservation_id ?? row.reservationId,
  businessDate: row.business_date ?? row.businessDate,
  cashierUid: row.cashier_uid ?? row.cashierUid,
  cashierName: row.cashier_name ?? row.cashierName,
  barberId: row.barber_id ?? row.barberId,
  barberName: row.barber_name ?? row.barberName,
  servicesAmount: Number(row.services_amount ?? row.servicesAmount ?? 0),
  productsAmount: Number(row.products_amount ?? row.productsAmount ?? 0),
  barberShare: Number(row.barber_share ?? row.barberShare ?? 0),
  totalPaid: Number(row.total_paid ?? row.totalPaid ?? 0),
  soldProducts: row.sold_products ?? row.soldProducts ?? [],
  createdAt: Number(row.created_at ?? row.createdAt ?? 0)
});

export const mapStaffAccountFromDb = (row) => ({
  uid: row.uid,
  id: row.uid,
  tenantId: row.tenant_id ?? row.tenantId,
  username: row.username || String(row.email || '').split('@')[0],
  email: row.email,
  name: row.name,
  role: row.role,
  active: row.active !== false,
  createdAt: Number(row.created_at ?? row.createdAt ?? 0)
});

export const mapAuditLogFromDb = (row) => ({
  id: row.id,
  action: row.action,
  targetId: row.target_id ?? row.targetId,
  actorUid: row.actor_uid ?? row.actorUid,
  actorName: row.actor_name ?? row.actorName,
  actorRole: row.actor_role ?? row.actorRole,
  details: row.details || {},
  createdAt: Number(row.created_at ?? row.createdAt ?? 0)
});

export const mapPushSubscriptionFromDb = (row) => ({
  id: row.id,
  tenantId: row.tenant_id ?? row.tenantId,
  uid: row.uid,
  role: row.role || 'owner',
  endpoint: row.endpoint || '',
  deviceLabel: row.device_label ?? row.deviceLabel ?? 'Téléphone',
  active: row.active !== false,
  createdAt: Number(row.created_at ?? row.createdAt ?? 0),
  updatedAt: Number(row.updated_at ?? row.updatedAt ?? 0)
});
