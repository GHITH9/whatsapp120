import React from 'react';
import { CheckCircle2, Globe, KeyRound, Smartphone, Terminal } from 'lucide-react';

interface TwilioSetupGuideProps {
  webhookUrl: string;
  twilioConfigured: boolean;
  onOpenApiModal: () => void;
}

export default function TwilioSetupGuide({
  webhookUrl,
  twilioConfigured,
  onOpenApiModal,
}: TwilioSetupGuideProps) {
  const voiceWebhookUrl = webhookUrl.replace(/\/sms$/, '/voice');
  const telnyxWebhookUrl = webhookUrl.replace(/\/twilio\/sms$/, '/telnyx/sms');

  const steps = [
    {
      num: '01.',
      title: 'إنشاء مفتاح Telnyx (مفتاح واحد) أو حساب Twilio',
      icon: KeyRound,
      summary:
        'في Telnyx Portal يكفي نسخ مفتاح API Key (يبدأ بـ KEY) للبحث والشراء واستقبال SMS فوراً، أو يمكنك استخدام Account SID و Auth Token من حساب Twilio.',
      code: `# يمكنك لصق المفتاح مباشرة من زر "ربط الأرقام الحقيقية API" بالأعلى
TELNYX_API_KEY=KEY018Fxxxxxxxxxxxxxxxxxxxxxxxx
TELNYX_MESSAGING_PROFILE_ID=   # اختياري`,
    },
    {
      num: '02.',
      title: 'ربط المنفذ 3000 برابط HTTPS عام',
      icon: Globe,
      summary:
        'تتطلب بوابات الاتصال رابط HTTPS عام لإرسال رسائل SMS أو المكالمات الصوتية الواردة فوراً إلى خادمك. افتح نفق ngrok محلياً أو انشر الخادم على Render / Railway.',
      code: `npm run dev
ngrok http 3000
# انسخ رابط https://xxxx.ngrok-free.app إلى PUBLIC_BASE_URL`,
    },
    {
      num: '03.',
      title: 'ضبط رابط Webhook أو السحب المباشر في Telnyx / Twilio',
      icon: Terminal,
      summary:
        'في Telnyx يمكنك استخدام زر «تحديث الرسائل» لسحب SMS مباشرة عبر API، أو وضع رابط Telnyx Webhook في Messaging Profile لاستقبالها لحظياً.',
      code: `Telnyx Webhook: ${telnyxWebhookUrl}
Twilio SMS:     ${webhookUrl}
Twilio Voice:   ${voiceWebhookUrl}`,
    },
    {
      num: '04.',
      title: 'تشغيل تطبيق الموبايل Expo',
      icon: Smartphone,
      summary:
        'شغّل مجلد mobile على هاتفك عبر Expo Go ووجّه المتغير EXPO_PUBLIC_API_URL إلى رابط الخادم. تبقى مفاتيح المزود مخفية على الخادم بالكامل.',
      code: `cd mobile
npm install
EXPO_PUBLIC_API_URL=https://xxxx.ngrok-free.app npx expo start`,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              دليل ربط الأرقام العالمية الحقيقية (SMS و Voice Call OTP)
            </h2>
            <p className="text-sm text-slate-500 mt-1">
              اتبع هذه الخطوات لاستقبال أكواد واتساب الحقيقية على أرقامك الدولية عبر الرسائل أو
              المكالمات الصوتية.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-bold inline-flex items-center gap-1.5 ${
                twilioConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {twilioConfigured ? 'الوضع الحقيقي المتصل' : 'وضع المحاكاة التجريبي'}
              </span>
            </span>
            <button
              type="button"
              onClick={onOpenApiModal}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              ربط الأرقام الحقيقية API
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.num}
              className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-2.5 text-slate-900">
                  <Icon className="w-5 h-5 text-emerald-600 shrink-0" />
                  <h3 className="font-display text-base font-bold">
                    {step.num} {step.title}
                  </h3>
                </div>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">{step.summary}</p>
              </div>

              <pre
                dir="ltr"
                className="mt-4 p-4 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs leading-relaxed overflow-x-auto text-left"
              >
                <code>{step.code}</code>
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
}
