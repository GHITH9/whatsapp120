import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Globe,
  PlayCircle,
  Search,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { voipApi } from '../lib/voipApi';
import type {
  AvailableNumber,
  CountryFilter,
  CountryOption,
  UserProfile,
} from '../types/voip';

interface NumberPickerPanelProps {
  user: UserProfile | null;
  onUserUpdated: (user: UserProfile) => void;
  onRequireRewardAd: (purpose: 'claim' | 'renew') => void;
  onClaimSuccess: () => void;
  refreshTrigger?: number;
}

const FALLBACK_COUNTRIES: CountryOption[] = [
  { code: 'US', dialCode: '+1', flag: '🇺🇸', nameAr: 'الولايات المتحدة', defaultArea: '212', cities: [{ code: '212', locality: 'نيويورك', region: 'NY' }, { code: '310', locality: 'لوس أنجلوس', region: 'CA' }, { code: '305', locality: 'ميامي', region: 'FL' }] },
  { code: 'CA', dialCode: '+1', flag: '🇨🇦', nameAr: 'كندا', defaultArea: '416', cities: [{ code: '416', locality: 'تورونتو', region: 'ON' }, { code: '514', locality: 'مونتريال', region: 'QC' }] },
  { code: 'GB', dialCode: '+44', flag: '🇬🇧', nameAr: 'المملكة المتحدة', defaultArea: '20', cities: [{ code: '20', locality: 'لندن', region: 'LDN' }, { code: '161', locality: 'مانشستر', region: 'MAN' }] },
  { code: 'SA', dialCode: '+966', flag: '🇸🇦', nameAr: 'السعودية', defaultArea: '50', cities: [{ code: '50', locality: 'الرياض', region: 'RYD' }, { code: '55', locality: 'جدة', region: 'JED' }] },
  { code: 'AE', dialCode: '+971', flag: '🇦🇪', nameAr: 'الإمارات', defaultArea: '50', cities: [{ code: '50', locality: 'دبي', region: 'DXB' }, { code: '52', locality: 'أبوظبي', region: 'AUH' }] },
  { code: 'EG', dialCode: '+20', flag: '🇪🇬', nameAr: 'مصر', defaultArea: '10', cities: [{ code: '10', locality: 'القاهرة', region: 'CAI' }, { code: '12', locality: 'الإسكندرية', region: 'ALX' }] },
  { code: 'DE', dialCode: '+49', flag: '🇩🇪', nameAr: 'ألمانيا', defaultArea: '151', cities: [{ code: '151', locality: 'برلين', region: 'BER' }] },
  { code: 'FR', dialCode: '+33', flag: '🇫🇷', nameAr: 'فرنسا', defaultArea: '6', cities: [{ code: '6', locality: 'باريس', region: 'PAR' }] },
  { code: 'TR', dialCode: '+90', flag: '🇹🇷', nameAr: 'تركيا', defaultArea: '532', cities: [{ code: '532', locality: 'إسطنبول', region: 'IST' }] },
  { code: 'NL', dialCode: '+31', flag: '🇳🇱', nameAr: 'هولندا', defaultArea: '6', cities: [{ code: '6', locality: 'أمستردام', region: 'AMS' }] },
  { code: 'SE', dialCode: '+46', flag: '🇸🇪', nameAr: 'السويد', defaultArea: '70', cities: [{ code: '70', locality: 'ستوكهولم', region: 'STO' }] },
];

const GLOBAL_QUICK_PRESETS: Array<{ code: string; label: string; country: CountryFilter }> = [
  { code: '212', label: '🇺🇸 نيويورك', country: 'US' },
  { code: '416', label: '🇨🇦 تورونتو', country: 'CA' },
  { code: '20', label: '🇬🇧 لندن', country: 'GB' },
  { code: '50', label: '🇸🇦 الرياض', country: 'SA' },
  { code: '50', label: '🇦🇪 دبي', country: 'AE' },
  { code: '532', label: '🇹🇷 إسطنبول', country: 'TR' },
];

export default function NumberPickerPanel({
  user,
  onUserUpdated,
  onRequireRewardAd,
  onClaimSuccess,
  refreshTrigger = 0,
}: NumberPickerPanelProps) {
  const [countries, setCountries] = useState<CountryOption[]>(FALLBACK_COUNTRIES);
  const [country, setCountry] = useState<CountryFilter>('ALL');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [areaCode, setAreaCode] = useState('');
  const [numbers, setNumbers] = useState<AvailableNumber[]>([]);
  const [providerLabel, setProviderLabel] = useState<'telnyx' | 'twilio' | 'sandbox'>('sandbox');
  const [loading, setLoading] = useState(true);
  const [claimingPhone, setClaimingPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    voipApi
      .getCountries()
      .then((res) => {
        if (Array.isArray(res.countries) && res.countries.length > 0) {
          setCountries(res.countries);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const runSearch = useCallback(
    async (c: CountryFilter, code: string) => {
      if (!user) return;
      setLoading(true);
      setError(null);
      try {
        const clean = code.replace(/[^\d]/g, '').slice(0, 4);
        const res = await voipApi.searchNumbers(c, clean || undefined);
        setNumbers(res.numbers.slice(0, 6));
        setProviderLabel(
          res.provider === 'telnyx' ? 'telnyx' : res.provider === 'twilio' ? 'twilio' : 'sandbox'
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذّر البحث عن الأرقام.');
      } finally {
        setLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (user) {
      runSearch(country, areaCode);
    }
  }, [user?.id, country, refreshTrigger, runSearch]);

  const handleSelectCountry = (nextCode: CountryFilter) => {
    setCountry(nextCode);
    setAreaCode('');
    setDropdownOpen(false);
    runSearch(nextCode, '');
  };

  const handleClaim = async (item: AvailableNumber) => {
    if (!user) return;
    if (user.activeNumber) {
      setError('لديك رقم نشط بالفعل. يمكنك تحريره من صندوق الرسائل لاختيار رقم آخر.');
      return;
    }
    if (user.adCredits < 1) {
      onRequireRewardAd('claim');
      return;
    }

    setClaimingPhone(item.phoneNumber);
    setError(null);
    try {
      const res = await voipApi.claimNumber(item);
      onUserUpdated(res.user);
      onClaimSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر حجز الرقم، حاول اختيار رقم آخر.');
    } finally {
      setClaimingPhone(null);
    }
  };

  const selectedCountryObj = countries.find((c) => c.code === country) || null;
  const activePresets = selectedCountryObj
    ? selectedCountryObj.cities.map((city) => ({
        code: city.code,
        label: `${selectedCountryObj.flag} ${city.locality}`,
        country: selectedCountryObj.code,
      }))
    : GLOBAL_QUICK_PRESETS;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-visible">
      {/* Header & Global Country Dropdown */}
      <div className="p-6 border-b border-slate-200">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 text-balance">
              اختر رقمك الدولي المجاني من أي دولة
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              ملايين الأرقام المتاحة حول العالم لتفعيل واتساب واستقبال SMS والمكالمات الصوتية ·{' '}
              {providerLabel === 'telnyx'
                ? 'الوضع الحقيقي المتصل (Telnyx Live)'
                : providerLabel === 'twilio'
                ? 'الوضع الحقيقي المتصل (Twilio)'
                : 'الوضع التجريبي الفوري (Demo Sandbox)'}
            </p>
          </div>

          {/* Global Multi-Country Dropdown */}
          <div className="relative self-start lg:self-auto" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen((o) => !o)}
              aria-haspopup="listbox"
              aria-expanded={dropdownOpen}
              className="min-h-[44px] min-w-[240px] px-4 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-slate-900 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                {selectedCountryObj ? (
                  <>
                    <span className="text-base leading-none">{selectedCountryObj.flag}</span>
                    <span>{selectedCountryObj.nameAr}</span>
                    <span dir="ltr" className="font-mono text-xs text-slate-500 tabular-nums">
                      ({selectedCountryObj.dialCode})
                    </span>
                  </>
                ) : (
                  <>
                    <Globe className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>جميع الدول العالمية</span>
                  </>
                )}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${
                  dropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-label="اختيار الدولة"
                className="absolute left-0 lg:left-auto lg:right-0 mt-2 w-72 max-h-80 overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl z-30 p-1.5"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={country === 'ALL'}
                  onClick={() => handleSelectCountry('ALL')}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-between text-xs font-bold transition-colors cursor-pointer ${
                    country === 'ALL'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-emerald-600" />
                    <span>جميع الدول (أبرز الأرقام العالمية)</span>
                  </span>
                  {country === 'ALL' && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                </button>

                <div className="my-1 border-t border-slate-100" />

                {countries.map((item) => {
                  const isSelected = country === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelectCountry(item.code)}
                      className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center justify-between text-xs font-bold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-800'
                          : 'text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="text-base leading-none">{item.flag}</span>
                        <span>{item.nameAr}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-xs text-slate-500 tabular-nums"
                        >
                          {item.dialCode}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Area Code Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(country, areaCode);
          }}
          className="mt-5 flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={areaCode}
              onChange={(e) => setAreaCode(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
              placeholder={
                selectedCountryObj
                  ? `ابحث برمز المنطقة في ${selectedCountryObj.nameAr} (مثال: ${selectedCountryObj.defaultArea})`
                  : 'ابحث برمز المنطقة أو المدينة (مثال: 212، 416، 50، 20)'
              }
              aria-label="ابحث برمز المنطقة"
              className="w-full h-12 pr-10 pl-4 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>
          <button
            type="submit"
            className="min-h-[48px] px-6 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            جلب الأرقام المتاحة
          </button>
        </form>

        {/* Quick Country / Area Presets */}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setAreaCode('');
              setCountry('ALL');
              runSearch('ALL', '');
            }}
            className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              areaCode === '' && country === 'ALL'
                ? 'bg-emerald-50 border-emerald-600 text-emerald-700'
                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            🌍 تشكيلة عالمية جاهزة
          </button>
          {activePresets.map((preset) => {
            const active = areaCode === preset.code && country === preset.country;
            return (
              <button
                key={`${preset.country}-${preset.code}-${preset.label}`}
                type="button"
                onClick={() => {
                  setCountry(preset.country);
                  setAreaCode(preset.code);
                  runSearch(preset.country, preset.code);
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-50 border-emerald-600 text-emerald-700 font-bold'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {preset.label}{' '}
                <span dir="ltr" className="font-mono tabular-nums font-bold">
                  ({preset.code})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Credit / Reward Notice */}
      {user && !user.activeNumber && (
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {user.adCredits < 1 ? (
            <>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  افتح رقماً مجانياً جديداً عبر الإعلان
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  شاهد إعلاناً قصيراً لمدة 5 ثوانٍ للحصول على رصيد حجز رقم مجاني جديد لمدة 7 أيام.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onRequireRewardAd('claim')}
                className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PlayCircle className="w-4 h-4" />
                <span>شاهد إعلاناً للفتح</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                لديك رصيد رقم مجاني جاهز الآن · اختر الدولة واضغط «اختر هذا الرقم مجاناً»
              </span>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="mx-6 mt-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Live Multi-Country Numbers List */}
      <div className="p-6">
        {loading || !user ? (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl bg-slate-100 animate-pulse border border-slate-200"
              />
            ))}
          </div>
        ) : numbers.length === 0 ? (
          <div className="py-12 text-center">
            <Smartphone className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-800">
              لم يتم العثور على أرقام مطابقة للبحث الحالي
            </p>
            <p className="text-xs text-slate-500 mt-1">
              جرّب دولة أخرى من القائمة أو امسح رمز المنطقة لعرض كل الأرقام المتاحة.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {numbers.map((item) => {
              const isClaiming = claimingPhone === item.phoneNumber;
              const hasActive = Boolean(user.activeNumber);
              const meta = countries.find((c) => c.code === item.country);
              const flag = item.flag || meta?.flag || '🌐';
              const countryLabel = item.countryNameAr || meta?.nameAr || item.country;

              return (
                <div
                  key={item.phoneNumber}
                  className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="text-xl leading-none" aria-hidden="true">
                        {flag}
                      </span>
                      <p
                        dir="ltr"
                        className="font-mono text-xl font-bold text-slate-900 tabular-nums"
                      >
                        {item.formattedNumber}
                      </p>
                      <span className="text-xs font-semibold text-slate-500">
                        {countryLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        {item.locality} ({item.region}) · يدعم استقبال SMS وأكواد المكالمات الصوتية
                        للواتساب
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(claimingPhone) || hasActive}
                    onClick={() => handleClaim(item)}
                    className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      hasActive
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : user.adCredits < 1
                        ? 'bg-slate-900 text-white hover:bg-slate-800'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                    }`}
                  >
                    {isClaiming
                      ? 'جاري التفعيل...'
                      : hasActive
                      ? 'لديك رقم نشط حالياً'
                      : user.adCredits < 1
                      ? 'افتح بإعلان مجاني'
                      : item.owned
                      ? 'ربط هذا الرقم فوراً'
                      : 'اختر هذا الرقم مجاناً'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
