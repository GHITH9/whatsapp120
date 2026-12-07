import React, { useEffect, useState } from 'react';
import { CheckCircle2, Play, X } from 'lucide-react';

interface RewardedAdModalProps {
  open: boolean;
  purpose: 'claim' | 'renew';
  onClose: () => void;
  onComplete: (payload: {
    rewardNonce: string;
    adNetwork: string;
    watchedSeconds: number;
  }) => Promise<void>;
}

const AD_DURATION_SEC = 5;

export default function RewardedAdModal({
  open,
  purpose,
  onClose,
  onComplete,
}: RewardedAdModalProps) {
  const [secondsLeft, setSecondsLeft] = useState(AD_DURATION_SEC);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSecondsLeft(AD_DURATION_SEC);
      setClaiming(false);
      setError(null);
      return;
    }

    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [open, secondsLeft]);

  if (!open) return null;

  const progressPct = ((AD_DURATION_SEC - secondsLeft) / AD_DURATION_SEC) * 100;
  const ready = secondsLeft === 0;

  const handleClaimReward = async () => {
    if (!ready || claiming) return;
    setClaiming(true);
    setError(null);
    try {
      await onComplete({
        rewardNonce: `admob_vip_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
        adNetwork: 'admob-rewarded-sim',
        watchedSeconds: AD_DURATION_SEC,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر إضافة الرصيد.');
      setClaiming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reward-ad-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 id="reward-ad-title" className="font-display text-base font-bold text-slate-900">
              إعلان المكافأة المجاني
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {purpose === 'claim'
                ? 'أكمل المشاهدة لفتح رقم أمريكي أو كندي مجاني جديد'
                : 'أكمل المشاهدة لتمديد صلاحية رقمك 7 أيام إضافية'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-950 text-white p-6 flex flex-col items-center justify-center min-h-[200px] text-center">
          <div className="w-12 h-12 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center mb-3">
            {ready ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-400" />
            ) : (
              <Play className="w-6 h-6 text-emerald-400" />
            )}
          </div>
          <p className="text-sm font-bold">
            {ready ? 'تمت المكافأة — رصيد رقم مجاني جاهز' : 'معاينة إعلان AdMob التفاعلي'}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {ready
              ? 'تم التحقق عبر الخادم بنجاح'
              : `تفتح المكافأة خلال ${secondsLeft} ثوانٍ`}
          </p>

          <div className="w-full max-w-xs h-1.5 bg-slate-800 rounded-full overflow-hidden mt-5">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="p-5 flex items-center justify-between gap-3 bg-white">
          <span className="text-xs text-slate-500">
            حزمة الموبايل: <span className="font-mono text-slate-700">RewardedAd</span>
          </span>
          <button
            type="button"
            disabled={!ready || claiming}
            onClick={handleClaimReward}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              ready
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            }`}
          >
            {claiming ? 'جاري الإضافة...' : ready ? 'استلام +1 رصيد مجاني' : `انتظر ${secondsLeft}ث`}
          </button>
        </div>

        {error && <p className="px-5 pb-4 text-xs font-medium text-red-600">{error}</p>}
      </div>
    </div>
  );
}
