import { io, Socket } from 'socket.io-client';
import type {
  AvailableNumber,
  BlueprintFile,
  CountryFilter,
  CountryOption,
  ServerHealth,
  SmsMessage,
  SmsThread,
  TelecomProvider,
  UserProfile,
  VirtualNumber,
} from '../types/voip';

// Hold Bearer token strictly in memory (never localStorage or sessionStorage)
let authToken: string | null = null;

export function setMemoryToken(token: string | null) {
  authToken = token;
}

export function getMemoryToken(): string | null {
  return authToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `تعذّر إتمام الطلب (${res.status})`) as Error & {
      status?: number;
      requiresRewardAd?: boolean;
    };
    err.status = res.status;
    err.requiresRewardAd = Boolean(data.requiresRewardAd);
    throw err;
  }

  return data as T;
}

export const voipApi = {
  health: () => apiRequest<ServerHealth>('/api/health'),

  getCountries: () => apiRequest<{ countries: CountryOption[] }>('/api/countries'),

  guestSession: () =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/guest', {
      method: 'POST',
    }),

  register: (payload: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  connectTwilio: (payload: { accountSid: string; authToken: string }) =>
    apiRequest<{
      ok: boolean;
      provider: 'twilio';
      mode: 'twilio';
      twilioConfigured: boolean;
      maskedSid: string;
    }>('/api/settings/twilio', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  disconnectTwilio: () =>
    apiRequest<{
      ok: boolean;
      provider: TelecomProvider;
      mode: TelecomProvider;
      twilioConfigured: boolean;
      maskedSid: string | null;
    }>('/api/settings/twilio/disconnect', {
      method: 'POST',
    }),

  connectTelnyx: (payload: { apiKey: string; messagingProfileId?: string }) =>
    apiRequest<{
      ok: boolean;
      provider: 'telnyx';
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
    apiRequest<{
      ok: boolean;
      provider: TelecomProvider;
      mode: TelecomProvider;
      telnyxConfigured: boolean;
      maskedTelnyxKey: string | null;
    }>('/api/settings/telnyx/disconnect', {
      method: 'POST',
    }),

  redeemAdReward: (payload: {
    rewardNonce: string;
    adNetwork: string;
    watchedSeconds: number;
  }) =>
    apiRequest<{ ok: boolean; adCredits: number; user: UserProfile }>('/api/ads/reward', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  searchNumbers: (country: CountryFilter, areaCode?: string) => {
    const params = new URLSearchParams({ country });
    if (areaCode) params.set('areaCode', areaCode);
    return apiRequest<{
      provider: TelecomProvider;
      country: string;
      areaCode: string;
      numbers: AvailableNumber[];
    }>(`/api/numbers/search?${params.toString()}`);
  },

  claimNumber: (item: AvailableNumber) =>
    apiRequest<{ number: VirtualNumber; user: UserProfile }>('/api/numbers/claim', {
      method: 'POST',
      body: JSON.stringify(item),
    }),

  toggleVoiceOtp: (enabled?: boolean) =>
    apiRequest<{ number: VirtualNumber; user: UserProfile }>('/api/numbers/voice-toggle', {
      method: 'POST',
      body: JSON.stringify(typeof enabled === 'boolean' ? { enabled } : {}),
    }),

  renewNumber: () =>
    apiRequest<{ number: VirtualNumber; user: UserProfile }>('/api/numbers/renew', {
      method: 'POST',
    }),

  releaseNumber: () =>
    apiRequest<{ ok: boolean; user: UserProfile }>('/api/numbers/release', {
      method: 'POST',
    }),

  getMessages: () =>
    apiRequest<{
      activeNumber: VirtualNumber | null;
      threads: SmsThread[];
      messages: SmsMessage[];
      voiceLogs: SmsMessage[];
      lastCheckedAt: string;
    }>('/api/messages'),

  getThreads: () =>
    apiRequest<{ activeNumber: VirtualNumber | null; threads: SmsThread[]; lastCheckedAt?: string }>(
      '/api/messages/threads'
    ),

  getThreadMessages: (contactNumber: string) =>
    apiRequest<{ contactNumber: string; formattedContact: string; messages: SmsMessage[] }>(
      `/api/messages/thread/${encodeURIComponent(contactNumber)}`
    ),

  sendSms: (to: string, body: string) =>
    apiRequest<{ message: SmsMessage }>('/api/messages/send', {
      method: 'POST',
      body: JSON.stringify({ to, body }),
    }),

  simulateInboundOtp: (payload?: { from?: string; body?: string; channel?: 'sms' | 'voice' }) =>
    apiRequest<{ ok: boolean; message: SmsMessage }>('/api/sandbox/simulate-inbound', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  getBlueprintFiles: () =>
    apiRequest<{ files: BlueprintFile[] }>('/api/blueprint/files'),
};

export function connectVoipSocket(token: string): Socket {
  return io({
    auth: { token },
    transports: ['websocket', 'polling'],
  });
}
