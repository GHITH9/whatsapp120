import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Globe,
  PlayCircle,
  Search,
  ShieldCheck,
  Smartphone,
} from 'lucide-react-native';
import { api } from '../services/api';
import { showRewardedAdForCredit } from '../services/ads';
import type { AvailableNumber, CountryFilter, CountryOption, UserProfile } from '../types/voip';

interface NumberPickerScreenProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onNumberClaimed: () => void;
  refreshTrigger?: number;
}

const FALLBACK_COUNTRIES: CountryOption[] = [
  { code: 'US', dialCode: '+1', flag: '🇺🇸', nameAr: 'الولايات المتحدة', defaultArea: '212', cities: [{ code: '212', locality: 'نيويورك', region: 'NY' }, { code: '310', locality: 'لوس أنجلوس', region: 'CA' }] },
  { code: 'CA', dialCode: '+1', flag: '🇨🇦', nameAr: 'كندا', defaultArea: '416', cities: [{ code: '416', locality: 'تورونتو', region: 'ON' }, { code: '514', locality: 'مونتريال', region: 'QC' }] },
  { code: 'GB', dialCode: '+44', flag: '🇬🇧', nameAr: 'المملكة المتحدة', defaultArea: '20', cities: [{ code: '20', locality: 'لندن', region: 'LDN' }] },
  { code: 'SA', dialCode: '+966', flag: '🇸🇦', nameAr: 'السعودية', defaultArea: '50', cities: [{ code: '50', locality: 'الرياض', region: 'RYD' }] },
  { code: 'AE', dialCode: '+971', flag: '🇦🇪', nameAr: 'الإمارات', defaultArea: '50', cities: [{ code: '50', locality: 'دبي', region: 'DXB' }] },
  { code: 'EG', dialCode: '+20', flag: '🇪🇬', nameAr: 'مصر', defaultArea: '10', cities: [{ code: '10', locality: 'القاهرة', region: 'CAI' }] },
  { code: 'DE', dialCode: '+49', flag: '🇩🇪', nameAr: 'ألمانيا', defaultArea: '151', cities: [{ code: '151', locality: 'برلين', region: 'BER' }] },
  { code: 'FR', dialCode: '+33', flag: '🇫🇷', nameAr: 'فرنسا', defaultArea: '6', cities: [{ code: '6', locality: 'باريس', region: 'PAR' }] },
  { code: 'TR', dialCode: '+90', flag: '🇹🇷', nameAr: 'تركيا', defaultArea: '532', cities: [{ code: '532', locality: 'إسطنبول', region: 'IST' }] },
  { code: 'NL', dialCode: '+31', flag: '🇳🇱', nameAr: 'هولندا', defaultArea: '6', cities: [{ code: '6', locality: 'أمستردام', region: 'AMS' }] },
  { code: 'SE', dialCode: '+46', flag: '🇸🇪', nameAr: 'السويد', defaultArea: '70', cities: [{ code: '70', locality: 'ستوكهولم', region: 'STO' }] },
];

export default function NumberPickerScreen({
  user,
  onUserUpdated,
  onNumberClaimed,
  refreshTrigger = 0,
}: NumberPickerScreenProps) {
  const [countries, setCountries] = useState<CountryOption[]>(FALLBACK_COUNTRIES);
  const [country, setCountry] = useState<CountryFilter>('ALL');
  const [countryModalOpen, setCountryModalOpen] = useState(false);
  const [areaCode, setAreaCode] = useState<string>('');
  const [results, setResults] = useState<AvailableNumber[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [claimingPhone, setClaimingPhone] = useState<string | null>(null);
  const [adCountdown, setAdCountdown] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    api
      .getCountries()
      .then((res) => {
        if (Array.isArray(res.countries) && res.countries.length > 0) {
          setCountries(res.countries);
        }
      })
      .catch(() => {});
  }, []);

  const searchNumbers = useCallback(
    async (targetCountry: CountryFilter, targetCode: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const cleanCode = targetCode.replace(/[^\d]/g, '').slice(0, 4);
        const res = await api.searchNumbers(targetCountry, cleanCode || undefined);
        setResults(res.numbers.slice(0, 6));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'تعذّر البحث عن الأرقام');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    searchNumbers(country, areaCode);
  }, [country, refreshTrigger, searchNumbers]);

  const handleWatchRewardedAd = async () => {
    setErrorMsg(null);
    try {
      setAdCountdown(5);
      const reward = await showRewardedAdForCredit((sec) => setAdCountdown(sec));
      setAdCountdown(null);
      if (reward.completed) {
        const res = await api.redeemAdReward({
          rewardNonce: reward.rewardNonce,
          adNetwork: reward.adNetwork,
          watchedSeconds: reward.watchedSeconds,
        });
        onUserUpdated(res.user);
      }
    } catch (err) {
      setAdCountdown(null);
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر إكمال الإعلان.');
    }
  };

  const handleClaim = async (item: AvailableNumber) => {
    if (user.activeNumber) {
      Alert.alert(
        'رقم واحد لكل حساب',
        `لديك الرقم ${user.activeNumber.formattedNumber} نشطاً حالياً. قم بتحريره من صندوق الرسائل أولاً.`
      );
      return;
    }

    if (user.adCredits < 1) {
      Alert.alert(
        'فتح رقم مجاني',
        'شاهد إعلاناً قصيراً للحصول على رصيد حجز رقم جديد مجاناً.',
        [
          { text: 'إلغاء', style: 'cancel' },
          { text: 'مشاهدة الإعلان', onPress: handleWatchRewardedAd },
        ]
      );
      return;
    }

    setClaimingPhone(item.phoneNumber);
    setErrorMsg(null);
    try {
      const res = await api.claimNumber(item);
      onUserUpdated(res.user);
      onNumberClaimed();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر حجز الرقم.');
    } finally {
      setClaimingPhone(null);
    }
  };

  const selectedCountryObj = countries.find((c) => c.code === country) || null;

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <View className="px-5 pt-4 pb-3 bg-white border-b border-slate-200">
        <Text className="text-xl font-bold text-slate-900 text-right">
          اختر رقمك الدولي المجاني
        </Text>
        <Text className="text-xs text-slate-500 mt-0.5 text-right">
          أرقام عالمية من مختلف الدول لتفعيل واتساب واستقبال SMS والمكالمات الصوتية
        </Text>

        {/* Country Picker Dropdown Trigger */}
        <Pressable
          onPress={() => setCountryModalOpen(true)}
          className="mt-4 h-12 px-4 bg-slate-50 border border-slate-200 rounded-xl flex-row items-center justify-between"
        >
          <ChevronDown size={18} color="#475569" />
          <View className="flex-row items-center">
            {selectedCountryObj ? (
              <>
                <Text className="text-xs font-mono text-slate-500 mr-2">
                  ({selectedCountryObj.dialCode})
                </Text>
                <Text className="text-sm font-bold text-slate-900 mr-2">
                  {selectedCountryObj.nameAr}
                </Text>
                <Text className="text-lg">{selectedCountryObj.flag}</Text>
              </>
            ) : (
              <>
                <Text className="text-sm font-bold text-slate-900 mr-2">
                  جميع الدول العالمية
                </Text>
                <Globe size={18} color="#059669" />
              </>
            )}
          </View>
        </Pressable>

        {/* Area Code Search Input */}
        <View className="flex-row items-center gap-2 mt-3">
          <Pressable
            onPress={() => searchNumbers(country, areaCode)}
            className="h-12 px-5 bg-slate-900 rounded-xl items-center justify-center"
          >
            <Text className="text-white font-bold text-xs">بحث</Text>
          </Pressable>
          <View className="flex-1 flex-row items-center bg-slate-100 border border-slate-200 rounded-xl px-3.5 h-12">
            <TextInput
              value={areaCode}
              onChangeText={(txt) => setAreaCode(txt.replace(/[^\d]/g, '').slice(0, 4))}
              placeholder={
                selectedCountryObj
                  ? `رمز المنطقة (${selectedCountryObj.defaultArea})`
                  : 'رمز المنطقة (مثل 212، 50، 416)'
              }
              placeholderTextColor="#94a3b8"
              keyboardType="number-pad"
              maxLength={4}
              className="flex-1 mr-2 text-sm font-medium text-slate-900 text-right"
            />
            <Search size={18} color="#64748b" />
          </View>
        </View>
      </View>

      {user.adCredits < 1 && !user.activeNumber && (
        <View className="mx-5 mt-4 p-4 bg-white border border-slate-200 rounded-2xl flex-row items-center justify-between">
          <Pressable
            onPress={handleWatchRewardedAd}
            disabled={adCountdown !== null}
            className="flex-row items-center bg-slate-900 px-4 py-2.5 rounded-xl"
          >
            <PlayCircle size={16} color="#ffffff" />
            <Text className="text-white text-xs font-bold ml-1.5">
              {adCountdown !== null ? `إعلان (${adCountdown}ث)` : 'شاهد إعلان'}
            </Text>
          </Pressable>
          <View className="flex-1 pl-3">
            <Text className="text-sm font-bold text-slate-900 text-right">
              افتح رقماً مجانياً جديداً
            </Text>
            <Text className="text-xs text-slate-500 mt-0.5 text-right">
              شاهد إعلاناً قصيراً للحصول على رصيد حجز رقم لمدة 7 أيام
            </Text>
          </View>
        </View>
      )}

      {user.adCredits >= 1 && !user.activeNumber && (
        <View className="mx-5 mt-4 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl flex-row items-center justify-end">
          <Text className="text-xs font-bold text-emerald-800 mr-2">
            رصيدك جاهز · اختر الدولة واضغط «اختر هذا الرقم مجاناً»
          </Text>
          <CheckCircle2 size={18} color="#059669" />
        </View>
      )}

      {errorMsg && (
        <View className="mx-5 mt-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl">
          <Text className="text-xs font-medium text-red-700 text-right">{errorMsg}</Text>
        </View>
      )}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#059669" />
          <Text className="text-sm text-slate-500 mt-3">جاري جلب الأرقام العالمية المتاحة...</Text>
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.phoneNumber}
          contentContainerStyle={{ padding: 20, gap: 12 }}
          ListEmptyComponent={
            <View className="py-12 items-center">
              <Smartphone size={36} color="#94a3b8" />
              <Text className="text-base font-bold text-slate-800 mt-3">
                لا توجد أرقام مطابقة للبحث الحالي
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isClaiming = claimingPhone === item.phoneNumber;
            const flag = item.flag || countries.find((c) => c.code === item.country)?.flag || '🌐';
            return (
              <View className="bg-white border border-slate-200 rounded-2xl p-4 flex-row items-center justify-between">
                <Pressable
                  onPress={() => handleClaim(item)}
                  disabled={Boolean(claimingPhone)}
                  className={`px-4 py-3 rounded-xl items-center ${
                    user.adCredits < 1 ? 'bg-slate-900' : 'bg-emerald-600'
                  }`}
                >
                  {isClaiming ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text className="text-xs font-bold text-white">
                      {user.adCredits < 1
                        ? 'افتح بإعلان'
                        : item.owned
                        ? 'ربط هذا الرقم فوراً'
                        : 'اختر هذا الرقم مجاناً'}
                    </Text>
                  )}
                </Pressable>

                <View className="flex-1 pl-3 items-end">
                  <View className="flex-row items-center">
                    <Text className="text-lg font-bold text-slate-900 mr-2">
                      {item.formattedNumber}
                    </Text>
                    <Text className="text-base">{flag}</Text>
                  </View>
                  <View className="flex-row items-center mt-1">
                    <Text className="text-xs text-slate-500 mr-1">
                      {item.locality} ({item.region}) · SMS و Voice OTP
                    </Text>
                    <ShieldCheck size={14} color="#059669" />
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Global Country Selector Modal */}
      <Modal visible={countryModalOpen} animationType="slide" transparent>
        <View className="flex-1 bg-black/40 justify-end">
          <View className="bg-white rounded-t-3xl p-5 max-h-[75%]">
            <Text className="text-lg font-bold text-slate-900 text-right mb-3">
              اختر الدولة
            </Text>
            <ScrollView>
              <Pressable
                onPress={() => {
                  setCountry('ALL');
                  setAreaCode('');
                  setCountryModalOpen(false);
                }}
                className={`px-4 py-3.5 rounded-xl flex-row items-center justify-between mb-1 ${
                  country === 'ALL' ? 'bg-emerald-50' : ''
                }`}
              >
                {country === 'ALL' ? <Check size={16} color="#059669" /> : <View />}
                <View className="flex-row items-center">
                  <Text className="text-sm font-bold text-slate-900 mr-2">
                    جميع الدول العالمية
                  </Text>
                  <Globe size={18} color="#059669" />
                </View>
              </Pressable>

              {countries.map((item) => {
                const selected = country === item.code;
                return (
                  <Pressable
                    key={item.code}
                    onPress={() => {
                      setCountry(item.code);
                      setAreaCode('');
                      setCountryModalOpen(false);
                    }}
                    className={`px-4 py-3.5 rounded-xl flex-row items-center justify-between mb-1 ${
                      selected ? 'bg-emerald-50' : ''
                    }`}
                  >
                    <View className="flex-row items-center">
                      {selected && <Check size={16} color="#059669" />}
                      <Text className="text-xs font-mono text-slate-500 ml-2">
                        {item.dialCode}
                      </Text>
                    </View>
                    <View className="flex-row items-center">
                      <Text className="text-sm font-bold text-slate-900 mr-2">
                        {item.nameAr}
                      </Text>
                      <Text className="text-lg">{item.flag}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={() => setCountryModalOpen(false)}
              className="mt-3 h-12 rounded-xl bg-slate-100 items-center justify-center"
            >
              <Text className="text-sm font-bold text-slate-700">إغلاق</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
