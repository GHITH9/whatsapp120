import * as SecureStore from 'expo-secure-store';
import { io, Socket } from 'socket.io-client';
import type {
  AvailableNumber,
  CountryFilter,
  CountryOption,
  ServerHealth,
  SmsMessage,
  SmsThread,
  TelecomProvider,
  UserProfile,
  VirtualNumber,
} from '../types/voip';

// Point this to your deployed Node.js backend or ngrok tunnel URL during local Expo testing.
// NEVER place Twilio or Telnyx API keys in this file.
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

const TOKEN_STORAGE_KEY = 'textpro_vip_jwt';
let memoryToken: string | null = null;

export async function getAuthToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  try {
    memoryToken = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
    return memoryToken;
  } catch {
    return null;
  }
}

export async function setAuthToken(token: string | null): Promise<void> {
  memoryToken = token;
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
    }
  } catch {
    // SecureStore unavailable in non-native test runners
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `تعذّر الطلب (${res.status})`) as Error & {
      status?: number;
      requiresRewardAd?: boolean;
    };
    err.status = res.status;
    err.requiresRewardAd = Boolean(data.requiresRewardAd);
    throw err;
  }

  return data as T;
}

export const api = {
  health: () => request<ServerHealth>('/api/health'),

  getCountries: () => request<{ countries: CountryOption[] }>('/api/countries'),

  guestSession: () =>
    request<{ token: string; user: UserProfile }>('/api/auth/guest', {
      method: 'POST',
    }),

  register: (payload: { email: string; name: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: UserProfile }>('/api/auth/me'),

  connectTwilio: (payload: { accountSid: string; authToken: string }) =>
    request<{ ok: boolean; mode: 'twilio'; twilioConfigured: boolean; maskedSid: string }>(
      '/api/settings/twilio',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  disconnectTwilio: () =>
    request<{ ok: boolean; mode: TelecomProvider; twilioConfigured: boolean; maskedSid: string | null }>(
      '/api/settings/twilio/disconnect',
      {
        method: 'POST',
      }
    ),

  connectTelnyx: (payload: { apiKey: string; messagingProfileId?: string }) =>
    request<{
      ok: boolean;
      mode: 'telnyx';
      telnyxConfigured: boolean;
      maskedTelnyxKey: string;
      messagingProfileId: string | null;
      ownedNumbers: Array<{ id: string; phoneNumber: string; formattedNumber: string; status: string }>;
    }>('/api/settings/telnyx', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  disconnectTelnyx: () =>
    request<{ ok: boolean; mode: TelecomProvider; telnyxConfigured: boolean; maskedTelnyxKey: string | null }>(
      '/api/settings/telnyx/disconnect',
      {
        method: 'POST',
      }
    ),

  redeemAdReward: (payload: { rewardNonce: string; adNetwork: string; watchedSeconds: number }) =>
    request<{ ok: boolean; adCredits: number; user: UserProfile }>('/api/ads/reward', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  searchNumbers: (country: CountryFilter, areaCode?: string) => {
    const params = new URLSearchParams({ country });
    if (areaCode) params.set('areaCode', areaCode);
    return request<{ provider: string; country: string; areaCode: string; numbers: AvailableNumber[] }>(
      `/api/numbers/search?${params.toString()}`
    );
  },

  claimNumber: (numberItem: AvailableNumber) =>
    request<{ number: VirtualNumber; user: UserProfile }>('/api/numbers/claim', {
      method: 'POST',
      body: JSON.stringify(numberItem),
    }),

  toggleVoiceOtp: (enabled?: boolean) =>
    request<{ number: VirtualNumber; user: UserProfile }>('/api/numbers/voice-toggle', {
      method: 'POST',
      body: JSON.stringify(typeof enabled === 'boolean' ? { enabled } : {}),
    }),

  renewNumber: () =>
    request<{ number: VirtualNumber; user: UserProfile }>('/api/numbers/renew', {
      method: 'POST',
    }),

  releaseNumber: () =>
    request<{ ok: boolean; user: UserProfile }>('/api/numbers/release', {
      method: 'POST',
    }),

  getMessages: () =>
    request<{
      activeNumber: VirtualNumber | null;
      threads: SmsThread[];
      messages: SmsMessage[];
      voiceLogs: SmsMessage[];
      lastCheckedAt: string;
    }>('/api/messages'),

  getThreads: () =>
    request<{ activeNumber: VirtualNumber | null; threads: SmsThread[] }>('/api/messages/threads'),

  getThreadMessages: (contactNumber: string) =>
    request<{ contactNumber: string; formattedContact: string; messages: SmsMessage[] }>(
      `/api/messages/thread/${encodeURIComponent(contactNumber)}`
    ),

  sendSms: (to: string, body: string) =>
    request<{ message: SmsMessage }>('/api/messages/send', {
      method: 'POST',
      body: JSON.stringify({ to, body }),
    }),

  simulateInboundOtp: (payload?: { channel?: 'sms' | 'voice' }) =>
    request<{ ok: boolean; message: SmsMessage }>('/api/sandbox/simulate-inbound', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
};

export async function createAuthenticatedSocket(): Promise<Socket | null> {
  const token = await getAuthToken();
  if (!token) return null;

  return io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1500,
  });
}
