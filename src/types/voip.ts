export type CountryCode = string;
export type CountryFilter = 'ALL' | string;
export type TelecomProvider = 'telnyx' | 'twilio' | 'sandbox';

export interface CountryCityPreset {
  code: string;
  locality: string;
  region: string;
}

export interface CountryOption {
  code: string;
  dialCode: string;
  flag: string;
  nameAr: string;
  defaultArea: string;
  cities: CountryCityPreset[];
}

export interface VirtualNumber {
  id: string;
  userId: string;
  phoneNumber: string;
  formattedNumber: string;
  country: CountryCode;
  flag?: string;
  countryNameAr?: string;
  areaCode: string;
  locality: string;
  region: string;
  provider: TelecomProvider;
  twilioSid?: string | null;
  telnyxId?: string | null;
  voiceOtpEnabled?: boolean;
  claimedAt: string;
  expiresAt: string;
  active: boolean;
}

export interface AvailableNumber {
  phoneNumber: string;
  formattedNumber: string;
  country: CountryCode;
  flag?: string;
  countryNameAr?: string;
  dialCode?: string;
  areaCode: string;
  locality: string;
  region: string;
  capabilities: {
    sms: boolean;
    mms: boolean;
    voice: boolean;
  };
  provider: TelecomProvider;
  owned?: boolean;
  telnyxId?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  adCredits: number;
  activeNumber: VirtualNumber | null;
  createdAt: string;
}

export interface SmsMessage {
  id: string;
  userId: string;
  virtualNumber: string;
  contactNumber: string;
  direction: 'inbound' | 'outbound';
  channel?: 'sms' | 'voice';
  body: string;
  otpCode: string | null;
  status: string;
  read: boolean;
  createdAt: string;
}

export interface SmsThread {
  contactNumber: string;
  formattedContact: string;
  lastMessage: string;
  lastDirection: 'inbound' | 'outbound';
  lastChannel?: 'sms' | 'voice';
  lastTimestamp: string;
  latestOtp: string | null;
  unreadCount: number;
}

export interface ServerHealth {
  ok: boolean;
  provider: TelecomProvider;
  mode: TelecomProvider;
  liveConfigured: boolean;
  twilioConfigured: boolean;
  telnyxConfigured: boolean;
  maskedSid: string | null;
  maskedTelnyxKey: string | null;
  messagingProfileId: string | null;
  webhookUrl: string;
  telnyxWebhookUrl: string;
  uptimeSeconds: number;
}

export interface BlueprintFile {
  id: string;
  label: string;
  group: string;
  relPath: string;
  content: string;
}
