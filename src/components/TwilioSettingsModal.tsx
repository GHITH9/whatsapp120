import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Lock, PowerOff, X } from 'lucide-react';
import { voipApi } from '../lib/voipApi';
import type { ServerHealth } from '../types/voip';

interface ApiSettingsModalProps {
  open: boolean;
  health: ServerHealth | null;
  onClose: () => void;
  onStatusUpdated: () => void;
}

type ProviderTab = 'telnyx' | 'twilio';

export default function TwilioSettingsModal({
  open,
  health,
  onClose,
  onStatusUpdated,
}: ApiSettingsModalProps) {
  const [selectedProvider, setSelectedProvider] = useState<ProviderTab>('telnyx');

  // Telnyx state
  const [telnyxApiKey, setTelnyxApiKey] = useState('');
  const [messagingProfileId, setMessagingProfileId] = useState('');

  // Twilio state
  const [accountSid, setAccountSid] = useState('');
  const [authToken, setAuthToken] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      if (health?.mode === 'twilio') setSelectedProvider('twilio');
      else setSelectedProvider('telnyx');
      setError(null);
      setSuccessMsg(null);
    }
  }, [open, health?.mode]);

  if (!open) return null;

  const handleConnectTelnyx = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await voipApi.connectTelnyx({
        apiKey: telnyxApiKey.trim(),
        messagingProfileId: messagingProfileId.trim() || undefined,
      });
      setTelnyxApiKey('');
      setMessagingProfileId('');
      const ownedCount = res.ownedNumbers?.length || 0;
      setSuccessMsg(
        ownedCount > 0
          ? `تم التفعيل بنجاح (${res.maskedTelnyxKey}) · الوضع الحقيقي المتصل (Telnyx Live) · تم جلب ${ownedCount} رقم نشط من حسابك.`
          : `تم التفعيل بنجاح (${res.maskedTelnyxKey}) · الوضع الآن: الوضع الحقيقي المتصل (Telnyx Live).`
      );
      onStatusUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر التحقق من مفتاح Telnyx API v2.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnectTelnyx = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await voipApi.disconnectTelnyx();
      setSuccessMsg('تم فصل Telnyx والرجوع إلى وضع المحاكاة التجريبي.');
      onStatusUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر فصل Telnyx.');
    } finally {
      setSaving(false);
    }
  };

  const handleConnectTwilio = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await voipApi.connectTwilio({
        accountSid: accountSid.trim(),
        authToken: authToken.trim(),
      });
      setAccountSid('');
      setAuthToken('');
      setSuccessMsg(`تم التفعيل بنجاح (${res.maskedSid}) · الوضع الآن: أرقام Twilio الحقيقية.`);
      onStatusUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر التحقق من بيانات Twilio.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnectTwilio = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await voipApi.disconnectTwilio();
      setSuccessMsg('تم فصل Twilio والرجوع إلى الوضع التجريبي.');
      onStatusUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر فصل الاتصال.');
    } finally {
      setSaving(false);
    }
  };

  const activeModeLabel =
    health?.mode === 'telnyx'
      ? `الوضع الحقيقي المتصل (Telnyx Live · ${health.maskedTelnyxKey})`
      : health?.mode === 'twilio'
      ? `الوضع الحقيقي المتصل (Twilio · ${health.maskedSid})`
      : 'وضع المحاكاة التجريبي (Demo Sandbox)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-settings-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 id="api-settings-title" className="font-display text-lg font-bold text-slate-900">
              ربط الأرقام الحقيقية API
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              اختر مزود الاتصالات المباشر للتحول إلى الأرقام الحقيقية واستقبال رسائل واتساب
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Provider Switcher: Telnyx (مفتاح واحد) vs Twilio */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setSelectedProvider('telnyx');
                setError(null);
                setSuccessMsg(null);
              }}
              className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                selectedProvider === 'telnyx'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Telnyx (مفتاح واحد)
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedProvider('twilio');
                setError(null);
                setSuccessMsg(null);
              }}
              className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                selectedProvider === 'twilio'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Twilio
            </button>
          </div>

          {/* Current Mode Status */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500">الحالة الحالية للاتصال</p>
              <p className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    health?.liveConfigured ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                />
                <span className="truncate">{activeModeLabel}</span>
              </p>
            </div>

            {selectedProvider === 'telnyx' && health?.telnyxConfigured && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDisconnectTelnyx}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-700 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <PowerOff className="w-3.5 h-3.5" />
                <span>فصل Telnyx</span>
              </button>
            )}

            {selectedProvider === 'twilio' && health?.twilioConfigured && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDisconnectTwilio}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-700 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <PowerOff className="w-3.5 h-3.5" />
                <span>فصل Twilio</span>
              </button>
            )}
          </div>

          {selectedProvider === 'telnyx' ? (
            <form onSubmit={handleConnectTelnyx} className="space-y-4">
              <div>
                <label
                  htmlFor="telnyx-api-key"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Telnyx API Key (v2)
                </label>
                <input
                  id="telnyx-api-key"
                  type="password"
                  dir="ltr"
                  required
                  value={telnyxApiKey}
                  onChange={(e) => setTelnyxApiKey(e.target.value)}
                  placeholder="KEY018F..."
                  className="w-full h-11 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  يبدأ المفتاح عادةً بـ <span dir="ltr" className="font-mono">KEY</span> من لوحة تحكم
                  Telnyx Portal → API Keys.
                </p>
              </div>

              <div>
                <label
                  htmlFor="telnyx-profile-id"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Messaging Profile ID <span className="text-slate-400 font-normal">(اختياري)</span>
                </label>
                <input
                  id="telnyx-profile-id"
                  type="text"
                  dir="ltr"
                  value={messagingProfileId}
                  onChange={(e) => setMessagingProfileId(e.target.value)}
                  placeholder="40018a... (يتم اكتشافه تلقائياً إن تُرك فارغاً)"
                  className="w-full h-11 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  <span>رابط Telnyx Webhook (اختياري مع السحب المباشر):</span>
                </p>
                <p dir="ltr" className="font-mono text-[11px] text-slate-700 break-all">
                  {health?.telnyxWebhookUrl || 'https://your-domain.com/webhooks/telnyx/sms'}
                </p>
                <p className="text-[11px] text-slate-500">
                  عند الضغط على «تحديث الرسائل»، يتم سحب رسائل SMS الواردة مباشرة من Telnyx API.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  <span>يُحفظ المفتاح على الخادم فقط</span>
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    إغلاق
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'جاري التحقق...' : 'حفظ وتفعيل Telnyx Live'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleConnectTwilio} className="space-y-4">
              <div>
                <label
                  htmlFor="twilio-sid"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Twilio Account SID
                </label>
                <input
                  id="twilio-sid"
                  type="text"
                  dir="ltr"
                  required
                  value={accountSid}
                  onChange={(e) => setAccountSid(e.target.value)}
                  placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full h-11 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div>
                <label
                  htmlFor="twilio-token"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Twilio Auth Token
                </label>
                <input
                  id="twilio-token"
                  type="password"
                  dir="ltr"
                  required
                  value={authToken}
                  onChange={(e) => setAuthToken(e.target.value)}
                  placeholder="••••••••••••••••••••••••••••••••"
                  className="w-full h-11 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  <span>رابط استقبال رسائل الويب هوك (Webhook URL):</span>
                </p>
                <p dir="ltr" className="font-mono text-[11px] text-slate-700 break-all">
                  {health?.webhookUrl || 'https://your-domain.com/webhooks/twilio/sms'}
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                  {successMsg}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  <span>تُحفظ المفاتيح على الخادم فقط</span>
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    إغلاق
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {saving ? 'جاري التحقق...' : 'حفظ وتفعيل Twilio'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
