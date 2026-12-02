import React, { useState } from 'react';
import { Calendar, ChevronLeft, Clock, Search, Trash2, Edit3 } from 'lucide-react';
import { PaymentBadge, StatusBadge } from '../shared/CommonUI.jsx';
import { formatPrice, getSlotsForDay, resolveLookupQuery } from '../../utils/salon.js';

export default function MyBookingsView({
  t,
  bookings,
  days14,
  activeBarbers,
  isSlotBlocked,
  onLookup,
  onCancel,
  onReschedule,
  onBack
}) {
  const [ticketCode, setTicketCode] = useState('');
  const [phone, setPhone] = useState('');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [inputError, setInputError] = useState('');
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [editingRes, setEditingRes] = useState(null);
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('');
  const [reschedBarber, setReschedBarber] = useState('');
  const [busyId, setBusyId] = useState(null);

  const handleSearch = async (e) => {
    e.preventDefault();
    const resolved = resolveLookupQuery({ ticketCode, phone });
    if (resolved.error === 'EMPTY_LOOKUP') {
      setInputError(t.lookupEmptyError);
      return;
    }
    if (resolved.error) {
      setInputError(t.lookupInvalidInput);
      return;
    }
    setInputError('');
    setSearching(true);
    setHasSearched(true);
    try {
      await onLookup(resolved);
    } finally {
      setSearching(false);
    }
  };

  const openReschedule = (r) => {
    setEditingRes(r);
    setReschedDate(r.dateId);
    setReschedTime('');
    setReschedBarber(r.barberId);
  };

  const selectedDayObj = days14.find((d) => d.id === reschedDate) || days14.find((d) => !d.isClosed) || days14[0];
  const daySlots = selectedDayObj ? getSlotsForDay(selectedDayObj.dayOfWeek) : [];

  return (
    <main className="max-w-2xl mx-auto px-4 py-6 pb-20 space-y-6">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold hover:border-white/25"
        >
          <ChevronLeft className="w-4 h-4 rtl:rotate-180" /> {t.backToSite}
        </button>
      </div>

      <div className="space-y-1">
        <h1 className="font-display text-2xl font-extrabold">{t.lookupTitle}</h1>
        <p className="text-xs text-neutral-400">{t.lookupSub}</p>
      </div>

      <form onSubmit={handleSearch} noValidate className="p-4 rounded-2xl bg-[#0B0B0D] border border-white/10 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
          <div>
            <label htmlFor="lookup-phone" className="block text-[11px] font-bold text-neutral-400 mb-1">
              {t.phoneLabel}
            </label>
            <input
              id="lookup-phone"
              dir="ltr"
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (inputError) setInputError('');
              }}
              placeholder="0555 12 34 56"
              className="w-full p-3 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-sm"
            />
          </div>
          <div className="flex items-center justify-center sm:pb-3">
            <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] font-extrabold uppercase tracking-wider text-neutral-400">
              {t.orLabel}
            </span>
          </div>
          <div>
            <label htmlFor="lookup-code" className="block text-[11px] font-bold text-neutral-400 mb-1">
              {t.ticketLabel}
            </label>
            <input
              id="lookup-code"
              dir="ltr"
              value={ticketCode}
              onChange={(e) => {
                setTicketCode(e.target.value.toUpperCase());
                if (inputError) setInputError('');
              }}
              placeholder={t.ticketPlaceholder}
              className="w-full p-3 rounded-xl bg-black border border-white/15 focus:border-[#00E676] outline-none text-sm font-mono uppercase"
            />
          </div>
        </div>
        {inputError && <p className="text-xs text-red-400 font-medium">{inputError}</p>}
        <button
          type="submit"
          disabled={searching}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-50"
        >
          <Search className="w-3.5 h-3.5" /> {searching ? '...' : t.lookupBtn}
        </button>
      </form>

      {bookings.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[#0B0B0D] border border-white/10 text-center text-xs text-neutral-400">
          {hasSearched ? t.noBookingsFound : t.noBookings}
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((r) => {
            const locked = r.paymentStatus === 'paid' || r.status === 'cancelled' || r.status === 'completed';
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
                      {r.dateLabel || r.dateId} • {r.time} ({r.barberName})
                    </div>
                    {r.serviceNames?.length > 0 && (
                      <div className="text-xs text-neutral-400">{r.serviceNames.join(' + ')}</div>
                    )}
                  </div>
                  <div className="font-display text-lg font-extrabold text-[#00E676]">
                    {formatPrice(r.totalPrice, t.locale)} DZD
                  </div>
                </div>

                {!locked && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => openReschedule(r)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold hover:border-emerald-500/40"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#00E676]" /> {t.rescheduleBtn}
                    </button>
                    {confirmCancelId === r.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === r.id}
                          onClick={async () => {
                            setBusyId(r.id);
                            try {
                              await onCancel(r);
                              setConfirmCancelId(null);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-red-500 text-white text-xs font-extrabold disabled:opacity-40"
                        >
                          {t.confirmBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold"
                        >
                          {t.backBtn}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(r.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {t.cancelBooking}
                      </button>
                    )}
                  </div>
                )}

                {editingRes?.id === r.id && (
                  <div className="p-3.5 rounded-xl bg-black/70 border border-emerald-500/30 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {activeBarbers.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setReschedBarber(b.id);
                            setReschedTime('');
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                            reschedBarber === b.id
                              ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                              : 'bg-[#0B0B0D] border-white/10 text-neutral-300'
                          }`}
                        >
                          {b.name}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                      {days14.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          disabled={d.isClosed}
                          onClick={() => {
                            setReschedDate(d.id);
                            setReschedTime('');
                          }}
                          className={`shrink-0 px-3 py-2 rounded-xl border text-center ${
                            d.isClosed
                              ? 'opacity-30 border-white/5'
                              : reschedDate === d.id
                              ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                              : 'bg-[#0B0B0D] border-white/10'
                          }`}
                        >
                          <div className="text-[10px] font-bold uppercase">{d.weekdayShort}</div>
                          <div className="text-sm font-extrabold">{d.dayNum}</div>
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                      {daySlots.map((slot) => {
                        const blocked = isSlotBlocked(reschedDate, slot, reschedBarber, r.id, r.totalDuration || 30);
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={blocked}
                            onClick={() => setReschedTime(slot)}
                            className={`py-2 rounded-lg border text-[11px] font-bold ${
                              blocked
                                ? 'opacity-25 line-through border-white/5'
                                : reschedTime === slot
                                ? 'bg-[#00E676] text-[#050505] border-[#00E676]'
                                : 'bg-[#0B0B0D] border-white/15'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingRes(null)}
                        className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold"
                      >
                        {t.backBtn}
                      </button>
                      <button
                        type="button"
                        disabled={!reschedTime || busyId === r.id}
                        onClick={async () => {
                          setBusyId(r.id);
                          try {
                            await onReschedule(r, { newDateId: reschedDate, newTime: reschedTime, newBarberId: reschedBarber });
                            setEditingRes(null);
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold disabled:opacity-40"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <Clock className="w-3.5 h-3.5" />
                        {t.saveReschedule}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
