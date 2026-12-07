import './global.css';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  I18nManager,
  Modal,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AlertTriangle, CheckCircle2, Hash, KeyRound, MessageSquare } from 'lucide-react-native';
import type { Socket } from 'socket.io-client';
import { api, createAuthenticatedSocket, getAuthToken, setAuthToken } from './src/services/api';
import NumberPickerScreen from './src/screens/NumberPickerScreen';
import InboxScreen from './src/screens/InboxScreen';
import ChatScreen from './src/screens/ChatScreen';
import type { ServerHealth, UserProfile } from './src/types/voip';

I18nManager.allowRTL(true);

type TabKey = 'numbers' | 'inbox';
type ProviderTab = 'telnyx' | 'twilio';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('numbers');
  const [activeChat, setActiveChat] = useState<{
    contactNumber: string;
    formattedContact: string;
  } | null>(null);

  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [providerTab, setProviderTab] = useState<ProviderTab>('telnyx');
  const [telnyxKey, setTelnyxKey] = useState('');
  const [telnyxProfileId, setTelnyxProfileId] = useState('');
  const [sid, setSid] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [savingApi, setSavingApi] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const fetchHealth = useCallback(() => {
    api.health().then(setHealth).catch(() => {});
  }, []);

  useEffect(() => {
    fetchHealth();
    (async () => {
      const token = await getAuthToken();
      if (token) {
        try {
          const res = await api.me();
          setUser(res.user);
          setActiveTab(res.user.activeNumber ? 'inbox' : 'numbers');
          setBooting(false);
          return;
        } catch {
          await setAuthToken(null);
        }
      }
      try {
        const guest = await api.guestSession();
        await setAuthToken(guest.token);
        setUser(guest.user);
      } catch (err) {
        Alert.alert('تعذّر الاتصال بالخادم', err instanceof Error ? err.message : '');
      } finally {
        setBooting(false);
      }
    })();
  }, [fetchHealth]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    let instance: Socket | null = null;
    createAuthenticatedSocket().then((s) => {
      if (!active || !s) return;
      instance = s;
      setSocket(s);
    });
    return () => {
      active = false;
      instance?.disconnect();
    };
  }, [user?.id]);

  const handleSaveProvider = async () => {
    setSavingApi(true);
    try {
      if (providerTab === 'telnyx') {
        const res = await api.connectTelnyx({
          apiKey: telnyxKey.trim(),
          messagingProfileId: telnyxProfileId.trim() || undefined,
        });
        setTelnyxKey('');
        setTelnyxProfileId('');
        setApiModalOpen(false);
        fetchHealth();
        setRefreshTrigger((n) => n + 1);
        Alert.alert(
          'تم التفعيل',
          `تم الربط بنجاح (${res.maskedTelnyxKey}) بالوضع الحقيقي المتصل (Telnyx Live).`
        );
      } else {
        const res = await api.connectTwilio({
          accountSid: sid.trim(),
          authToken: tokenInput.trim(),
        });
        setSid('');
        setTokenInput('');
        setApiModalOpen(false);
        fetchHealth();
        setRefreshTrigger((n) => n + 1);
        Alert.alert('تم التفعيل', `تم الربط بنجاح (${res.maskedSid}) بوضع Twilio الحقيقي.`);
      }
    } catch (err) {
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذّر التحقق من مفاتيح API');
    } finally {
      setSavingApi(false);
    }
  };

  if (booting || !user) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50 items-center justify-center">
        <ActivityIndicator size="large" color="#059669" />
        <Text className="text-sm text-slate-600 mt-3">جاري تشغيل تكست برو VIP...</Text>
      </SafeAreaView>
    );
  }

  if (activeChat) {
    return (
      <ChatScreen
        contactNumber={activeChat.contactNumber}
        formattedContact={activeChat.formattedContact}
        socket={socket}
        onBack={() => setActiveChat(null)}
      />
    );
  }

  const activeMode = health?.mode || 'sandbox';
  const isLive = Boolean(health?.liveConfigured || activeMode === 'telnyx' || activeMode === 'twilio');

  return (
    <View className="flex-1 bg-slate-50">
      <SafeAreaView className="bg-white border-b border-slate-200 px-5 py-3 flex-row items-center justify-between">
        <Pressable
          onPress={() => setApiModalOpen(true)}
          className="flex-row items-center bg-emerald-600 px-3 py-2 rounded-xl"
        >
          <KeyRound size={14} color="#ffffff" />
          <Text className="text-xs font-bold text-white ml-1.5">ربط الأرقام الحقيقية</Text>
        </Pressable>
        <Text className="text-lg font-extrabold text-slate-900">تكست برو VIP</Text>
      </SafeAreaView>

      {/* Clear Demo Mode vs Telnyx Live / Twilio Live Status Banner */}
      <Pressable
        onPress={() => setApiModalOpen(true)}
        className={`px-4 py-2.5 border-b flex-row items-center justify-end ${
          isLive ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'
        }`}
      >
        <Text
          className={`text-xs font-bold mr-2 text-right ${
            isLive ? 'text-emerald-800' : 'text-amber-900'
          }`}
        >
          {activeMode === 'telnyx'
            ? `الوضع الحقيقي المتصل (Telnyx Live) · ${health?.maskedTelnyxKey || ''}`
            : activeMode === 'twilio'
            ? `الوضع الحقيقي المتصل (Twilio) · ${health?.maskedSid || ''}`
            : 'وضع المحاكاة التجريبي · اربط Telnyx أو Twilio لاستقبال أكواد واتساب الحقيقية'}
        </Text>
        {isLive ? (
          <CheckCircle2 size={16} color="#047857" />
        ) : (
          <AlertTriangle size={16} color="#b45309" />
        )}
      </Pressable>

      <View className="flex-1">
        {activeTab === 'inbox' ? (
          <InboxScreen
            user={user}
            socket={socket}
            onUserUpdated={setUser}
            onOpenChat={(contactNumber, formattedContact) =>
              setActiveChat({ contactNumber, formattedContact })
            }
            onGoToNumberPicker={() => setActiveTab('numbers')}
          />
        ) : (
          <NumberPickerScreen
            user={user}
            onUserUpdated={setUser}
            onNumberClaimed={() => setActiveTab('inbox')}
            refreshTrigger={refreshTrigger}
          />
        )}
      </View>

      <View className="bg-white border-t border-slate-200 flex-row items-center h-16 px-4">
        <Pressable
          onPress={() => setActiveTab('inbox')}
          className="flex-1 items-center justify-center"
        >
          <MessageSquare size={20} color={activeTab === 'inbox' ? '#059669' : '#64748b'} />
          <Text
            className={`text-[11px] font-bold mt-1 ${
              activeTab === 'inbox' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            صندوق الأكواد
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setActiveTab('numbers')}
          className="flex-1 items-center justify-center"
        >
          <Hash size={20} color={activeTab === 'numbers' ? '#059669' : '#64748b'} />
          <Text
            className={`text-[11px] font-bold mt-1 ${
              activeTab === 'numbers' ? 'text-emerald-600' : 'text-slate-500'
            }`}
          >
            الأرقام العالمية
          </Text>
        </Pressable>
      </View>

      <Modal visible={apiModalOpen} animationType="slide" transparent>
        <View className="flex-1 bg-black/40 justify-end">
          <View className="bg-white rounded-t-3xl p-6">
            <Text className="text-lg font-bold text-slate-900 text-right">
              ربط الأرقام الحقيقية API
            </Text>

            {/* Provider Switcher */}
            <View className="flex-row bg-slate-100 p-1 rounded-xl mt-3">
              <Pressable
                onPress={() => setProviderTab('twilio')}
                className={`flex-1 py-2.5 rounded-lg items-center ${
                  providerTab === 'twilio' ? 'bg-white shadow-sm' : ''
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    providerTab === 'twilio' ? 'text-emerald-700' : 'text-slate-600'
                  }`}
                >
                  Twilio
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setProviderTab('telnyx')}
                className={`flex-1 py-2.5 rounded-lg items-center ${
                  providerTab === 'telnyx' ? 'bg-white shadow-sm' : ''
                }`}
              >
                <Text
                  className={`text-xs font-bold ${
                    providerTab === 'telnyx' ? 'text-emerald-700' : 'text-slate-600'
                  }`}
                >
                  Telnyx (مفتاح واحد)
                </Text>
              </Pressable>
            </View>

            {providerTab === 'telnyx' ? (
              <>
                <TextInput
                  value={telnyxKey}
                  onChangeText={setTelnyxKey}
                  placeholder="Telnyx API Key (v2) — KEY..."
                  secureTextEntry
                  autoCapitalize="none"
                  className="mt-4 bg-slate-100 border border-slate-200 rounded-xl px-4 h-12 text-sm text-slate-900"
                />
                <TextInput
                  value={telnyxProfileId}
                  onChangeText={setTelnyxProfileId}
                  placeholder="Messaging Profile ID (اختياري)"
                  autoCapitalize="none"
                  className="mt-3 bg-slate-100 border border-slate-200 rounded-xl px-4 h-12 text-sm text-slate-900"
                />
              </>
            ) : (
              <>
                <TextInput
                  value={sid}
                  onChangeText={setSid}
                  placeholder="Twilio Account SID (AC...)"
                  autoCapitalize="none"
                  className="mt-4 bg-slate-100 border border-slate-200 rounded-xl px-4 h-12 text-sm text-slate-900"
                />
                <TextInput
                  value={tokenInput}
                  onChangeText={setTokenInput}
                  placeholder="Twilio Auth Token"
                  secureTextEntry
                  className="mt-3 bg-slate-100 border border-slate-200 rounded-xl px-4 h-12 text-sm text-slate-900"
                />
              </>
            )}

            <View className="flex-row gap-3 mt-5">
              <Pressable
                onPress={() => setApiModalOpen(false)}
                className="flex-1 h-12 rounded-xl bg-slate-100 items-center justify-center"
              >
                <Text className="text-sm font-bold text-slate-700">إلغاء</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveProvider}
                disabled={savingApi}
                className="flex-1 h-12 rounded-xl bg-emerald-600 items-center justify-center"
              >
                <Text className="text-sm font-bold text-white">
                  {savingApi ? 'جاري التحقق...' : 'حفظ وتفعيل'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
