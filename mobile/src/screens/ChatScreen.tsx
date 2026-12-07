import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { ArrowRight, Copy, KeyRound, PhoneIncoming, Send } from 'lucide-react-native';
import type { Socket } from 'socket.io-client';
import { api } from '../services/api';
import type { SmsMessage } from '../types/voip';

interface ChatScreenProps {
  contactNumber: string;
  formattedContact: string;
  socket: Socket | null;
  onBack: () => void;
}

export default function ChatScreen({
  contactNumber,
  formattedContact,
  socket,
  onBack,
}: ChatScreenProps) {
  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [draft, setDraft] = useState<string>('');
  const [sending, setSending] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const listRef = useRef<FlatList<SmsMessage>>(null);

  const loadHistory = useCallback(async () => {
    try {
      const data = await api.getThreadMessages(contactNumber);
      setMessages(data.messages);
    } catch (err) {
      console.warn('Failed to fetch thread history:', err);
    } finally {
      setLoading(false);
    }
  }, [contactNumber]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!socket) return;
    const handleNewSms = (msg: SmsMessage) => {
      if (msg.contactNumber !== contactNumber) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    };
    socket.on('sms:received', handleNewSms);
    socket.on('sms:sent', handleNewSms);
    return () => {
      socket.off('sms:received', handleNewSms);
      socket.off('sms:sent', handleNewSms);
    };
  }, [socket, contactNumber]);

  const handleCopyOtp = async (msgId: string, otp: string) => {
    await Clipboard.setStringAsync(otp);
    setCopiedId(msgId);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSend = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setDraft('');
    try {
      const res = await api.sendSms(contactNumber, body);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
    } catch (err) {
      setDraft(body);
      Alert.alert('فشل الإرسال', err instanceof Error ? err.message : 'تعذّر إرسال الرسالة.');
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-50">
      <View className="bg-white border-b border-slate-200 px-4 py-3 flex-row items-center justify-between">
        <View className="flex-1 items-end pr-3">
          <Text className="text-base font-bold text-slate-900">{formattedContact}</Text>
          <Text className="text-xs text-slate-500">SMS و Voice OTP عبر Webhook</Text>
        </View>
        <Pressable
          onPress={onBack}
          className="w-10 h-10 rounded-xl items-center justify-center bg-slate-100"
        >
          <ArrowRight size={20} color="#0f172a" />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={16}
      >
        {loading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color="#059669" />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, gap: 10 }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            renderItem={({ item }) => {
              const isOutbound = item.direction === 'outbound';
              const isVoice = item.channel === 'voice';
              return (
                <View className={`max-w-[85%] ${isOutbound ? 'self-start' : 'self-end'}`}>
                  <View
                    className={`rounded-2xl px-4 py-3 ${
                      isOutbound
                        ? 'bg-slate-900 rounded-br-sm'
                        : 'bg-white border border-slate-200 rounded-bl-sm'
                    }`}
                  >
                    {isVoice && (
                      <View className="flex-row items-center justify-end mb-1">
                        <Text className="text-[11px] font-bold text-emerald-700 mr-1">
                          تفريغ مكالمة صوتية (Voice OTP)
                        </Text>
                        <PhoneIncoming size={12} color="#059669" />
                      </View>
                    )}

                    <Text
                      className={`text-sm leading-5 text-right ${
                        isOutbound ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {item.body}
                    </Text>

                    {item.otpCode && (
                      <Pressable
                        onPress={() => handleCopyOtp(item.id, item.otpCode!)}
                        className="mt-2.5 flex-row items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2"
                      >
                        <View className="flex-row items-center">
                          <Copy size={13} color="#059669" />
                          <Text className="text-xs font-bold text-emerald-700 ml-1">
                            {copiedId === item.id ? 'تم النسخ' : 'نسخ الكود'}
                          </Text>
                        </View>
                        <View className="flex-row items-center">
                          <Text className="text-xs font-bold text-emerald-800 mr-1.5">
                            كود واتساب الخاص بك: {item.otpCode}
                          </Text>
                          <KeyRound size={14} color="#059669" />
                        </View>
                      </Pressable>
                    )}
                  </View>
                  <Text
                    className={`text-[11px] text-slate-400 mt-1 ${
                      isOutbound ? 'text-left' : 'text-right'
                    }`}
                  >
                    {new Date(item.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              );
            }}
          />
        )}

        <View className="bg-white border-t border-slate-200 px-4 py-3 flex-row items-end gap-2">
          <Pressable
            onPress={handleSend}
            disabled={!draft.trim() || sending}
            className={`w-11 h-11 rounded-full items-center justify-center ${
              draft.trim() ? 'bg-emerald-600' : 'bg-slate-200'
            }`}
          >
            <Send size={18} color={draft.trim() ? '#ffffff' : '#94a3b8'} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="اكتب رسالة للرد..."
            placeholderTextColor="#94a3b8"
            multiline
            className="flex-1 bg-slate-100 border border-slate-200 rounded-2xl px-4 py-2.5 max-h-28 text-sm text-slate-900 text-right"
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
