import React from 'react';
import { RotateCcw } from 'lucide-react';

export const HBarberLogo = ({ size = 'sm' }) => (
  <div
    className={`${
      size === 'sm' ? 'w-9 h-9 text-lg rounded-xl' : 'w-11 h-11 text-xl rounded-2xl'
    } flex items-center justify-center bg-[#09090B] border border-emerald-500/45 shadow-[0_0_24px_rgba(0,230,118,0.28)] shrink-0`}
  >
    <span className="font-display font-black text-[#00E676]">H</span>
  </div>
);

export const BarberAvatar = ({ photo, name, color = '#00E676', selected = false, size = 'md' }) => {
  const [imgFailed, setImgFailed] = React.useState(false);
  React.useEffect(() => {
    setImgFailed(false);
  }, [photo]);

  const c = color || '#00E676';
  const dim = size === 'sm' ? 'w-11 h-11' : 'w-16 h-16';
  const ring = selected ? 'ring-2 ring-[#00E676] ring-offset-2 ring-offset-[#0B0B0D]' : '';
  if (photo && !imgFailed) {
    return (
      <div
        className={`${dim} ${ring} rounded-full overflow-hidden bg-neutral-900 shrink-0`}
        style={{
          border: `2px solid ${c}`,
          boxShadow: `0 0 16px ${c}44`
        }}
      >
        <img
          src={photo}
          alt={name}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }
  return (
    <div
      className={`${dim} ${ring} rounded-full overflow-hidden flex items-end justify-center shrink-0`}
      style={{
        border: `2px solid ${c}`,
        background: `linear-gradient(180deg, ${c}66 0%, ${c}22 60%, #111114 100%)`,
        boxShadow: `0 0 16px ${c}44`
      }}
    >
      <svg viewBox="0 0 64 64" className="w-full h-full text-white/85" aria-hidden="true">
        <circle cx="32" cy="24" r="11" fill="currentColor" />
        <path d="M12 58c0-11 9-18 20-18s20 7 20 18v6H12v-6z" fill="currentColor" />
      </svg>
    </div>
  );
};

export const StatusBadge = ({ status, t }) => {
  const styles = {
    confirmed: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    arrived: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    cancelled: 'bg-red-500/15 text-red-300 border-red-500/30',
    no_show: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/30'
  };
  const labels = {
    confirmed: t.statusConfirmed,
    arrived: t.statusArrived,
    completed: t.statusCompleted,
    cancelled: t.statusCancelled,
    no_show: t.statusNoShow
  };
  const key = status || 'confirmed';
  return (
    <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${styles[key] || styles.confirmed}`}>
      {labels[key] || key}
    </span>
  );
};

export const PaymentBadge = ({ paymentStatus, t }) => {
  const paid = paymentStatus === 'paid';
  return (
    <span
      className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
        paid
          ? 'bg-[#00E676]/15 text-[#00E676] border-[#00E676]/40'
          : 'bg-orange-500/15 text-orange-300 border-orange-500/30'
      }`}
    >
      {paid ? t.paidBadge : t.unpaidBadge}
    </span>
  );
};

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#050505] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full p-6 rounded-3xl bg-[#0B0B0D] border border-red-500/30 text-center space-y-4">
            <div className="font-display text-xl font-extrabold text-red-300">
              Une erreur inattendue est survenue
            </div>
            <p className="text-xs text-neutral-400">
              {this.state.error?.message || 'Rechargez la page pour restaurer l’interface.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#00E676] text-[#050505] text-xs font-extrabold"
            >
              <RotateCcw className="w-4 h-4" /> Recharger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
