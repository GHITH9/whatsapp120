import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  SafeAreaView,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  Copy,
  KeyRound,
  MessageSquarePlus,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react-native';
import type { Socket } from 'socket.io-client';
import { api } from '../services/api';
import { showRewardedAdForCredit } from '../services/ads';
import type { SmsMessage, SmsThread, UserProfile } from '../types/voip';

interface InboxScreenProps {
  user: UserProfile;
  socket: Socket | null;
  onUserUpdated: (user: UserProfile) => void;
  onOpenChat: (contactNumber: string, formattedContact: string) => void;
  onGoToNumberPicker: () => void;
}

export default function InboxScreen({
  user,
  socket,
  onUserUpdated,
  onOpenChat,
  onGoToNumberPicker,
}: InboxScreenProps) {
  const [threads, setThreads] = useState<SmsThread[]>([]);
  const [voiceLogs, setVoiceLogs] = useState<SmsMessage[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number>(Date.now());
  const [composeOpen, setComposeOpen] = useState<boolean>(false);
  const [newRecipient, setNewRecipient] = useState<string>('');
  const [newMessage, setNewMessage] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [simulatingChannel, setSimulatingChannel] = useState<'sms' | 'voice' | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [renewing, setRenewing] = useState<boolean>(false);
  const [togglingVoice, setTogglingVoice] = useState<boolean>(false);

  const spinValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (refreshing) {
      Animated.loop(
        Animated.timing(spinValue, {
          toValue: 1,
          duration: 700,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      ).start();
    } else {
      spinValue.setValue(0);
    }
  }, [refreshing, spinValue]);

  const spinInterpolate = spinValue.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const syncInbox = useCallback(async (isManual = false) => {
    if (!user.activeNumber) {
      setLoading(false);
      return;
    }
    if (isManual) setRefreshing(true);
    try {
      const data = await api.getMessages();
      setThreads(data.threads);
      setVoiceLogs(data.voiceLogs || []);
      setLastUpdatedAt(Date.now());
    } catch (err) {
      console.warn('Failed to fetch messages:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user.activeNumber]);

  useEffect(() => {
    syncInbox(false);
    if (!user.activeNumber) return;
    const interval = setInterval(() => {
      syncInbox(false);
    }, 5000);
    return () => clearInterval(interval);
  }, [syncInbox, user.activeNumber?.phoneNumber]);

  useEffect(() => {
    if (!socket) return;
    const handleRealtimeSms = (_msg: SmsMessage) => {
      syncInbox(false);
    };
    socket.on('sms:received', handleRealtimeSms);
    socket.on('sms:sent', handleRealtimeSms);
    return () => {
      socket.off('sms:received', handleRealtimeSms);
      socket.off('sms:sent', handleRealtimeSms);
    };
  }, [socket, syncInbox]);

  const copyText = async (value: string, label: string) => {
    await Clipboard.setStringAsync(value);
    setCopiedLabel(label);
    setTimeout(() => setCopiedLabel(null), 1800);
  };

  const handleToggleVoice = async () => {
    if (!user.activeNumber || togglingVoice) return;
    setTogglingVoice(true);
    try {
      const next = !(user.activeNumber.voiceOtpEnabled !== false);
      const res = await api.toggleVoiceOtp(next);
      onUserUpdated(res.user);
    } catch (err) {
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذّر تغيير إعداد المكالمة الصوتية.');
    } finally {
      setTogglingVoice(false);
    }
  };

  const handleSimulateWhatsapp = async (channel: 'sms' | 'voice') => {
    setSimulatingChannel(channel);
    try {
      await api.simulateInboundOtp({ channel });
      await syncInbox(false);
    } catch (err) {
      Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذّر محاكاة كود واتساب.');
    } finally {
      setSimulatingChannel(null);
    }
  };

  const handleRenewWithAd = async () => {
    setRenewing(true);
    try {
      if (user.adCredits < 1) {
        const reward = await showRewardedAdForCredit();
        if (!reward.completed) return;
        await api.redeemAdReward({
          rewardNonce: reward.rewardNonce,
          adNetwork: reward.adNetwork,
          watchedSeconds: reward.watchedSeconds,
        });
      }
      const res = await api.renewNumber();
      onUserUpdated(res.user);
      Alert.alert('تم التجديد', 'تم تمديد صلاحية رقمك 7 أيام إضافية.');
    } catch (err) {
      Alert.alert('تعذّر التجديد', err instanceof Error ? err.message : 'حاول مرة أخرى.');
    } finally {
      setRenewing(false);
    }
  };

  const handleReleaseNumber = () => {
    Alert.alert(
      'تغيير الرقم الحالي؟',
      'سيتم تحرير هذا الرقم ويمكنك اختيار رقم دولي آخر مجاناً.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تحرير الرقم',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.releaseNumber();
              onUserUpdated(res.user);
              setThreads([]);
              setVoiceLogs([]);
            } catch (err) {
              Alert.alert('خطأ', err instanceof Error ? err.message : 'تعذّر تحرير الرقم');
            }
          },
        },
      ]
    );
  };

  const handleSendNewSms = async () => {
    if (!newRecipient.trim() || !newMessage.trim()) return;
    setSending(true);
    try {
      const res = await api.sendSms(newRecipient.trim(), newMessage.trim());
      setComposeOpen(false);
      setNewRecipient('');
      setNewMessage('');
      await syncInbox(false);
      onOpenChat(res.message.contactNumber, res.message.contactNumber);
    } catch (err) {
      Alert.alert('فشل الإرسال', err instanceof Error ? err.message : 'تعذّر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  };

  if (!user.activeNumber) {
    return (
      <SafeAreaView className="flex-1 bg-slate-50 items-center justify-center px-6">
        <View className="w-16 h-16 rounded-2xl bg-emerald-50 items-center justify-center mb-4">
          <Phone size={28} color="#059669" />
        </View>
        <Text className="text-xl font-bold text-slate-900 text-center">
          صندوق الرسائل والأكواد
        </Text>
        <Text className="text-sm text-slate-500 text-center mt-2">
          اختر رقماً دولياً مجاناً لاستقبال أكواد واتساب عبر SMS أو المكالمات الصوتية فوراً.
        </Text>
        <Pressable
          onPress={onGoToNumberPicker}
          className="mt-6 bg-emerald-600 px-6 py-3.5 rounded-xl"
        >
          <Text className="text-white font-bold text-sm">استعراض الأرقام العالمية</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(user.activeNumber.expiresAt).getTime() - Date.now()) / (24 * 3600 * 1000))
  );
  const voiceEnabled = user.activeNumber.voiceOtpEnabled !== false;
  const elapsedSec = Math.max(0, Math.floor((Date.now() - lastUpdatedAt) / 1000));
  const lastUpdatedLabel =
    elapsedSec < 12
      ? 'آخر تحديث: الآن'
      : `آخر تحديث: ${new Date(lastUpdatedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`;

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <View className="bg-white border-b border-slate-200 px-5 pt-4 pb-4">
        <View className="flex-row items-center justify-between">
          <Pressable
            onPress={() => setComposeOpen(true)}
            className="w-11 h-11 rounded-xl bg-slate-900 items-center justify-center"
          >
            <MessageSquarePlus size={20} color="#ffffff" />
          </Pressable>

          <View className="items-end">
            <Text className="text-xs font-semibold text-slate-500">
              صندوق الرسائل والأكواد · {user.activeNumber.flag || '🌐'} متبقي {daysLeft} أيام
            </Text>
            <View className="flex-row items-center mt-1 gap-2">
              <Pressable
                onPress={() => copyText(user.activeNumber!.phoneNumber, 'تم نسخ الرقم')}
                className="flex-row items-center bg-emerald-600 px-3 py-1.5 rounded-lg"
              >
                <Copy size={13} color="#ffffff" />
                <Text className="text-xs font-bold text-white ml-1">نسخ الرقم</Text>
              </Pressable>
              <Text className="text-lg font-bold text-slate-900">
                {user.activeNumber.formattedNumber}
              </Text>
            </View>
          </View>
        </View>

        {/* Animated Manual Refresh SMS + Timestamp */}
        <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-slate-100">
          <Text className="text-[11px] font-semibold text-slate-500">
            {lastUpdatedLabel} · كل 5ث
          </Text>
          <Pressable
            onPress={() => syncInbox(true)}
            disabled={refreshing}
            className="flex-row items-center bg-emerald-50 border border-emerald-200 px-3.5 py-2 rounded-lg"
          >
            <Animated.View style={{ transform: [{ rotate: spinInterpolate }] }}>
              <RefreshCw size={14} color="#047857" />
            </Animated.View>
            <Text className="text-xs font-bold text-emerald-800 ml-1.5">
              {refreshing ? 'جاري التحديث...' : 'تحديث الرسائل'}
            </Text>
          </Pressable>
        </View>

        <View className="flex-row flex-wrap items-center justify-end gap-2 mt-3">
          <Pressable
            onPress={() => handleSimulateWhatsapp('sms')}
            disabled={simulatingChannel !== null}
            className="flex-row items-center bg-slate-900 px-3.5 py-2 rounded-lg"
          >
            <Sparkles size={14} color="#34d399" />
            <Text className="text-xs font-bold text-white ml-1.5">
              {simulatingChannel === 'sms' ? 'جاري الإرسال...' : 'محاكاة كود واتساب'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleToggleVoice}
            disabled={togglingVoice}
            className={`flex-row items-center px-3 py-2 rounded-lg border ${
              voiceEnabled ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-100 border-slate-200'
            }`}
          >
            <PhoneCall size={14} color={voiceEnabled ? '#047857' : '#475569'} />
            <Text
              className={`text-xs font-bold ml-1.5 ${
                voiceEnabled ? 'text-emerald-800' : 'text-slate-600'
              }`}
            >
              مكالمة صوتية: {voiceEnabled ? 'مفعّل' : 'متوقف'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => handleSimulateWhatsapp('voice')}
            disabled={simulatingChannel !== null || !voiceEnabled}
            className="flex-row items-center bg-slate-100 px-3 py-2 rounded-lg"
          >
            <PhoneIncoming size={14} color="#059669" />
            <Text className="text-xs font-bold text-slate-800 ml-1">تجربة صوتي</Text>
          </Pressable>

          <Pressable
            onPress={handleRenewWithAd}
            disabled={renewing}
            className="flex-row items-center bg-slate-100 px-3 py-2 rounded-lg"
          >
            <PlayCircle size={14} color="#0f172a" />
            <Text className="text-xs font-bold text-slate-800 ml-1">
              {renewing ? 'جاري التجديد...' : 'تجديد'}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleReleaseNumber}
            className="flex-row items-center bg-red-50 px-3 py-2 rounded-lg"
          >
            <Trash2 size={14} color="#dc2626" />
            <Text className="text-xs font-bold text-red-600 ml-1">تغيير الرقم</Text>
          </Pressable>
        </View>

        {voiceLogs.length > 0 && (
          <View className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <Text className="text-xs font-bold text-slate-900 text-right">
              سجل المكالمات الصوتية ({voiceLogs.length})
            </Text>
            <Text className="text-xs text-slate-600 text-right mt-1">
              {voiceLogs[voiceLogs.length - 1].body}
            </Text>
          </View>
        )}

        {copiedLabel && (
          <Text className="text-xs font-bold text-emerald-600 text-right mt-2">
            {copiedLabel}
          </Text>
        )}
      </View>

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#059669" />
        </View>
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(item) => item.contactNumber}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => syncInbox(true)}
            />
          }
          ListEmptyComponent={
            <View className="py-16 px-8 items-center">
              <RefreshCw size={28} color="#94a3b8" />
              <Text className="text-base font-bold text-slate-800 mt-3 text-center">
                بانتظار وصول رسائل SMS أو مكالمات صوتية
              </Text>
              <Text className="text-xs text-slate-500 text-center mt-1">
                انسخ رقمك لواتساب ثم اضغط «تحديث الرسائل» بالأعلى.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => onOpenChat(item.contactNumber, item.formattedContact)}
              className="bg-white border-b border-slate-100 px-5 py-4 flex-row items-center justify-between"
            >
              <Text className="text-xs text-slate-400">
                {new Date(item.lastTimestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>

              <View className="flex-1 pl-3 items-end">
                <Text className="text-base font-bold text-slate-900">{item.formattedContact}</Text>
                <Text className="text-xs text-slate-500 mt-1 text-right" numberOfLines={1}>
                  {item.lastDirection === 'outbound'
                    ? 'أنت: '
                    : item.lastChannel === 'voice'
                    ? 'مكالمة صوتية: '
                    : ''}
                  {item.lastMessage}
                </Text>

                {item.latestOtp && (
                  <Pressable
                    onPress={() => copyText(item.latestOtp!, `تم نسخ الكود ${item.latestOtp}`)}
                    className="flex-row items-center mt-2 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg"
                  >
                    <Text className="text-xs font-bold text-emerald-700 mr-1.5">
                      كود واتساب الخاص بك: {item.latestOtp} · نسخ
                    </Text>
                    <KeyRound size={12} color="#059669" />
                  </Pressable>
                )}
              </View>
            </Pressable>
          )}
        />
      )}

      <Modal visible={composeOpen} animationType="slide" transparent>
        <View className="flex-1 bg-black/40 justify-end">
          <View className="bg-white rounded-t-3xl p-6">
            <Text className="text-lg font-bold text-slate-900 text-right">إرسال رسالة جديدة</Text>
            <TextInput
              value={newRecipient}
              onChangeText={setNewRecipient}
              placeholder="رقم المستلم الدولي (مثال: +14155550199)"
              keyboardType="phone-pad"
              className="mt-4 bg-slate-100 border border-slate-200 rounded-xl px-4 h-12 text-sm text-slate-900 text-right"
            />
            <TextInput
              value={newMessage}
              onChangeText={setNewMessage}
              placeholder="اكتب رسالتك هنا..."
              multiline
              numberOfLines={3}
              className="mt-3 bg-slate-100 border border-slate-200 rounded-xl p-4 min-h-[96px] text-sm text-slate-900 text-right"
            />
            <View className="flex-row gap-3 mt-5">
              <Pressable
                onPress={() => setComposeOpen(false)}
                className="flex-1 h-12 rounded-xl bg-slate-100 items-center justify-center"
              >
                <Text className="text-sm font-bold text-slate-700">إلغاء</Text>
              </Pressable>
              <Pressable
                onPress={handleSendNewSms}
                disabled={sending}
                className="flex-1 h-12 rounded-xl bg-emerald-600 items-center justify-center"
              >
                <Text className="text-sm font-bold text-white">
                  {sending ? 'جاري الإرسال...' : 'إرسال SMS'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
