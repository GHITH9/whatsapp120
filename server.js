import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server as SocketIOServer } from 'socket.io';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// -----------------------------------------------------------------------------
// Configuration & Path-Confined Storage
// -----------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 3000);
const MAX_SESSIONS = Math.min(Math.max(Number(process.env.MAX_SESSIONS || 100), 1), 250);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const SESSIONS_DIR = path.resolve(DATA_DIR, 'sessions');
const REGISTRY_FILE = path.resolve(DATA_DIR, 'registry.json');
const PUBLIC_DIR = path.resolve(__dirname, 'public');

if (!SESSIONS_DIR.startsWith(DATA_DIR + path.sep) || !REGISTRY_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Unsafe DATA_DIR configuration');
}

const HEART_PALETTE = ['❤️', '💛', '💙', '🖤', '💜', '💖', '🤍', '🧡'];

const MEDIA_LABELS = {
  imageMessage: 'صورة',
  videoMessage: 'فيديو',
  extendedTextMessage: 'نص',
  conversation: 'نص',
  audioMessage: 'صوت',
  stickerMessage: 'ملصق',
};

const baileysLogger = pino({ level: process.env.BAILEYS_LOG_LEVEL || 'silent' });

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// -----------------------------------------------------------------------------
// Express + HTTP + Socket.IO Setup
// -----------------------------------------------------------------------------
const app = express();
app.set('trust proxy', 1);

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

app.use(express.json({ limit: '128kb' }));
app.use(express.static(PUBLIC_DIR));

const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    methods: ['GET', 'POST'],
  },
  transports: ['websocket', 'polling'],
});

// -----------------------------------------------------------------------------
// Helpers & Input Validation
// -----------------------------------------------------------------------------
function normalizePhoneNumber(raw) {
  const westernized = String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  let digits = westernized.replace(/[^\d]/g, '');
  digits = digits.replace(/^00+/, '').replace(/^0+/, '');
  return digits;
}

function isValidPhone(digits) {
  return /^\d{7,15}$/.test(digits);
}

function formatDisplayPhone(digits) {
  return `+${digits}`;
}

function formatPairingCode(rawCode) {
  const clean = String(rawCode || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

function extractJidNumber(jid) {
  if (!jid || typeof jid !== 'string') return '';
  return jid.split('@')[0].split(':')[0];
}

function extractIncomingText(message) {
  if (!message || typeof message !== 'object') return '';
  if (typeof message.conversation === 'string') return message.conversation;
  if (typeof message.extendedTextMessage?.text === 'string') return message.extendedTextMessage.text;
  if (message.ephemeralMessage?.message) {
    return extractIncomingText(message.ephemeralMessage.message);
  }
  if (message.viewOnceMessage?.message) {
    return extractIncomingText(message.viewOnceMessage.message);
  }
  if (message.viewOnceMessageV2?.message) {
    return extractIncomingText(message.viewOnceMessageV2.message);
  }
  return '';
}

const GHAITHAN_WELCOME_CARD = [
  '👋 أهلاً بك في *بوت غيثان الذكي*',
  '',
  '🤖 *حالة البوت:* متصل ويعمل تلقائياً 24/7',
  '👁️ *مشاهدة الحالات:* مفعلة تلقائياً',
  '💖 *التفاعل بالقلوب:* قلوب ملونة متنوعة',
  '',
  '✨ *الأوامر المتاحة:*',
  '• `. غيثان` — عرض بطاقة البوت والحالة',
  '• `.بوت` — قائمة التحكم (للمالك فقط)',
].join('\n');

function detectMediaType(message) {
  if (!message || typeof message !== 'object') return 'حالة';
  for (const key of Object.keys(MEDIA_LABELS)) {
    if (message[key]) return MEDIA_LABELS[key];
  }
  if (message.ephemeralMessage?.message) {
    return detectMediaType(message.ephemeralMessage.message);
  }
  if (message.viewOnceMessage?.message || message.viewOnceMessageV2?.message) {
    const inner = message.viewOnceMessage?.message || message.viewOnceMessageV2?.message;
    return detectMediaType(inner);
  }
  return 'حالة';
}

function isIgnorableStatusMessage(msg) {
  if (!msg || !msg.key) return true;
  if (msg.key.remoteJid !== 'status@broadcast') return true;
  if (msg.key.fromMe) return true;
  if (!msg.message) return true;
  if (msg.message.protocolMessage || msg.message.reactionMessage) return true;
  if (msg.message.senderKeyDistributionMessage && Object.keys(msg.message).length === 1) {
    return true;
  }
  return false;
}

function getSafeSessionDir(phoneNumber) {
  if (!isValidPhone(phoneNumber)) {
    throw new Error('Invalid phone number for session path');
  }
  const sessionRoot = path.resolve(SESSIONS_DIR, phoneNumber);
  const authDir = path.resolve(sessionRoot, 'auth');
  if (!sessionRoot.startsWith(SESSIONS_DIR + path.sep) || !authDir.startsWith(sessionRoot + path.sep)) {
    throw new Error('Unsafe session path');
  }
  return { sessionRoot, authDir };
}

function cleanPnJid(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const trimmed = jid.trim();
  if (!trimmed.includes('@s.whatsapp.net')) return null;
  const user = trimmed.split('@')[0].split(':')[0];
  if (!user || !/^\d+$/.test(user)) return null;
  return `${user}@s.whatsapp.net`;
}

function cleanLidJid(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const trimmed = jid.trim();
  if (!trimmed.includes('@lid')) return null;
  const user = trimmed.split('@')[0].split(':')[0];
  if (!user) return null;
  return `${user}@lid`;
}

function recordContactsMapping(session, contacts) {
  if (!session || !Array.isArray(contacts) || contacts.length === 0) return;
  let changed = false;

  for (const contact of contacts) {
    if (!contact || typeof contact !== 'object') continue;

    const idPn = cleanPnJid(contact.id);
    const phonePn = cleanPnJid(contact.phoneNumber);
    const resolvedPn = idPn || phonePn;

    const rawLid =
      (typeof contact.lid === 'string' && contact.lid.includes('@lid') ? contact.lid : null) ||
      (typeof contact.id === 'string' && contact.id.includes('@lid') ? contact.id : null);
    const normalizedLid = cleanLidJid(rawLid);

    if (resolvedPn) {
      session.contactsMap.set(resolvedPn, {
        ...(session.contactsMap.get(resolvedPn) || {}),
        ...contact,
        id: resolvedPn,
      });
    }

    if (resolvedPn && rawLid) {
      if (session.lidToPnMap.get(rawLid) !== resolvedPn) {
        session.lidToPnMap.set(rawLid, resolvedPn);
        changed = true;
      }
      if (normalizedLid && session.lidToPnMap.get(normalizedLid) !== resolvedPn) {
        session.lidToPnMap.set(normalizedLid, resolvedPn);
        changed = true;
      }
    }
  }

  if (changed) {
    schedulePersist();
  }
}

async function resolveRealJid(sock, rawJid, msg, sessionArg = null) {
  const session = sessionArg || sock?._session || null;

  const candidatePns = [
    msg?.key?.participantPn,
    msg?.participantPn,
    msg?.key?.participantAlt,
  ];
  for (const cand of candidatePns) {
    const cleaned = cleanPnJid(cand);
    if (cleaned) {
      if (session && rawJid && String(rawJid).includes('@lid')) {
        session.lidToPnMap.set(rawJid, cleaned);
        const normLid = cleanLidJid(rawJid);
        if (normLid) session.lidToPnMap.set(normLid, cleaned);
        schedulePersist();
      }
      return cleaned;
    }
  }

  const directPn = cleanPnJid(rawJid);
  if (directPn) return directPn;

  if (rawJid && String(rawJid).includes('@lid')) {
    const normLid = cleanLidJid(rawJid);
    if (session?.lidToPnMap) {
      const fromMap = session.lidToPnMap.get(rawJid) || (normLid ? session.lidToPnMap.get(normLid) : null);
      const cleanedFromMap = cleanPnJid(fromMap);
      if (cleanedFromMap) return cleanedFromMap;
    }

    const lidMapper = sock?.signalRepository?.lidMapping;
    if (lidMapper && typeof lidMapper.getPNForLID === 'function') {
      try {
        const mappedPn =
          (await lidMapper.getPNForLID(rawJid)) ||
          (normLid && normLid !== rawJid ? await lidMapper.getPNForLID(normLid) : null);
        const cleanedMapped = cleanPnJid(mappedPn);
        if (cleanedMapped) {
          if (session?.lidToPnMap) {
            session.lidToPnMap.set(rawJid, cleanedMapped);
            if (normLid) session.lidToPnMap.set(normLid, cleanedMapped);
            schedulePersist();
          }
          return cleanedMapped;
        }
      } catch {
        // Fallback below if signalRepository lookup throws
      }
    }

    if (session?.contactsMap) {
      for (const contact of session.contactsMap.values()) {
        if (contact?.lid === rawJid || (normLid && cleanLidJid(contact?.lid) === normLid)) {
          const contactPn = cleanPnJid(contact.id || contact.phoneNumber);
          if (contactPn) {
            session.lidToPnMap.set(rawJid, contactPn);
            if (normLid) session.lidToPnMap.set(normLid, contactPn);
            schedulePersist();
            return contactPn;
          }
        }
      }
    }
  }

  return null;
}

function pickHeartForSession(session) {
  const settings = session.settings || {};
  if (settings.heartMode === 'fixed' && HEART_PALETTE.includes(settings.fixedHeart)) {
    return settings.fixedHeart;
  }
  const candidates = HEART_PALETTE.filter((h) => h !== session.lastHeart);
  const pool = candidates.length > 0 ? candidates : HEART_PALETTE;
  const chosen = pool[crypto.randomInt(0, pool.length)];
  session.lastHeart = chosen;
  return chosen;
}

// -----------------------------------------------------------------------------
// In-Memory State & Atomic Disk Persistence
// -----------------------------------------------------------------------------
/** @type {Map<string, any>} */
const sessionsMap = new Map();

let globalStats = {
  totalStatuses: 0,
  viewedCount: 0,
  likedCount: 0,
  heartCounts: {},
};

/** @type {Array<any>} */
let activityLogs = [];
let persistQueue = Promise.resolve();
let persistTimer = null;

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(SESSIONS_DIR)) fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

function serializeSession(session) {
  return {
    phoneNumber: session.phoneNumber,
    displayPhone: session.displayPhone,
    pairingMethod: session.pairingMethod || 'code',
    connectionStatus: session.connectionStatus,
    statusMessage: session.statusMessage,
    pairingCode: session.pairingCode || null,
    qrDataUrl: session.qrDataUrl || null,
    connectedUser: session.connectedUser || null,
    settings: {
      autoView: Boolean(session.settings?.autoView),
      autoLike: Boolean(session.settings?.autoLike),
      autoGhaithanReply: session.settings?.autoGhaithanReply !== false,
      heartMode: session.settings?.heartMode === 'fixed' ? 'fixed' : 'random',
      fixedHeart: HEART_PALETTE.includes(session.settings?.fixedHeart)
        ? session.settings.fixedHeart
        : '❤️',
    },
    stats: {
      totalStatuses: Number(session.stats?.totalStatuses || 0),
      viewedCount: Number(session.stats?.viewedCount || 0),
      likedCount: Number(session.stats?.likedCount || 0),
      lastHeart: session.stats?.lastHeart || null,
      heartCounts: session.stats?.heartCounts || {},
    },
    createdAt: session.createdAt,
  };
}

function computeGlobalStats() {
  const list = Array.from(sessionsMap.values());
  return {
    activeAccounts: list.length,
    connectedAccounts: list.filter((s) => s.connectionStatus === 'connected').length,
    totalStatuses: globalStats.totalStatuses,
    viewedCount: globalStats.viewedCount,
    likedCount: globalStats.likedCount,
    heartCounts: globalStats.heartCounts,
  };
}

function buildStatePayload() {
  return {
    maxSessions: MAX_SESSIONS,
    heartPalette: HEART_PALETTE,
    sessions: Array.from(sessionsMap.values()).map(serializeSession),
    globalStats: computeGlobalStats(),
    logs: activityLogs,
  };
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistNow();
  }, 250);
}

function persistNow() {
  const snapshot = JSON.stringify(
    {
      globalStats,
      logs: activityLogs.slice(0, 200),
      sessions: Array.from(sessionsMap.values()).map((s) => ({
        phoneNumber: s.phoneNumber,
        displayPhone: s.displayPhone,
        pairingMethod: s.pairingMethod || 'code',
        connectedUser: s.connectedUser || null,
        settings: s.settings,
        stats: s.stats,
        lidToPn: Object.fromEntries(Array.from(s.lidToPnMap?.entries?.() || []).slice(-5000)),
        createdAt: s.createdAt,
      })),
    },
    null,
    2
  );

  persistQueue = persistQueue
    .catch(() => {})
    .then(async () => {
      ensureDirs();
      const tmp = `${REGISTRY_FILE}.tmp.${process.pid}.${Date.now()}`;
      await fs.promises.writeFile(tmp, snapshot, 'utf8');
      await fs.promises.rename(tmp, REGISTRY_FILE);
    })
    .catch((err) => {
      console.error('Failed to persist registry:', err?.message || err);
    });

  return persistQueue;
}

function loadRegistry() {
  ensureDirs();
  if (!fs.existsSync(REGISTRY_FILE)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      if (raw.globalStats) {
        globalStats = {
          totalStatuses: Number(raw.globalStats.totalStatuses || 0),
          viewedCount: Number(raw.globalStats.viewedCount || 0),
          likedCount: Number(raw.globalStats.likedCount || 0),
          heartCounts:
            raw.globalStats.heartCounts && typeof raw.globalStats.heartCounts === 'object'
              ? raw.globalStats.heartCounts
              : {},
        };
      }
      if (Array.isArray(raw.logs)) {
        activityLogs = raw.logs.slice(0, 200);
      }
      if (Array.isArray(raw.sessions)) {
        for (const saved of raw.sessions.slice(0, MAX_SESSIONS)) {
          const cleanPhone = normalizePhoneNumber(saved.phoneNumber);
          if (!isValidPhone(cleanPhone)) continue;
          const lidMap = new Map();
          if (saved.lidToPn && typeof saved.lidToPn === 'object') {
            for (const [lid, pn] of Object.entries(saved.lidToPn)) {
              const cleanedPn = cleanPnJid(pn);
              if (cleanedPn) lidMap.set(lid, cleanedPn);
            }
          }
          sessionsMap.set(cleanPhone, {
            phoneNumber: cleanPhone,
            displayPhone: formatDisplayPhone(cleanPhone),
            pairingMethod: saved.pairingMethod === 'qr' ? 'qr' : 'code',
            connectionStatus: 'connecting',
            statusMessage: 'جاري استعادة الجلسة المحفوظة...',
            pairingCode: null,
            qrDataUrl: null,
            connectedUser: saved.connectedUser || null,
            settings: {
              autoView: saved.settings?.autoView !== false,
              autoLike: saved.settings?.autoLike !== false,
              autoGhaithanReply: saved.settings?.autoGhaithanReply !== false,
              heartMode: saved.settings?.heartMode === 'fixed' ? 'fixed' : 'random',
              fixedHeart: HEART_PALETTE.includes(saved.settings?.fixedHeart)
                ? saved.settings.fixedHeart
                : '❤️',
            },
            stats: {
              totalStatuses: Number(saved.stats?.totalStatuses || 0),
              viewedCount: Number(saved.stats?.viewedCount || 0),
              likedCount: Number(saved.stats?.likedCount || 0),
              lastHeart: saved.stats?.lastHeart || null,
              heartCounts:
                saved.stats?.heartCounts && typeof saved.stats.heartCounts === 'object'
                  ? saved.stats.heartCounts
                  : {},
            },
            createdAt: saved.createdAt || new Date().toISOString(),
            sock: null,
            socketNonce: 0,
            reconnectTimer: null,
            reconnectAttempts: 0,
            lastHeart: saved.stats?.lastHeart || null,
            processedStatusIds: new Set(),
            processedCommandIds: new Set(),
            lidToPnMap: lidMap,
            contactsMap: new Map(),
            removed: false,
          });
        }
      }
    }
  } catch (err) {
    console.error('Failed to load registry.json:', err?.message || err);
  }
}

function pushActivityLog({
  accountPhone,
  contactName,
  contactPhone,
  mediaType,
  viewed = false,
  liked = false,
  likedEmoji = null,
  level = 'info',
  message,
}) {
  const entry = {
    id: crypto.randomUUID(),
    accountPhone: accountPhone ? formatDisplayPhone(accountPhone) : null,
    contactName: String(contactName || 'جهة اتصال').slice(0, 80),
    contactPhone: contactPhone ? String(contactPhone).slice(0, 32) : null,
    mediaType: mediaType ? String(mediaType).slice(0, 24) : null,
    viewed: Boolean(viewed),
    liked: Boolean(liked),
    likedEmoji: likedEmoji || null,
    level,
    message: String(message || '').slice(0, 360),
    timestamp: new Date().toISOString(),
  };

  activityLogs = [entry, ...activityLogs].slice(0, 200);
  io.emit('activity-log', entry);
  schedulePersist();
  return entry;
}

function broadcastSession(session) {
  io.emit('session-updated', serializeSession(session));
  io.emit('stats-update', computeGlobalStats());
}

async function resetAllStatsAndLogs() {
  globalStats = {
    totalStatuses: 0,
    viewedCount: 0,
    likedCount: 0,
    heartCounts: {},
  };

  for (const session of sessionsMap.values()) {
    session.stats = {
      totalStatuses: 0,
      viewedCount: 0,
      likedCount: 0,
      lastHeart: null,
      heartCounts: {},
    };
    session.lastHeart = null;
  }

  activityLogs = [];
  await persistNow();

  io.emit('stats-update', computeGlobalStats());
  io.emit('logs-cleared');
  io.emit('sessions_update', {
    maxSessions: MAX_SESSIONS,
    sessions: Array.from(sessionsMap.values()).map(serializeSession),
    globalStats: computeGlobalStats(),
  });
}

// -----------------------------------------------------------------------------
// Baileys Command Auto-Reply Handler (. غيثان / .غيثان)
// -----------------------------------------------------------------------------
async function handleIncomingCommandMessage(session, sock, msg) {
  if (session.settings?.autoGhaithanReply === false) return;
  if (!msg || !msg.key || !msg.message) return;
  if (!msg.key.remoteJid || msg.key.remoteJid === 'status@broadcast') return;
  if (msg.message.protocolMessage || msg.message.reactionMessage) return;

  const trimmedText = extractIncomingText(msg.message).trim();
  if (trimmedText !== '. غيثان' && trimmedText !== '.غيثان') return;

  const msgId = msg.key.id;
  if (msgId) {
    if (session.processedCommandIds.has(msgId)) return;
    session.processedCommandIds.add(msgId);
    if (session.processedCommandIds.size > 1000) {
      const oldest = session.processedCommandIds.values().next().value;
      if (oldest) session.processedCommandIds.delete(oldest);
    }
  }

  const rawSender = msg.key.participant || msg.key.remoteJid;
  const realSenderJid = await resolveRealJid(sock, rawSender, msg, session);
  const contactNumber = extractJidNumber(realSenderJid || rawSender);
  const contactPhone = realSenderJid ? `+${contactNumber}` : rawSender;
  const contactName = msg.pushName || (contactNumber ? `+${contactNumber}` : rawSender);

  try {
    await sock.sendMessage(
      msg.key.remoteJid,
      { text: GHAITHAN_WELCOME_CARD },
      { quoted: msg }
    );
    pushActivityLog({
      accountPhone: session.phoneNumber,
      contactName,
      contactPhone,
      mediaType: 'أمر بوت',
      level: 'info',
      message: `تم الرد التلقائي على الأمر (${trimmedText}) ببطاقة بوت غيثان الذكي.`,
    });
  } catch (err) {
    pushActivityLog({
      accountPhone: session.phoneNumber,
      contactName,
      contactPhone,
      mediaType: 'أمر بوت',
      level: 'error',
      message: `فشل الرد التلقائي على الأمر (${trimmedText}): ${err?.message || String(err)}`,
    });
  }
}

// -----------------------------------------------------------------------------
// Baileys Status Handler (LID->PN Resolution + Auto-View + Status Heart React)
// -----------------------------------------------------------------------------
async function handleIncomingStatus(session, sock, msg) {
  if (isIgnorableStatusMessage(msg)) return;
  if (!session.settings.autoView && !session.settings.autoLike) {
    return;
  }

  const statusId = msg.key.id;
  if (!statusId) return;

  if (session.processedStatusIds.has(statusId)) return;
  session.processedStatusIds.add(statusId);
  if (session.processedStatusIds.size > 2000) {
    const oldest = session.processedStatusIds.values().next().value;
    if (oldest) session.processedStatusIds.delete(oldest);
  }

  const rawAuthor = msg.key.participant || msg.participant;
  if (!rawAuthor) return;

  const realAuthorJid = await resolveRealJid(sock, rawAuthor, msg, session);
  const contactRecord = realAuthorJid ? session.contactsMap.get(realAuthorJid) : null;
  const contactNumber = extractJidNumber(realAuthorJid || rawAuthor);
  const contactPhone = realAuthorJid ? `+${extractJidNumber(realAuthorJid)}` : rawAuthor;
  const contactName =
    contactRecord?.name ||
    contactRecord?.notify ||
    msg.pushName ||
    (contactNumber ? `+${contactNumber}` : rawAuthor);
  const mediaType = detectMediaType(msg.message);

  session.stats.totalStatuses += 1;
  globalStats.totalStatuses += 1;

  let didView = false;
  let didLike = false;
  let chosenHeart = null;

  // Step A: View the status
  try {
    await sock.readMessages([msg.key]);
    didView = true;
    session.stats.viewedCount += 1;
    globalStats.viewedCount += 1;
    broadcastSession(session);
    schedulePersist();
  } catch (err) {
    pushActivityLog({
      accountPhone: session.phoneNumber,
      contactName,
      contactPhone,
      mediaType,
      viewed: false,
      liked: false,
      level: 'error',
      message: `فشل تعليم الحالة (${mediaType}) كمقروءة: ${err?.message || String(err)}`,
    });
    return;
  }

  // Step B: Wait 2 seconds, then send status heart reaction
  if (session.settings.autoLike) {
    await delay(2000);

    if (session.removed || session.sock !== sock || !sock.user?.id) {
      pushActivityLog({
        accountPhone: session.phoneNumber,
        contactName,
        contactPhone,
        mediaType,
        viewed: didView,
        liked: false,
        level: 'warning',
        message: `تمت مشاهدة الحالة (${mediaType}) وتعذّر إرسال القلب بسبب انقطاع الاتصال.`,
      });
      return;
    }

    chosenHeart = pickHeartForSession(session);
    const myPhoneJid = sock.user.id.split(':')[0] + '@s.whatsapp.net';
    const myLidJid = sock.user.lid ? sock.user.lid.split(':')[0] + '@lid' : null;
    const statusRecipients = Array.from(
      new Set([realAuthorJid, rawAuthor, myPhoneJid, myLidJid].filter(Boolean))
    );

    try {
      await sock.sendMessage(
        'status@broadcast',
        {
          react: {
            text: chosenHeart,
            key: {
              remoteJid: 'status@broadcast',
              id: msg.key.id,
              fromMe: false,
              participant: rawAuthor,
            },
          },
        },
        {
          statusJidList: statusRecipients,
        }
      );

      didLike = true;
      session.stats.likedCount += 1;
      session.stats.lastHeart = chosenHeart;
      session.stats.heartCounts[chosenHeart] = (session.stats.heartCounts[chosenHeart] || 0) + 1;

      globalStats.likedCount += 1;
      globalStats.heartCounts[chosenHeart] = (globalStats.heartCounts[chosenHeart] || 0) + 1;

      broadcastSession(session);
      schedulePersist();
    } catch (err) {
      pushActivityLog({
        accountPhone: session.phoneNumber,
        contactName,
        contactPhone,
        mediaType,
        viewed: didView,
        liked: false,
        likedEmoji: chosenHeart,
        level: 'error',
        message: `فشل إرسال تفاعل القلب (${chosenHeart}) للحالة (${mediaType}): ${err?.message || String(err)}`,
      });
      return;
    }
  }

  const parts = [`تمت مشاهدة الحالة (${mediaType})`];
  if (didLike && chosenHeart) parts.push(`وإرسال تفاعل القلب ${chosenHeart}`);

  pushActivityLog({
    accountPhone: session.phoneNumber,
    contactName,
    contactPhone,
    mediaType,
    viewed: didView,
    liked: didLike,
    likedEmoji: chosenHeart,
    level: 'info',
    message: parts.join(' '),
  });
}

// -----------------------------------------------------------------------------
// Baileys Multi-Session Lifecycle Manager
// -----------------------------------------------------------------------------
async function startSessionSocket(phoneNumber, options = {}) {
  const cleanPhone = normalizePhoneNumber(phoneNumber);
  if (!isValidPhone(cleanPhone)) {
    throw new Error('يرجى إدخال رقم هاتف دولي صحيح (من 7 إلى 15 رقماً مع رمز الدولة).');
  }

  let session = sessionsMap.get(cleanPhone);
  if (!session) {
    if (sessionsMap.size >= MAX_SESSIONS) {
      throw new Error(`تم الوصول إلى الحد الأقصى لعدد الجلسات (${MAX_SESSIONS} حساب).`);
    }
    session = {
      phoneNumber: cleanPhone,
      displayPhone: formatDisplayPhone(cleanPhone),
      pairingMethod: options.pairingMethod === 'qr' ? 'qr' : 'code',
      connectionStatus: 'connecting',
      statusMessage: 'جاري تهيئة اتصال واتساب ويب...',
      pairingCode: null,
      qrDataUrl: null,
      connectedUser: null,
      settings: {
        autoView: true,
        autoLike: true,
        autoGhaithanReply: true,
        heartMode: 'random',
        fixedHeart: '❤️',
      },
      stats: {
        totalStatuses: 0,
        viewedCount: 0,
        likedCount: 0,
        lastHeart: null,
        heartCounts: {},
      },
      createdAt: new Date().toISOString(),
      sock: null,
      socketNonce: 0,
      reconnectTimer: null,
      reconnectAttempts: 0,
      lastHeart: null,
      processedStatusIds: new Set(),
      processedCommandIds: new Set(),
      lidToPnMap: new Map(),
      contactsMap: new Map(),
      removed: false,
    };
    sessionsMap.set(cleanPhone, session);
    schedulePersist();
  } else {
    if (options.pairingMethod === 'qr' || options.pairingMethod === 'code') {
      session.pairingMethod = options.pairingMethod;
    }
    session.removed = false;
  }

  if (session.reconnectTimer) {
    clearTimeout(session.reconnectTimer);
    session.reconnectTimer = null;
  }

  if (session.sock) {
    try {
      session.sock.ev.removeAllListeners();
      session.sock.end(undefined);
    } catch {
      // Ignore stale socket cleanup errors
    }
    session.sock = null;
  }

  const nonce = ++session.socketNonce;
  session.connectionStatus = 'connecting';
  session.statusMessage = 'جاري الاتصال بخوادم واتساب...';
  session.pairingCode = null;
  session.qrDataUrl = null;
  broadcastSession(session);

  const { authDir } = getSafeSessionDir(cleanPhone);
  await fs.promises.mkdir(authDir, { recursive: true });

  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  let version;
  try {
    const fetched = await fetchLatestBaileysVersion();
    version = fetched.version;
  } catch {
    version = undefined;
  }

  // Guard in case session was removed while awaiting version/auth
  if (session.removed || session.socketNonce !== nonce) return session;

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    logger: baileysLogger,
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
    },
    browser: Browsers.macOS('Chrome'),
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
    generateHighQualityLinkPreview: false,
  });

  session.sock = sock;
  sock._session = session;
  let pairingRequestedForNonce = false;

  sock.ev.on('creds.update', async () => {
    try {
      await saveCreds();
    } catch (err) {
      console.error(`[${cleanPhone}] Failed to save creds:`, err?.message || err);
    }
  });

  sock.ev.on('contacts.upsert', (contacts) => {
    if (session.removed || session.socketNonce !== nonce) return;
    recordContactsMapping(session, contacts);
  });

  sock.ev.on('contacts.update', (updates) => {
    if (session.removed || session.socketNonce !== nonce) return;
    recordContactsMapping(session, updates);
  });

  sock.ev.on('messaging-history.set', (history) => {
    if (session.removed || session.socketNonce !== nonce) return;
    if (Array.isArray(history?.contacts)) {
      recordContactsMapping(session, history.contacts);
    }
  });

  sock.ev.on('lid-mapping.update', (mapping) => {
    if (session.removed || session.socketNonce !== nonce) return;
    const pairs = Array.isArray(mapping) ? mapping : [mapping];
    for (const pair of pairs) {
      const pn = cleanPnJid(pair?.pn);
      const lid = cleanLidJid(pair?.lid);
      if (pn && pair?.lid) {
        session.lidToPnMap.set(pair.lid, pn);
        if (lid) session.lidToPnMap.set(lid, pn);
        schedulePersist();
      }
    }
  });

  sock.ev.on('connection.update', async (update) => {
    if (session.removed || session.socketNonce !== nonce) return;

    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      try {
        session.qrDataUrl = await QRCode.toDataURL(qr, {
          width: 260,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
      } catch {
        session.qrDataUrl = null;
      }

      if (session.pairingMethod === 'code' && !state.creds.registered && !pairingRequestedForNonce) {
        pairingRequestedForNonce = true;
        session.connectionStatus = 'waiting_pairing';
        session.statusMessage = 'جاري طلب رمز الاقتران المكون من 8 خانات...';
        broadcastSession(session);

        try {
          await delay(350);
          if (session.removed || session.socketNonce !== nonce) return;
          const rawCode = await sock.requestPairingCode(cleanPhone);
          const formatted = formatPairingCode(rawCode);
          session.connectionStatus = 'waiting_pairing';
          session.pairingCode = formatted;
          session.statusMessage = 'أدخل هذا الرمز في واتساب على هاتفك (الأجهزة المرتبطة).';
          broadcastSession(session);

          io.emit('pairing-code', {
            phoneNumber: cleanPhone,
            displayPhone: session.displayPhone,
            code: formatted,
          });
          if (options.requestSocketId) {
            io.to(options.requestSocketId).emit('pairing-code', {
              phoneNumber: cleanPhone,
              displayPhone: session.displayPhone,
              code: formatted,
            });
          }
        } catch (err) {
          session.connectionStatus = 'disconnected';
          session.statusMessage = `فشل طلب رمز الاقتران: ${err?.message || 'أعد المحاولة'}`;
          broadcastSession(session);
          const errPayload = {
            phoneNumber: cleanPhone,
            message: `تعذّر إصدار رمز الاقتران للرقم +${cleanPhone}: ${err?.message || 'تم رفض الاتصال'}`,
          };
          io.emit('pairing-error', errPayload);
        }
      } else if (!state.creds.registered) {
        session.connectionStatus = 'waiting_pairing';
        session.statusMessage = 'امسح رمز الاستجابة السريعة QR من الأجهزة المرتبطة في واتساب.';
        broadcastSession(session);
        io.emit('qr-code', {
          phoneNumber: cleanPhone,
          displayPhone: session.displayPhone,
          qrDataUrl: session.qrDataUrl,
        });
      }
    }

    if (connection === 'open') {
      session.reconnectAttempts = 0;
      session.connectionStatus = 'connected';
      session.pairingCode = null;
      session.qrDataUrl = null;
      session.statusMessage = 'متصل وجاهز لمراقبة حالات جهات الاتصال';
      session.connectedUser = {
        id: sock.user?.id || `${cleanPhone}@s.whatsapp.net`,
        name: sock.user?.name || session.displayPhone,
      };
      broadcastSession(session);
      schedulePersist();

      pushActivityLog({
        accountPhone: cleanPhone,
        contactName: session.connectedUser.name,
        contactPhone: session.displayPhone,
        mediaType: 'النظام',
        level: 'info',
        message: 'تم ربط حساب واتساب بنجاح وبدأت مراقبة الحالات الواردة',
      });
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const errMsg = lastDisconnect?.error?.message || 'انقطع الاتصال';
      const isLoggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;

      if (isLoggedOut) {
        session.connectionStatus = 'disconnected';
        session.pairingCode = null;
        session.qrDataUrl = null;
        session.statusMessage = 'تم تسجيل الخروج من الهاتف. اضغط إعادة الربط أو احذف الجلسة.';
        session.sock = null;
        try {
          await fs.promises.rm(authDir, { recursive: true, force: true });
        } catch {
          // Ignore cleanup errors
        }
        broadcastSession(session);
        schedulePersist();

        pushActivityLog({
          accountPhone: cleanPhone,
          contactName: session.connectedUser?.name || session.displayPhone,
          contactPhone: session.displayPhone,
          mediaType: 'النظام',
          level: 'warning',
          message: 'تم إنهاء الجلسة من تطبيق واتساب على الهاتف وتم مسح بيانات الاعتماد.',
        });
        return;
      }

      session.connectionStatus = 'connecting';
      session.reconnectAttempts += 1;
      const backoffMs =
        statusCode === DisconnectReason.restartRequired
          ? 1200
          : Math.min(2000 * Math.pow(1.6, Math.min(session.reconnectAttempts - 1, 6)), 30000);

      session.statusMessage = `إعادة الاتصال خلال ${Math.round(backoffMs / 1000)} ثوانٍ (${errMsg})...`;
      broadcastSession(session);

      session.reconnectTimer = setTimeout(() => {
        if (!session.removed && session.socketNonce === nonce) {
          void startSessionSocket(cleanPhone, { pairingMethod: session.pairingMethod }).catch(
            (e) => {
              console.error(`[${cleanPhone}] Reconnect error:`, e?.message || e);
            }
          );
        }
      }, backoffMs);
    }
  });

  sock.ev.on('messages.upsert', async (upsert) => {
    if (session.removed || session.socketNonce !== nonce) return;
    if (upsert?.type !== 'notify') return;
    const messages = upsert?.messages;
    if (!Array.isArray(messages) || messages.length === 0) return;

    for (const msg of messages) {
      if (msg?.key?.remoteJid === 'status@broadcast') {
        void handleIncomingStatus(session, sock, msg);
      } else {
        void handleIncomingCommandMessage(session, sock, msg);
      }
    }
  });

  return session;
}

async function destroySession(phoneNumber) {
  const cleanPhone = normalizePhoneNumber(phoneNumber);
  if (!isValidPhone(cleanPhone)) {
    throw new Error('Invalid phone number');
  }
  const session = sessionsMap.get(cleanPhone);
  if (session) {
    session.removed = true;
    session.socketNonce += 1;
    if (session.reconnectTimer) {
      clearTimeout(session.reconnectTimer);
      session.reconnectTimer = null;
    }
    if (session.sock) {
      try {
        await session.sock.logout().catch(() => {});
        session.sock.ev.removeAllListeners();
        session.sock.end(undefined);
      } catch {
        // Ignore socket teardown errors
      }
      session.sock = null;
    }
    sessionsMap.delete(cleanPhone);
  }

  try {
    const { sessionRoot } = getSafeSessionDir(cleanPhone);
    await fs.promises.rm(sessionRoot, { recursive: true, force: true });
  } catch (err) {
    console.error(`[${cleanPhone}] Failed to remove auth directory:`, err?.message || err);
  }

  await persistNow();
  io.emit('session-removed', { phoneNumber: cleanPhone });
  io.emit('sessions_update', {
    maxSessions: MAX_SESSIONS,
    sessions: Array.from(sessionsMap.values()).map(serializeSession),
    globalStats: computeGlobalStats(),
  });
  return cleanPhone;
}

function updateSessionSetting(phoneNumber, key, value) {
  const cleanPhone = normalizePhoneNumber(phoneNumber);
  const session = sessionsMap.get(cleanPhone);
  if (!session) return null;

  if (key === 'autoView' || key === 'autoLike' || key === 'autoGhaithanReply') {
    session.settings[key] = Boolean(value);
  } else if (key === 'heartMode') {
    session.settings.heartMode = value === 'fixed' ? 'fixed' : 'random';
  } else if (key === 'fixedHeart') {
    if (HEART_PALETTE.includes(value)) {
      session.settings.fixedHeart = value;
      session.settings.heartMode = 'fixed';
    }
  } else {
    return null;
  }

  broadcastSession(session);
  schedulePersist();
  return session;
}

// -----------------------------------------------------------------------------
// REST API Endpoints
// -----------------------------------------------------------------------------
app.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const stats = computeGlobalStats();
  res.json({
    ok: true,
    uptimeSeconds: Math.floor(process.uptime()),
    activeAccounts: stats.activeAccounts,
    connectedAccounts: stats.connectedAccounts,
    maxSessions: MAX_SESSIONS,
  });
});

app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const stats = computeGlobalStats();
  res.json({
    ok: true,
    uptimeSeconds: Math.floor(process.uptime()),
    activeAccounts: stats.activeAccounts,
    connectedAccounts: stats.connectedAccounts,
    maxSessions: MAX_SESSIONS,
  });
});

app.get('/api/state', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(buildStatePayload());
});

app.post('/api/sessions/pair', async (req, res) => {
  const cleanPhone = normalizePhoneNumber(req.body?.phoneNumber);
  const method = req.body?.method === 'qr' ? 'qr' : 'code';

  if (!isValidPhone(cleanPhone)) {
    return res.status(400).json({
      error: 'يرجى إدخال رقم هاتف دولي صحيح (من 7 إلى 15 رقماً مع رمز الدولة).',
    });
  }

  try {
    const session = await startSessionSocket(cleanPhone, { pairingMethod: method });
    return res.status(202).json({
      ok: true,
      session: serializeSession(session),
    });
  } catch (err) {
    return res.status(400).json({
      error: err?.message || 'تعذّر بدء جلسة الاقتران.',
    });
  }
});

app.post('/api/sessions/:phone/settings', (req, res) => {
  const cleanPhone = normalizePhoneNumber(req.params.phone);
  const { key, value } = req.body || {};
  const updated = updateSessionSetting(cleanPhone, key, value);
  if (!updated) {
    return res.status(404).json({ error: 'لم يتم العثور على الجلسة أو الإعداد المطلوب.' });
  }
  return res.json({ ok: true, session: serializeSession(updated) });
});

app.post('/api/sessions/:phone/reconnect', async (req, res) => {
  const cleanPhone = normalizePhoneNumber(req.params.phone);
  if (!isValidPhone(cleanPhone) || !sessionsMap.has(cleanPhone)) {
    return res.status(404).json({ error: 'الجلسة غير موجودة.' });
  }
  const method = req.body?.method === 'qr' ? 'qr' : req.body?.method === 'code' ? 'code' : undefined;
  try {
    const session = await startSessionSocket(cleanPhone, { pairingMethod: method });
    return res.json({ ok: true, session: serializeSession(session) });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'فشلت إعادة الاتصال' });
  }
});

app.post('/api/sessions/:phone/logout', async (req, res) => {
  const cleanPhone = normalizePhoneNumber(req.params.phone);
  if (!isValidPhone(cleanPhone)) {
    return res.status(400).json({ error: 'رقم الهاتف غير صالح.' });
  }
  try {
    await destroySession(cleanPhone);
    return res.json({ ok: true, phoneNumber: cleanPhone });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'تعذّر فصل وحذف الجلسة.' });
  }
});

app.post('/api/logs/clear', async (_req, res) => {
  activityLogs = [];
  await persistNow();
  io.emit('logs-cleared');
  res.json({ ok: true });
});

app.post('/api/stats/reset', async (_req, res) => {
  await resetAllStatsAndLogs();
  res.json({ ok: true });
});

// -----------------------------------------------------------------------------
// Socket.IO Real-Time Events
// -----------------------------------------------------------------------------
io.on('connection', (socket) => {
  socket.emit('bot-state', buildStatePayload());

  socket.on('request-pairing', async (payload = {}) => {
    const cleanPhone = normalizePhoneNumber(payload.phoneNumber);
    const method = payload.method === 'qr' ? 'qr' : 'code';

    if (!isValidPhone(cleanPhone)) {
      socket.emit('pairing-error', {
        phoneNumber: cleanPhone,
        message: 'يرجى إدخال رقم هاتف دولي صحيح (من 7 إلى 15 رقماً مع رمز الدولة).',
      });
      return;
    }

    try {
      await startSessionSocket(cleanPhone, {
        pairingMethod: method,
        requestSocketId: socket.id,
      });
    } catch (err) {
      socket.emit('pairing-error', {
        phoneNumber: cleanPhone,
        message: err?.message || 'تعذّر بدء جلسة الاقتران.',
      });
    }
  });

  socket.on('toggle-setting', (payload = {}) => {
    updateSessionSetting(payload.phoneNumber, payload.key, payload.value);
  });

  socket.on('reconnect-session', async (payload = {}) => {
    const cleanPhone = normalizePhoneNumber(payload.phoneNumber);
    if (!isValidPhone(cleanPhone) || !sessionsMap.has(cleanPhone)) return;
    const method = payload.method === 'qr' ? 'qr' : payload.method === 'code' ? 'code' : undefined;
    try {
      await startSessionSocket(cleanPhone, { pairingMethod: method, requestSocketId: socket.id });
    } catch (err) {
      socket.emit('pairing-error', {
        phoneNumber: cleanPhone,
        message: err?.message || 'تعذّرت إعادة الاتصال.',
      });
    }
  });

  socket.on('disconnect-session', async (payload = {}, ack) => {
    const cleanPhone = normalizePhoneNumber(payload.phoneNumber);
    if (!isValidPhone(cleanPhone)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Invalid phone number' });
      return;
    }
    try {
      await destroySession(cleanPhone);
      if (typeof ack === 'function') ack({ ok: true, phoneNumber: cleanPhone });
    } catch (err) {
      if (typeof ack === 'function') ack({ ok: false, error: err?.message || 'Delete failed' });
    }
  });

  socket.on('clear-logs', async () => {
    activityLogs = [];
    await persistNow();
    io.emit('logs-cleared');
  });

  socket.on('reset_stats', async () => {
    await resetAllStatsAndLogs();
  });
});

// Fallback to public/index.html
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) return next();
  return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// -----------------------------------------------------------------------------
// Boot Sequence & Graceful Shutdown
// -----------------------------------------------------------------------------
loadRegistry();

httpServer.listen(PORT, '0.0.0.0', async () => {
  console.log(`StatusPulse Baileys Server listening on http://0.0.0.0:${PORT}`);

  // Restore saved sessions in staggered intervals to prevent startup spikes
  const savedPhones = Array.from(sessionsMap.keys());
  for (let i = 0; i < savedPhones.length; i++) {
    const phone = savedPhones[i];
    setTimeout(() => {
      if (sessionsMap.has(phone)) {
        void startSessionSocket(phone).catch((err) => {
          console.error(`[${phone}] Restore failed:`, err?.message || err);
        });
      }
    }, i * 450);
  }
});

async function shutdown() {
  for (const session of sessionsMap.values()) {
    if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
    try {
      session.sock?.end(undefined);
    } catch {
      // Ignore shutdown socket errors
    }
  }
  await persistNow();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
