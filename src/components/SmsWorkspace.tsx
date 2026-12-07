import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  MessageSquarePlus,
  PhoneCall,
  PhoneIncoming,
  PlayCircle,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { voipApi } from '../lib/voipApi';
import type { SmsMessage, SmsThread, UserProfile } from '../types/voip';

interface SmsWorkspaceProps {
  user: UserProfile;
  socket: Socket | null;
  onUserUpdated: (user: UserProfile) => void;
  onGoToNumberPicker: () => void;
  onRenewLine: () => void;
  onReleaseLine: () => void;
}

export default function SmsWorkspace({
  user,
  socket,
  onUserUpdated,
  onGoToNumberPicker,
  onRenewLine,
  onReleaseLine,
}: SmsWorkspaceProps) {
  const [threads, setThreads] = useState<SmsThread[]>([]);
  const [selectedContact, setSelectedContact] = useState<string | null>(null);
  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [voiceLogs, setVoiceLogs] = useState<SmsMessage[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingChat, setLoadingChat] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(Date.now());
  const [nowTick, setNowTick] = useState<number>(Date.now());
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedNumber, setCopiedNumber] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [newRecipient, setNewRecipient] = useState('');
  const [newBody, setNewBody] = useState('');
  const [simulatingChannel, setSimulatingChannel] = useState<'sms' | 'voice' | null>(null);
  const [togglingVoice, setTogglingVoice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const selectedContactRef = useRef<string | null>(null);

  useEffect(() => {
    selectedContactRef.current = selectedContact;
  }, [selectedContact]);

  // Unified refresh/poll calling GET /api/messages (returns threads, messages, voiceLogs)
  const syncInbox = useCallback(async (isManual = false) => {
    if (!user.activeNumber) return;
    if (isManual) setRefreshing(true);
    try {
      const res = await voipApi.getMessages();
      setThreads(res.threads);
      setVoiceLogs(res.voiceLogs || []);
      setLastUpdatedAt(Date.now());

      const activeContact = selectedContactRef.current;
      const targetContact =
        activeContact && res.threads.some((t) => t.contactNumber === activeContact)
          ? activeContact
          : res.threads[0]?.contactNumber || null;

      if (targetContact) {
        if (!activeContact) {
          setSelectedContact(targetContact);
        }
        const filtered = res.messages.filter((m) => m.contactNumber === targetContact);
        setMessages(filtered);
      } else {
        setMessages([]);
      }
    } catch {
      // Ignore transient background poll errors
    } finally {
      setLoadingThreads(false);
      if (isManual) {
        window.setTimeout(() => setRefreshing(false), 350);
      }
    }
  }, [user.activeNumber]);

  const loadMessages = useCallback(async (contact: string) => {
    setLoadingChat(true);
    try {
      const res = await voipApi.getThreadMessages(contact);
      setMessages(res.messages);
    } catch {
      setMessages([]);
    } finally {
      setLoadingChat(false);
    }
  }, []);

  // Initial load + 5-second automatic background polling
  useEffect(() => {
    if (!user.activeNumber) {
      setThreads([]);
      setSelectedContact(null);
      setMessages([]);
      setVoiceLogs([]);
      setLoadingThreads(false);
      return;
    }

    syncInbox(false);
    const pollTimer = window.setInterval(() => {
      syncInbox(false);
    }, 5000);

    return () => window.clearInterval(pollTimer);
  }, [user.activeNumber?.phoneNumber, syncInbox]);

  // Update relative "آخر تحديث: الآن" clock cleanly
  useEffect(() => {
    const tickTimer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 4000);
    return () => window.clearInterval(tickTimer);
  }, []);

  useEffect(() => {
    if (selectedContact && user.activeNumber) {
      loadMessages(selectedContact);
    }
  }, [selectedContact, user.activeNumber?.phoneNumber, loadMessages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Real-time Socket.IO listener for incoming Twilio/Sandbox SMS & Voice OTPs
  useEffect(() => {
    if (!socket) return;

    const handleRealtimeMessage = (msg: SmsMessage) => {
      setLastUpdatedAt(Date.now());
      syncInbox(false);
      setSelectedContact((current) => {
        if (!current || current !== msg.contactNumber) {
          setMessages([msg]);
          return msg.contactNumber;
        }
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        return current;
      });
    };

    socket.on('sms:received', handleRealtimeMessage);
    socket.on('sms:sent', handleRealtimeMessage);
    return () => {
      socket.off('sms:received', handleRealtimeMessage);
      socket.off('sms:sent', handleRealtimeMessage);
    };
  }, [socket, syncInbox]);

  const copyValue = async (id: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleCopyActiveNumber = async () => {
    if (!user.activeNumber) return;
    await navigator.clipboard.writeText(user.activeNumber.phoneNumber);
    setCopiedNumber(true);
    window.setTimeout(() => setCopiedNumber(false), 1800);
  };

  const handleToggleVoiceOtp = async () => {
    if (!user.activeNumber || togglingVoice) return;
    setTogglingVoice(true);
    setError(null);
    try {
      const currentEnabled = user.activeNumber.voiceOtpEnabled !== false;
      const res = await voipApi.toggleVoiceOtp(!currentEnabled);
      onUserUpdated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تحديث إعداد المكالمات الصوتية.');
    } finally {
      setTogglingVoice(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContact || !draft.trim() || sending) return;
    const text = draft.trim();
    setSending(true);
    setDraft('');
    setError(null);
    try {
      const res = await voipApi.sendSms(selectedContact, text);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      syncInbox(false);
    } catch (err) {
      setDraft(text);
      setError(err instanceof Error ? err.message : 'تعذّر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  };

  const handleSendCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecipient.trim() || !newBody.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await voipApi.sendSms(newRecipient.trim(), newBody.trim());
      setComposeOpen(false);
      setNewRecipient('');
      setNewBody('');
      setSelectedContact(res.message.contactNumber);
      setMessages([res.message]);
      syncInbox(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  };

  const handleSimulateOtp = async (channel: 'sms' | 'voice') => {
    setSimulatingChannel(channel);
    setError(null);
    try {
      await voipApi.simulateInboundOtp({ channel });
      await syncInbox(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر محاكاة وصول الكود.');
    } finally {
      setSimulatingChannel(null);
    }
  };

  if (!user.activeNumber) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
        <h2 className="font-display text-xl font-bold text-slate-900">
          صندوق الرسائل والأكواد
        </h2>
        <p className="text-sm text-slate-500 mt-2 max-w-md mx-auto">
          اختر رقماً دولياً مجانياً أولاً لتتمكن من نسخه إلى واتساب واستقبال أكواد SMS أو المكالمات
          الصوتية الفورية هنا.
        </p>
        <button
          type="button"
          onClick={onGoToNumberPicker}
          className="mt-6 min-h-[44px] px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
        >
          استعراض الأرقام العالمية المجانية
        </button>
      </div>
    );
  }

  const daysRemaining = Math.max(
    0,
    Math.ceil(
      (new Date(user.activeNumber.expiresAt).getTime() - Date.now()) / (24 * 3600 * 1000)
    )
  );
  const latestOtpThread = threads.find((t) => Boolean(t.latestOtp));
  const voiceEnabled = user.activeNumber.voiceOtpEnabled !== false;
  const elapsedSec = Math.max(0, Math.floor((nowTick - lastUpdatedAt) / 1000));
  const lastUpdatedLabel =
    elapsedSec < 12
      ? 'آخر تحديث: الآن'
      : `آخر تحديث: ${new Date(lastUpdatedAt).toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}`;

  return (
    <div className="space-y-4">
      {/* Top Active Number Bar + Manual Refresh + Polling Indicator */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500">
              صندوق الرسائل والأكواد · {user.activeNumber.flag || '🌐'}{' '}
              {user.activeNumber.countryNameAr || user.activeNumber.locality} ({daysRemaining}{' '}
              أيام متبقية)
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <p
                dir="ltr"
                className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums"
              >
                {user.activeNumber.formattedNumber}
              </p>
              <button
                type="button"
                onClick={handleCopyActiveNumber}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedNumber ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>تم نسخ الرقم</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>نسخ الرقم</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Refresh SMS + Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => syncInbox(true)}
              disabled={refreshing}
              className="min-h-[44px] px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 text-emerald-700 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>{refreshing ? 'جاري التحديث...' : 'تحديث الرسائل'}</span>
            </button>

            <button
              type="button"
              disabled={simulatingChannel !== null}
              onClick={() => handleSimulateOtp('sms')}
              className="min-h-[44px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>
                {simulatingChannel === 'sms'
                  ? 'جاري إرسال الكود...'
                  : 'محاكاة وصول كود واتساب الآن'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="min-h-[44px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>رسالة جديدة</span>
            </button>

            <button
              type="button"
              onClick={onRenewLine}
              className="min-h-[44px] px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PlayCircle className="w-4 h-4" />
              <span>تجديد (+7 أيام)</span>
            </button>

            <button
              type="button"
              onClick={onReleaseLine}
              className="min-h-[44px] px-3.5 py-2.5 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>تغيير الرقم</span>
            </button>
          </div>
        </div>

        {/* Polling Timestamp & Voice Call OTP Toggle Bar */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
            <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="font-semibold text-slate-700">{lastUpdatedLabel}</span>
            <span>· تحديث تلقائي كل 5 ثوانٍ</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={voiceEnabled}
              disabled={togglingVoice}
              onClick={handleToggleVoiceOtp}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                voiceEnabled
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
              <span>استقبال كود عبر مكالمة صوتية</span>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  voiceEnabled ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {voiceEnabled ? 'مفعّل' : 'متوقف'}
              </span>
            </button>

            <button
              type="button"
              disabled={simulatingChannel !== null || !voiceEnabled}
              onClick={() => handleSimulateOtp('voice')}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {simulatingChannel === 'voice' ? 'جاري تفريغ المكالمة...' : 'تجربة مكالمة صوتية'}
              </span>
            </button>
          </div>
        </div>

        {/* Highlighted Latest WhatsApp OTP Banner when received */}
        {latestOtpThread?.latestOtp && (
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-emerald-600 shrink-0" />
              <p className="text-sm font-bold text-slate-900">
                كود واتساب الخاص بك:{' '}
                <span dir="ltr" className="font-mono text-lg text-emerald-700 tabular-nums">
                  {latestOtpThread.latestOtp}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyValue('banner-otp', latestOtpThread.latestOtp!)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            >
              {copiedId === 'banner-otp' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>تم نسخ الكود</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ الكود</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Dedicated Voice Call OTP Log */}
      {(voiceLogs.length > 0 || voiceEnabled) && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <PhoneIncoming className="w-4 h-4 text-emerald-600 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900">
                سجل أكواد المكالمات الصوتية (Voice Call OTP)
              </h3>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {voiceLogs.length === 0
                ? 'جاهز لتفريغ مكالمات «اتصل بي» من واتساب تلقائياً'
                : `${voiceLogs.length} مكالمة صوتية مفرّغة`}
            </span>
          </div>

          {voiceLogs.length > 0 && (
            <div className="mt-3 space-y-2">
              {voiceLogs
                .slice()
                .reverse()
                .slice(0, 3)
                .map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800">{log.body}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        من{' '}
                        <span dir="ltr" className="font-mono">
                          {log.contactNumber}
                        </span>{' '}
                        ·{' '}
                        {new Date(log.createdAt).toLocaleTimeString('ar-EG', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    {log.otpCode && (
                      <button
                        type="button"
                        onClick={() => copyValue(`voice-${log.id}`, log.otpCode!)}
                        className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
                      >
                        {copiedId === `voice-${log.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>تم نسخ {log.otpCode}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>نسخ الكود {log.otpCode}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Split Inbox Threads & Real-Time Chat */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[440px]">
        {/* Threads List */}
        <div className="md:col-span-5 border-b md:border-b-0 md:border-l border-slate-200 divide-y divide-slate-100 max-h-[500px] overflow-y-auto">
          {loadingThreads ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : threads.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-bold text-slate-800">بانتظار وصول رسائل أو مكالمات OTP</p>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                انسخ رقمك بالأعلى وأدخله في واتساب واضغط «تحديث الرسائل»، أو استخدم زر المحاكاة
                لتجربة الاستلام الفوري.
              </p>
            </div>
          ) : (
            threads.map((thread) => {
              const active = selectedContact === thread.contactNumber;
              return (
                <button
                  key={thread.contactNumber}
                  type="button"
                  onClick={() => setSelectedContact(thread.contactNumber)}
                  className={`w-full text-right px-4 py-4 transition-colors cursor-pointer ${
                    active ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      dir="ltr"
                      className="font-mono text-sm font-bold text-slate-900 tabular-nums truncate"
                    >
                      {thread.formattedContact}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      {new Date(thread.lastTimestamp).toLocaleTimeString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 truncate">
                    {thread.lastDirection === 'outbound'
                      ? 'أنت: '
                      : thread.lastChannel === 'voice'
                      ? 'مكالمة صوتية: '
                      : ''}
                    {thread.lastMessage}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    {thread.latestOtp ? (
                      <span className="font-bold text-emerald-700">
                        كود التحقق:{' '}
                        <span dir="ltr" className="font-mono tabular-nums">
                          {thread.latestOtp}
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        {thread.lastChannel === 'voice' ? 'تفريغ صوتي' : 'محادثة SMS'}
                      </span>
                    )}
                    {thread.unreadCount > 0 && (
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {thread.unreadCount} غير مقروءة
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active Chat Stream */}
        <div className="md:col-span-7 flex flex-col bg-slate-50/60 max-h-[500px]">
          {!selectedContact ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <div>
                <p className="text-sm font-bold text-slate-700">اختر محادثة لعرض الرسائل</p>
                <p className="text-xs text-slate-500 mt-1">
                  تصل أكواد واتساب والرسائل الجديدة لحظياً أو عبر التحديث التلقائي كل 5 ثوانٍ.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between">
                <span dir="ltr" className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                  {selectedContact}
                </span>
                <span className="text-xs text-slate-500">SMS و Voice OTP عبر Webhook</span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {loadingChat ? (
                  <p className="text-xs text-slate-500">جاري تحميل المحادثة...</p>
                ) : (
                  messages.map((msg) => {
                    const isOutbound = msg.direction === 'outbound';
                    const isVoice = msg.channel === 'voice';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isOutbound ? 'items-start' : 'items-end'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            isOutbound
                              ? 'bg-slate-900 text-white rounded-br-xs'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-xs'
                          }`}
                        >
                          {isVoice && (
                            <p className="text-[11px] font-bold text-emerald-700 mb-1 flex items-center gap-1">
                              <PhoneIncoming className="w-3.5 h-3.5" />
                              <span>تفريغ مكالمة صوتية (Voice OTP)</span>
                            </p>
                          )}
                          <p>{msg.body}</p>

                          {msg.otpCode && (
                            <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-1.5 text-emerald-700">
                                <KeyRound className="w-4 h-4 shrink-0" />
                                <span className="text-xs font-bold">
                                  كود واتساب الخاص بك:{' '}
                                  <span dir="ltr" className="font-mono text-sm tabular-nums">
                                    {msg.otpCode}
                                  </span>
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => copyValue(msg.id, msg.otpCode!)}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>تم النسخ</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>نسخ الكود</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400 mt-1 tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString('ar-EG', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendReply}
                className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="اكتب رسالة SMS للرد..."
                  className="flex-1 h-11 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="إرسال الرسالة"
                  className="min-h-[44px] min-w-[44px] px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 text-white disabled:text-slate-400 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Compose New SMS Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">إرسال رسالة جديدة</h3>
                <p dir="ltr" className="text-xs font-mono text-slate-500 mt-0.5">
                  {user.activeNumber.formattedNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendCompose} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم المستلم الدولي (بصيغة +رمز الدولة)
                </label>
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={newRecipient}
                  onChange={(e) => setNewRecipient(e.target.value)}
                  placeholder="+14155550199"
                  className="w-full h-11 px-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نص الرسالة
                </label>
                <textarea
                  required
                  rows={3}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="اكتب رسالتك هنا..."
                  className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  {sending ? 'جاري الإرسال...' : 'إرسال SMS'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
