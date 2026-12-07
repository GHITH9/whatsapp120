import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Hash,
  KeyRound,
  MessageSquare,
  Phone,
  PlayCircle,
  Radio,
  UserCheck,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { connectVoipSocket, setMemoryToken, voipApi } from './lib/voipApi';
import AuthModal from './components/AuthGate';
import NumberPickerPanel from './components/NumberPickerPanel';
import SmsWorkspace from './components/SmsWorkspace';
import RewardedAdModal from './components/RewardedAdModal';
import ExpoCodeExplorer from './components/ExpoCodeExplorer';
import TwilioSetupGuide from './components/TwilioSetupGuide';
import TwilioSettingsModal from './components/TwilioSettingsModal';
import type { ServerHealth, UserProfile } from './types/voip';

type TopSection = 'workspace' | 'code' | 'guide';
type WorkspaceTab = 'numbers' | 'inbox';

export default function App() {
  const [section, setSection] = useState<TopSection>('workspace');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('numbers');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [adModalPurpose, setAdModalPurpose] = useState<'claim' | 'renew' | null>(null);
  const [twilioModalOpen, setTwilioModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [numberRefreshTrigger, setNumberRefreshTrigger] = useState(0);

  const fetchHealth = useCallback(() => {
    voipApi
      .health()
      .then(setHealth)
      .catch(() => {});
  }, []);

  const bindSession = useCallback((token: string, profile: UserProfile) => {
    setMemoryToken(token);
    setUser(profile);
    setWorkspaceTab(profile.activeNumber ? 'inbox' : 'numbers');
    setSocket((prev) => {
      prev?.disconnect();
      const s = connectVoipSocket(token);
      s.on('number:updated', (num) => {
        setUser((curr) => (curr ? { ...curr, activeNumber: num } : curr));
      });
      return s;
    });
  }, []);

  // Auto-bootstrap instant VIP session on first load so available numbers appear immediately
  useEffect(() => {
    fetchHealth();
    voipApi
      .guestSession()
      .then((res) => bindSession(res.token, res.user))
      .catch(() => {});
  }, [fetchHealth, bindSession]);

  useEffect(() => {
    return () => {
      socket?.disconnect();
    };
  }, [socket]);

  const handleAdCompleted = async (payload: {
    rewardNonce: string;
    adNetwork: string;
    watchedSeconds: number;
  }) => {
    const res = await voipApi.redeemAdReward(payload);
    if (adModalPurpose === 'renew' && res.user.activeNumber) {
      const renewed = await voipApi.renewNumber();
      setUser(renewed.user);
    } else {
      setUser(res.user);
    }
  };

  const handleRenewDirect = async () => {
    if (!user?.activeNumber) return;
    setActionError(null);
    if (user.adCredits < 1) {
      setAdModalPurpose('renew');
      return;
    }
    try {
      const res = await voipApi.renewNumber();
      setUser(res.user);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذّر التجديد.');
    }
  };

  const handleReleaseLine = async () => {
    setActionError(null);
    try {
      const res = await voipApi.releaseNumber();
      setUser(res.user);
      setWorkspaceTab('numbers');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذّر تغيير الرقم.');
    }
  };

  const handleCopyActiveNumber = async () => {
    if (!user?.activeNumber) return;
    await navigator.clipboard.writeText(user.activeNumber.phoneNumber);
    setCopiedPhone(true);
    window.setTimeout(() => setCopiedPhone(false), 1800);
  };

  const daysRemaining = user?.activeNumber
    ? Math.max(
        0,
        Math.ceil(
          (new Date(user.activeNumber.expiresAt).getTime() - Date.now()) / (24 * 3600 * 1000)
        )
      )
    : 0;

  const activeMode = health?.mode || 'sandbox';
  const isLiveMode = Boolean(health?.liveConfigured || activeMode === 'telnyx' || activeMode === 'twilio');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-16 md:pb-0" dir="rtl">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 h-14 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setSection('workspace');
            }}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            تكست برو VIP
          </a>

          {/* Zone 2: Clean single-line navigation */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => {
                setSection('workspace');
                setWorkspaceTab('numbers');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'workspace' && workspaceTab === 'numbers'
                  ? 'text-emerald-700 font-bold border-b-2 border-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              الأرقام العالمية
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('workspace');
                setWorkspaceTab('inbox');
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'workspace' && workspaceTab === 'inbox'
                  ? 'text-emerald-700 font-bold border-b-2 border-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              صندوق الرسائل والأكواد
            </button>
            <button
              type="button"
              onClick={() => setSection('code')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'code'
                  ? 'text-emerald-700 font-bold border-b-2 border-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              أكواد التطبيق
            </button>
            <button
              type="button"
              onClick={() => setSection('guide')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === 'guide'
                  ? 'text-emerald-700 font-bold border-b-2 border-emerald-600'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              دليل الربط
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setTwilioModalOpen(true)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>ربط الأرقام الحقيقية API</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Clear Mode Status Banner: Demo Mode vs Telnyx Live / Twilio Live */}
        {section === 'workspace' && (
          <div
            className={`mb-6 rounded-2xl border p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              isLiveMode
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-amber-50 border-amber-200'
            }`}
          >
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              {isLiveMode ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
              )}
              <div className="min-w-0">
                <p
                  className={`text-xs sm:text-sm font-bold ${
                    isLiveMode ? 'text-emerald-900' : 'text-amber-900'
                  }`}
                >
                  {activeMode === 'telnyx'
                    ? `الوضع الحقيقي المتصل (Telnyx Live) · ${health?.maskedTelnyxKey || ''}`
                    : activeMode === 'twilio'
                    ? `الوضع الحقيقي المتصل (Twilio) · ${health?.maskedSid || ''}`
                    : 'وضع المحاكاة التجريبي (Demo Mode — أرقام محاكاة)'}
                </p>
                <p
                  className={`text-xs mt-0.5 ${
                    isLiveMode ? 'text-emerald-800' : 'text-amber-800'
                  }`}
                >
                  {activeMode === 'telnyx'
                    ? 'متصل مباشرة بـ Telnyx API v2؛ أرقامك متاحة للاستخدام الفوري ويتم سحب رسائل SMS الواردة عند التحديث أو عبر الويب هوك.'
                    : activeMode === 'twilio'
                    ? 'متصل بحساب Twilio الحقيقي؛ جميع رسائل SMS والمكالمات الصوتية الواردة من واتساب تصل مباشرة هنا.'
                    : 'تعمل الأرقام الحالية في وضع المحاكاة الفورية للتجربة. لاستقبال أكواد واتساب الحقيقية، اربط مفتاح Telnyx (مفتاح واحد) أو Twilio.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTwilioModalOpen(true)}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                isLiveMode
                  ? 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {isLiveMode ? 'إدارة اتصال API' : 'تفعيل الوضع الحقيقي API'}
            </button>
          </div>
        )}

        {section === 'code' ? (
          <ExpoCodeExplorer />
        ) : section === 'guide' ? (
          <TwilioSetupGuide
            webhookUrl={health?.webhookUrl || 'https://your-domain.com/webhooks/telnyx/sms'}
            twilioConfigured={isLiveMode}
            onOpenApiModal={() => setTwilioModalOpen(true)}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Sidebar */}
            <aside className="lg:col-span-4 xl:col-span-3 space-y-4">
              {/* Active Virtual Number Card */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-500">خطك الدولي</span>
                  <span className="text-xs font-semibold text-slate-500">
                    {activeMode === 'telnyx'
                      ? 'Telnyx Live'
                      : activeMode === 'twilio'
                      ? 'Twilio Live'
                      : 'وضع المحاكاة التجريبي'}
                  </span>
                </div>

                {user?.activeNumber ? (
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        dir="ltr"
                        className="font-mono text-lg font-bold text-slate-900 tabular-nums"
                      >
                        {user.activeNumber.formattedNumber}
                      </p>
                      <button
                        type="button"
                        onClick={handleCopyActiveNumber}
                        aria-label="نسخ الرقم"
                        className="min-h-[36px] px-2.5 flex items-center justify-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        {copiedPhone ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>تم</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>نسخ</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      {user.activeNumber.flag || '🌐'}{' '}
                      {user.activeNumber.countryNameAr || user.activeNumber.locality} · متبقي{' '}
                      {daysRemaining} أيام
                    </p>

                    <div className="mt-4 pt-4 border-t border-slate-100 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleRenewDirect}
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span>تجديد (+7 أيام)</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleReleaseLine}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        تغيير الرقم
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Phone className="w-4 h-4 text-emerald-600" />
                      <span className="text-sm font-bold">اختر رقمك من القائمة</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      اختر رقماً من أي دولة مجاناً للبدء في استقبال أكواد واتساب.
                    </p>
                  </div>
                )}

                {actionError && (
                  <p className="mt-3 text-xs font-medium text-red-600">{actionError}</p>
                )}
              </div>

              {/* Navigation Switcher */}
              <div className="bg-white border border-slate-200 rounded-2xl p-2 space-y-1">
                <button
                  type="button"
                  onClick={() => setWorkspaceTab('numbers')}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                    workspaceTab === 'numbers'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Hash className="w-4 h-4" />
                  <span>قائمة الأرقام العالمية المجانية</span>
                </button>

                <button
                  type="button"
                  onClick={() => setWorkspaceTab('inbox')}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-colors cursor-pointer ${
                    workspaceTab === 'inbox'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>صندوق الرسائل والأكواد</span>
                </button>
              </div>

              {/* Account & Credits Summary */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {user?.name || 'عضو VIP'}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      الرصيد: {user?.adCredits ?? 1} رقم مجاني
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>حسابي</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setAdModalPurpose(user?.activeNumber ? 'renew' : 'claim')}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PlayCircle className="w-4 h-4 text-emerald-600" />
                  <span>احصل على رصيد مجاني (إعلان 5ث)</span>
                </button>
              </div>
            </aside>

            {/* Main Workspace Panel */}
            <section className="lg:col-span-8 xl:col-span-9">
              {workspaceTab === 'inbox' && user ? (
                <SmsWorkspace
                  user={user}
                  socket={socket}
                  onUserUpdated={setUser}
                  onGoToNumberPicker={() => setWorkspaceTab('numbers')}
                  onRenewLine={handleRenewDirect}
                  onReleaseLine={handleReleaseLine}
                />
              ) : (
                <NumberPickerPanel
                  user={user}
                  onUserUpdated={setUser}
                  onRequireRewardAd={(purpose) => setAdModalPurpose(purpose)}
                  onClaimSuccess={() => setWorkspaceTab('inbox')}
                  refreshTrigger={numberRefreshTrigger}
                />
              )}
            </section>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="التنقل السريع"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-4 items-center px-1"
      >
        <button
          type="button"
          onClick={() => {
            setSection('workspace');
            setWorkspaceTab('numbers');
          }}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            section === 'workspace' && workspaceTab === 'numbers'
              ? 'text-emerald-600'
              : 'text-slate-500'
          }`}
        >
          <Hash className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">الأرقام</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSection('workspace');
            setWorkspaceTab('inbox');
          }}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            section === 'workspace' && workspaceTab === 'inbox'
              ? 'text-emerald-600'
              : 'text-slate-500'
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">الأكواد</span>
        </button>

        <button
          type="button"
          onClick={() => setSection('code')}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            section === 'code' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <Code2 className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">الأكواد البرمجية</span>
        </button>

        <button
          type="button"
          onClick={() => setSection('guide')}
          className={`min-h-[44px] flex flex-col items-center justify-center ${
            section === 'guide' ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          <Radio className="w-5 h-5" />
          <span className="text-[10px] font-bold mt-0.5">دليل الربط</span>
        </button>
      </nav>

      {/* Modals */}
      <RewardedAdModal
        open={Boolean(adModalPurpose)}
        purpose={adModalPurpose || 'claim'}
        onClose={() => setAdModalPurpose(null)}
        onComplete={handleAdCompleted}
      />

      <TwilioSettingsModal
        open={twilioModalOpen}
        health={health}
        onClose={() => setTwilioModalOpen(false)}
        onStatusUpdated={() => {
          fetchHealth();
          setNumberRefreshTrigger((n) => n + 1);
        }}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={bindSession}
      />
    </div>
  );
}
