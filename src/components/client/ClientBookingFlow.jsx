import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Phone,
  Plus,
  Sparkles,
  User,
  Users
} from 'lucide-react';
import { BarberAvatar } from '../shared/CommonUI.jsx';
import {
  MAPS_URL,
  formatPrice,
  getSlotsForDay,
  isValidPhone,
  normalizePhone
} from '../../utils/salon.js';
import { getLocalizedField } from '../../utils/i18n.js';

export default function ClientBookingFlow({
  t,
  lang,
  step,
  setStep,
  salonConfig,
  activeBanners,
  activeBarbers,
  activeServices,
  products,
  days14,
  selectedDay,
  booking,
  setBooking,
  selectedCategory,
  setSelectedCategory,
  selectedServiceObjs,
  selectedProductObjs,
  appliedBanner,
  totals,
  isSlotBlocked,
  submitBooking,
  submittingBooking,
  latestTicket,
  onResetBooking,
  onOpenMyBookings
}) {
  const [loungeFilter, setLoungeFilter] = useState('ALL');
  const [copiedCode, setCopiedCode] = useState(false);
  const [formTouched, setFormTouched] = useState(false);
  const barbersScrollRef = useRef(null);
  const daysScrollRef = useRef(null);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(activeServices.map((s) => s.category).filter(Boolean)))],
    [activeServices]
  );

  const filteredServices = useMemo(
    () => activeServices.filter((s) => selectedCategory === 'ALL' || s.category === selectedCategory),
    [activeServices, selectedCategory]
  );

  const filteredProducts = useMemo(
    () => products.filter((p) => loungeFilter === 'ALL' || p.category === loungeFilter),
    [products, loungeFilter]
  );

  const slots = useMemo(
    () => (selectedDay ? getSlotsForDay(selectedDay.dayOfWeek) : []),
    [selectedDay]
  );

  const openSlotsCount = useMemo(
    () => slots.filter((slot) => !isSlotBlocked(selectedDay?.id, slot, booking.barberId)).length,
    [slots, selectedDay, booking.barberId, isSlotBlocked]
  );

  const chosenBarberObj = useMemo(
    () => activeBarbers.find((b) => b.id === booking.barberId) || null,
    [activeBarbers, booking.barberId]
  );

  const scrollRow = (ref, delta) => {
    if (!ref.current) return;
    ref.current.scrollBy({ left: t.dir === 'rtl' ? -delta : delta, behavior: 'smooth' });
  };

  const toggleProductQty = (prod, delta) => {
    setBooking((prev) => {
      const current = { ...(prev.productMap || {}) };
      const nextQty = Math.max(0, Math.min(Number(prod.stock || 0), (current[prod.id] || 0) + delta));
      if (nextQty <= 0) delete current[prod.id];
      else current[prod.id] = nextQty;
      return { ...prev, productMap: current };
    });
  };

  const handleCopyTicket = async () => {
    if (!latestTicket?.id) return;
    try {
      await navigator.clipboard.writeText(latestTicket.id);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  const buildWhatsappHref = () => {
    if (!latestTicket) return '#';
    const digits = normalizePhone(salonConfig.whatsapp || '+21320068346').replace(/\D/g, '');
    const text = `Salam ${salonConfig.salonName}, réservation confirmée !\nTicket: ${latestTicket.id}\nClient: ${latestTicket.clientName}\nDate: ${latestTicket.dateLabel || latestTicket.dateId} à ${latestTicket.time}\nBarbier: ${latestTicket.barberName}\nTotal: ${formatPrice(latestTicket.totalPrice, t.locale)} DZD`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  };

  const phoneValid = isValidPhone(booking.clientPhone);
  const nameValid = String(booking.clientName || '').trim().length >= 2;

  return (
    <main className="max-w-3xl mx-auto px-4 pt-5 pb-32 space-y-6">
      {step >= 1 && step <= 3 && (
        <nav aria-label="Progression" className="flex items-center gap-2 text-xs font-bold">
          {[
            { num: 1, label: t.step1Label },
            { num: 2, label: t.step2Label },
            { num: 3, label: t.step3Label }
          ].map((item, idx) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <React.Fragment key={item.num}>
                <button
                  type="button"
                  disabled={item.num > step}
                  onClick={() => item.num < step && setStep(item.num)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border transition-colors ${
                    active
                      ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                      : done
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                      : 'border-white/10 bg-[#0B0B0D] text-neutral-500 cursor-default'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-extrabold ${
                      active || done ? 'bg-[#00E676] text-[#050505]' : 'bg-white/10 text-neutral-400'
                    }`}
                  >
                    {done ? <Check className="w-3 h-3" /> : item.num}
                  </span>
                  <span>{item.label}</span>
                </button>
                {idx < 2 && <div className="flex-1 h-px bg-white/10" />}
              </React.Fragment>
            );
          })}
        </nav>
      )}

      {step === 1 && (
        <>
          {activeBanners.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" /> {t.packsHeading}
                </h2>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
                {activeBanners.map((ad) => {
                  const isPicked = booking.appliedBannerId === ad.id;
                  const savings = Math.max(0, Number(ad.originalPrice || 0) - Number(ad.price || 0));
                  const titleText = String(getLocalizedField(ad, 'title', lang) || '').replace(/\s*\+\s*/g, ' + ');
                  const subtitleText = String(getLocalizedField(ad, 'subtitle', lang) || '').replace(/\s*\+\s*/g, ' + ');
                  const showSubtitle = subtitleText && subtitleText.toLowerCase() !== titleText.toLowerCase();
                  return (
                    <button
                      key={ad.id}
                      type="button"
                      onClick={() => {
                        setBooking((p) => ({
                          ...p,
                          serviceIds: Array.isArray(ad.serviceIds) ? ad.serviceIds : [],
                          appliedBannerId: ad.id,
                          time: ''
                        }));
                        setStep(2);
                      }}
                      className={`${
                        activeBanners.length === 1 ? 'w-full sm:w-[22rem]' : 'shrink-0 w-[19rem] sm:w-80'
                      } max-w-full overflow-hidden text-start p-4 rounded-3xl bg-[#0B0B0D] border transition-colors flex flex-col justify-between gap-2.5 ${
                        isPicked ? 'border-[#00E676] bg-emerald-500/10' : 'border-emerald-500/30 hover:border-[#00E676]'
                      }`}
                    >
                      <div className="w-full min-w-0 space-y-2">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-[10px] font-extrabold text-[#00E676] truncate">
                            {getLocalizedField(ad, 'badge', lang)}
                          </span>
                          {savings > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#00E676]/15 text-[#00E676] text-[10px] font-extrabold whitespace-nowrap shrink-0">
                              -{formatPrice(savings, t.locale)} DZD
                            </span>
                          )}
                        </div>
                        {ad.image && (
                          <div className="w-full aspect-[2/1] rounded-2xl overflow-hidden bg-black/60 border border-white/10">
                            <img
                              src={ad.image}
                              alt={titleText}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          </div>
                        )}
                        <div className="font-sans text-[15px] sm:text-base font-extrabold leading-snug tracking-tight text-white [overflow-wrap:anywhere]">
                          {titleText}
                        </div>
                        {showSubtitle && (
                          <div className="text-xs text-neutral-400 line-clamp-2 [overflow-wrap:anywhere]">
                            {subtitleText}
                          </div>
                        )}
                      </div>
                      <div className="w-full min-w-0 flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-baseline gap-1.5 min-w-0 flex-wrap">
                          <span className="font-sans text-base sm:text-lg font-extrabold tabular-nums text-[#00E676] whitespace-nowrap">
                            {formatPrice(ad.price, t.locale)} DZD
                          </span>
                          {Number(ad.originalPrice || 0) > Number(ad.price || 0) && (
                            <span className="text-[11px] tabular-nums text-neutral-500 line-through whitespace-nowrap">
                              {formatPrice(ad.originalPrice, t.locale)}
                            </span>
                          )}
                        </div>
                        <span className="px-3.5 py-1.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold whitespace-nowrap shrink-0">
                          {t.bookPack}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#00E676]" /> {t.teamHeading}
              </h2>
              <div className="hidden sm:flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Défiler équipe gauche"
                  onClick={() => scrollRow(barbersScrollRef, -240)}
                  className="p-1 rounded-lg bg-white/5 border border-white/10 text-neutral-300 hover:border-emerald-500/40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Défiler équipe droite"
                  onClick={() => scrollRow(barbersScrollRef, 240)}
                  className="p-1 rounded-lg bg-white/5 border border-white/10 text-neutral-300 hover:border-emerald-500/40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div ref={barbersScrollRef} className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide">
              {activeBarbers.length === 0 ? (
                <div className="w-full p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 text-xs text-neutral-400">
                  {t.noBarbersAvailable || 'Aucun barbier disponible pour le moment.'}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setBooking((p) => ({ ...p, barberId: 'ANY', time: '' }))}
                    className={`shrink-0 w-28 p-3 rounded-3xl border flex flex-col items-center justify-center gap-2 transition-colors ${
                      booking.barberId === 'ANY'
                        ? 'border-[#00E676] bg-emerald-500/10'
                        : 'border-white/10 bg-[#0B0B0D] hover:border-white/25'
                    }`}
                  >
                    <div
                      className={`w-16 h-16 rounded-full flex items-center justify-center border-2 ${
                        booking.barberId === 'ANY'
                          ? 'border-[#00E676] bg-[#00E676]/15 text-[#00E676]'
                          : 'border-white/20 bg-white/5 text-neutral-300'
                      }`}
                    >
                      <Users className="w-7 h-7" />
                    </div>
                    <div className="text-center">
                      <div className="text-[11px] font-extrabold leading-tight">{t.anyBarber}</div>
                    </div>
                  </button>
                  {activeBarbers.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        setBooking((p) => ({
                          ...p,
                          barberId: b.id,
                          time: ''
                        }))
                      }
                      className={`shrink-0 w-28 p-3 rounded-3xl border flex flex-col items-center gap-2 transition-colors ${
                        booking.barberId === b.id
                          ? 'border-[#00E676] bg-emerald-500/10'
                          : 'border-white/10 bg-[#0B0B0D] hover:border-white/25'
                      }`}
                    >
                      <BarberAvatar photo={b.photo} name={b.name} color={b.color} selected={booking.barberId === b.id} />
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: b.color || '#00E676' }} />
                        <span className="truncate">{b.name}</span>
                      </div>
                    </button>
                  ))}
                </>
              )}
            </div>
          </section>

          <section className="space-y-3">
            <h1 className="font-display text-2xl font-extrabold">{t.step1Title}</h1>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                    selectedCategory === cat
                      ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                      : 'bg-[#0B0B0D] border-white/10 text-neutral-300 hover:border-white/25'
                  }`}
                >
                  {cat === 'ALL' ? t.allCategories : cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredServices.map((s) => {
                const picked = booking.serviceIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      setBooking((p) => ({
                        ...p,
                        appliedBannerId: null,
                        serviceIds: picked ? p.serviceIds.filter((i) => i !== s.id) : [...p.serviceIds, s.id],
                        time: ''
                      }))
                    }
                    className={`p-4 rounded-2xl border text-start flex justify-between items-center gap-3 transition-colors ${
                      picked
                        ? 'border-[#00E676] bg-emerald-500/10'
                        : 'border-white/10 bg-[#0B0B0D] hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold flex items-center gap-1.5">
                        {picked && <Check className="w-4 h-4 text-[#00E676] shrink-0" />}
                        <span className="truncate">{getLocalizedField(s, 'name', lang)}</span>
                      </div>
                      <div className="text-xs text-neutral-400 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" /> {s.duration} min
                      </div>
                    </div>
                    <span className="font-display font-extrabold text-[#00E676] shrink-0">
                      {formatPrice(s.price, t.locale)} DZD
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {products.length > 0 && (
            <section className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
                    <Package className="w-4 h-4 text-[#00E676]" /> {t.loungeHeading}
                  </h2>
                  <p className="text-xs text-neutral-400">{t.loungeNote}</p>
                </div>
                <div className="flex gap-1.5">
                  {['ALL', 'Soins', 'Boissons'].map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setLoungeFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        loungeFilter === cat
                          ? 'bg-emerald-500/20 border-[#00E676] text-[#00E676]'
                          : 'bg-[#0B0B0D] border-white/10 text-neutral-400'
                      }`}
                    >
                      {cat === 'ALL' ? t.allCategories : cat}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredProducts.map((p) => {
                  const stock = Number(p.stock || 0);
                  const qty = booking.productMap?.[p.id] || 0;
                  const out = stock <= 0;
                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                        out
                          ? 'border-white/5 bg-[#0B0B0D]/60 opacity-50'
                          : qty > 0
                          ? 'border-[#00E676] bg-emerald-500/10'
                          : 'border-white/10 bg-[#0B0B0D]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{p.name}</div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px]">
                          <span className="text-[#00E676] font-extrabold">
                            {formatPrice(p.price, t.locale)} DZD
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              out ? 'bg-red-500/15 text-red-300' : 'bg-white/5 text-neutral-300'
                            }`}
                          >
                            {out ? t.outOfStock : `${t.inStock} (${stock})`}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {qty > 0 && (
                          <button
                            type="button"
                            aria-label={`Retirer ${p.name}`}
                            onClick={() => toggleProductQty(p, -1)}
                            className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center hover:bg-white/20"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {qty > 0 && <span className="w-5 text-center text-xs font-extrabold">{qty}</span>}
                        <button
                          type="button"
                          disabled={out || qty >= stock}
                          aria-label={`Ajouter ${p.name}`}
                          onClick={() => toggleProductQty(p, 1)}
                          className="w-7 h-7 rounded-lg bg-[#00E676] text-[#050505] flex items-center justify-center disabled:opacity-30"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold hover:border-white/25"
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" /> {t.backBtn}
            </button>
            <div className="text-xs text-neutral-400">
              {totals.dur} min • {selectedServiceObjs.length} {t.servicesCount}
            </div>
          </div>

          <h1 className="font-display text-2xl font-extrabold">{t.step2Title}</h1>

          <div className="space-y-2">
            <div className="text-xs font-bold text-neutral-400">{t.switchBarberQuick}</div>
            <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
              {activeBarbers.length === 0 ? (
                <div className="px-3 py-2 rounded-xl bg-[#0B0B0D] border border-white/10 text-xs text-neutral-400">
                  {t.noBarbersAvailable || 'Aucun barbier disponible pour le moment.'}
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setBooking((p) => ({ ...p, barberId: 'ANY', time: '' }))}
                    className={`shrink-0 px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                      booking.barberId === 'ANY'
                        ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                        : 'bg-[#0B0B0D] border-white/10 text-neutral-300'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" /> {t.anyBarber}
                  </button>
                  {activeBarbers.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBooking((p) => ({ ...p, barberId: b.id, time: '' }))}
                      className={`shrink-0 px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                        booking.barberId === b.id
                          ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                          : 'bg-[#0B0B0D] border-white/10 text-neutral-300'
                      }`}
                    >
                      {b.photo ? (
                        <img
                          src={b.photo}
                          alt={b.name}
                          className="w-4 h-4 rounded-full object-cover shrink-0 border"
                          style={{ borderColor: b.color || '#00E676' }}
                        />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: b.color || '#00E676' }} />
                      )}
                      {b.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#00E676]" /> {t.chooseDate}
              </span>
              <div className="hidden sm:flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Dates précédentes"
                  onClick={() => scrollRow(daysScrollRef, -240)}
                  className="p-1 rounded-lg bg-white/5 border border-white/10 text-neutral-300"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Dates suivantes"
                  onClick={() => scrollRow(daysScrollRef, 240)}
                  className="p-1 rounded-lg bg-white/5 border border-white/10 text-neutral-300"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div ref={daysScrollRef} className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
              {days14.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={d.isClosed}
                  onClick={() => setBooking((p) => ({ ...p, dateId: d.id, time: '' }))}
                  className={`shrink-0 w-20 py-3 rounded-2xl border flex flex-col items-center ${
                    d.isClosed
                      ? 'opacity-30 border-white/5 cursor-not-allowed'
                      : selectedDay?.id === d.id
                      ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                      : 'bg-[#0B0B0D] border-white/10 hover:border-white/25'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase">{d.weekdayShort}</span>
                  <span className="font-display text-xl font-extrabold">{d.dayNum}</span>
                  <span className="text-[10px] opacity-80">{d.monthShort}</span>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-neutral-400">{t.hoursNote}</p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-neutral-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#00E676]" /> {t.chooseTime}
            </div>
            {selectedDay?.isClosed ? (
              <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 text-center text-xs text-neutral-400">
                {t.closedSunday}
              </div>
            ) : openSlotsCount === 0 ? (
              <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 text-center text-xs text-neutral-400">
                {t.noSlotsLeft}
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {slots.map((slot) => {
                  const blocked = isSlotBlocked(selectedDay.id, slot, booking.barberId);
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={blocked}
                      onClick={() => setBooking((p) => ({ ...p, time: slot }))}
                      className={`py-3 rounded-xl border text-xs font-extrabold transition-colors ${
                        blocked
                          ? 'opacity-25 line-through border-white/5 cursor-not-allowed'
                          : booking.time === slot
                          ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                          : 'bg-[#0B0B0D] border-white/15 hover:border-emerald-500/45'
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <form
          onSubmit={(e) => {
            setFormTouched(true);
            submitBooking(e);
          }}
          className="space-y-5"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold hover:border-white/25"
            >
              <ChevronLeft className="w-4 h-4 rtl:rotate-180" /> {t.backBtn}
            </button>
          </div>

          <h1 className="font-display text-2xl font-extrabold">{t.step3Title}</h1>

          <div className="p-4 rounded-2xl bg-[#0B0B0D] border border-emerald-500/30 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#00E676]">
              {t.summaryTitle}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-neutral-300">
              <div>
                <span className="text-neutral-500">{t.switchBarberQuick}: </span>
                <span className="font-bold text-white">
                  {chosenBarberObj ? chosenBarberObj.name : t.anyBarber}
                </span>
              </div>
              <div>
                <span className="text-neutral-500">{t.chooseDate}: </span>
                <span className="font-bold text-white">
                  {selectedDay ? `${selectedDay.weekdayLong} ${selectedDay.dayNum} ${selectedDay.monthShort}` : ''} • {booking.time}
                </span>
              </div>
              <div>
                <span className="text-neutral-500">{t.durationLabel}: </span>
                <span className="font-bold text-white">{totals.dur} min</span>
              </div>
              {appliedBanner && (
                <div>
                  <span className="text-neutral-500">Pack: </span>
                  <span className="font-bold text-[#00E676]">
                    {getLocalizedField(appliedBanner, 'title', lang)}
                  </span>
                </div>
              )}
            </div>
            <div className="border-t border-white/10 pt-2.5 space-y-1 text-xs">
              {selectedServiceObjs.map((s) => (
                <div key={s.id} className="flex justify-between text-neutral-300">
                  <span>{getLocalizedField(s, 'name', lang)} ({s.duration} min)</span>
                  <span>{formatPrice(s.price, t.locale)} DZD</span>
                </div>
              ))}
              {selectedProductObjs.map((p) => (
                <div key={p.id} className="flex justify-between text-neutral-400">
                  <span>{p.name} × {p.qty}</span>
                  <span>{formatPrice(p.price * p.qty, t.locale)} DZD</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 border-t border-white/10 font-display text-base font-extrabold text-[#00E676]">
                <span>Total</span>
                <span>{formatPrice(totals.total, t.locale)} DZD</span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="client-name-input" className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#00E676]" /> {t.fullName}
              </label>
              <input
                id="client-name-input"
                required
                value={booking.clientName}
                onChange={(e) => setBooking((p) => ({ ...p, clientName: e.target.value }))}
                placeholder={t.fullName}
                className="w-full p-3.5 rounded-2xl bg-[#0B0B0D] border border-white/15 focus:border-[#00E676] outline-none text-sm"
              />
              {formTouched && !nameValid && (
                <p className="text-[11px] text-red-400">Minimum 2 caractères requis.</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="client-phone-input" className="text-xs font-bold text-neutral-300 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#00E676]" /> {t.phoneLabel}
              </label>
              <input
                id="client-phone-input"
                required
                dir="ltr"
                type="tel"
                value={booking.clientPhone}
                onChange={(e) => setBooking((p) => ({ ...p, clientPhone: e.target.value }))}
                placeholder="0555 12 34 56"
                className="w-full p-3.5 rounded-2xl bg-[#0B0B0D] border border-white/15 focus:border-[#00E676] outline-none text-sm"
              />
              <p className="text-[11px] text-neutral-500">{t.phoneHint}</p>
              {formTouched && !phoneValid && (
                <p className="text-[11px] text-red-400">Numéro de téléphone invalide.</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submittingBooking}
              className="w-full py-4 rounded-2xl bg-[#00E676] text-[#050505] font-display font-extrabold disabled:opacity-50"
            >
              {submittingBooking
                ? t.submitting
                : `${t.confirmBooking} (${formatPrice(totals.total, t.locale)} DZD)`}
            </button>
          </div>
        </form>
      )}

      {step === 4 && latestTicket && (
        <div className="p-6 rounded-3xl bg-[#0B0B0D] border border-emerald-500/40 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#00E676]/15 border border-[#00E676]/40 text-[#00E676] flex items-center justify-center mx-auto">
            <Check className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-extrabold">{t.bookingConfirmed}</h1>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-black border border-emerald-500/35">
            <span className="text-[11px] text-neutral-400">{t.ticketLabel}:</span>
            <span className="font-mono text-lg font-extrabold text-[#00E676]">{latestTicket.id}</span>
            <button
              type="button"
              onClick={handleCopyTicket}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 text-[11px] font-bold hover:bg-white/20"
            >
              <Copy className="w-3 h-3" /> {copiedCode ? t.copied : t.copyCode}
            </button>
          </div>

          <div className="text-xs text-neutral-300 space-y-1">
            <div className="font-bold text-white">
              {latestTicket.dateLabel || latestTicket.dateId} • {latestTicket.time} • {latestTicket.barberName}
            </div>
            <div className="text-neutral-400">
              {(latestTicket.serviceNames || []).join(' + ')} —{' '}
              <span className="text-[#00E676] font-extrabold">
                {formatPrice(latestTicket.totalPrice, t.locale)} DZD
              </span>
            </div>
            {latestTicket.requestedProducts?.length > 0 && (
              <div className="text-neutral-500">
                Lounge: {latestTicket.requestedProducts.map((p) => `${p.name} ×${p.qty}`).join(', ')}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-center gap-2.5 pt-2">
            <a
              href={buildWhatsappHref()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold"
            >
              <MessageCircle className="w-4 h-4" /> {t.sendWhatsapp}
            </a>
            <a
              href={MAPS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 text-xs font-bold hover:bg-white/15"
            >
              <MapPin className="w-4 h-4 text-[#00E676]" /> {t.openMaps}
            </a>
            <button
              type="button"
              onClick={onOpenMyBookings}
              className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-bold hover:border-white/30"
            >
              {t.myBookings}
            </button>
            <button
              type="button"
              onClick={onResetBooking}
              className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-bold hover:border-[#00E676]/50"
            >
              {t.newBooking}
            </button>
          </div>
        </div>
      )}

      {step >= 1 && step <= 2 && selectedServiceObjs.length > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-40 p-3 bg-[#050505]/95 backdrop-blur-xl border-t border-white/10">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-display text-lg sm:text-xl font-extrabold text-[#00E676]">
                {formatPrice(totals.total, t.locale)} DZD
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                {selectedServiceObjs.length} {t.servicesCount}
                {selectedProductObjs.length > 0 ? ` • ${selectedProductObjs.reduce((s, p) => s + p.qty, 0)} ${t.productsCount}` : ''}
                {` • ${totals.dur} min`}
                {` • ${chosenBarberObj ? chosenBarberObj.name : t.anyBarber}`}
              </div>
            </div>
            <button
              type="button"
              disabled={step === 2 && !booking.time}
              onClick={() => setStep(step === 1 ? 2 : 3)}
              className="px-5 sm:px-6 py-3 rounded-2xl bg-[#00E676] text-[#050505] text-sm font-extrabold disabled:opacity-40 shrink-0"
            >
              {t.continueBtn}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
