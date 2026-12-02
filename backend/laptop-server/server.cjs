/*
 * Private Wi-Fi development server.
 * It is intentionally separate from the production Prisma/PostGIS backend.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const express = require('express');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const PORT = Number(process.env.LAPTOP_SERVER_PORT || 4000);
const HOST = process.env.LAPTOP_SERVER_HOST || '0.0.0.0';
const JWT_SECRET = process.env.LAPTOP_SERVER_JWT_SECRET || 'pothole-reporter-private-wifi-only';
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'pothole-reporter.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT UNIQUE,
    email TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    refresh_token TEXT,
    state TEXT,
    district TEXT,
    locality TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    report_type TEXT NOT NULL,
    media_key TEXT NOT NULL,
    media_type TEXT NOT NULL,
    metadata_json TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const developmentUser = db.prepare('SELECT id FROM users WHERE phone = ?').get('9999999999');
if (!developmentUser) {
  db.prepare(`
    INSERT INTO users (id, name, phone, password_hash, state, district, locality, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'development-citizen',
    'Bhargav Test',
    '9999999999',
    bcrypt.hashSync('Citizen@123', 10),
    'Andhra Pradesh',
    'Guntur',
    'Guntur',
    new Date().toISOString()
  );
}

function cleanPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    phone: user.phone || null,
    email: user.email || null,
    state: user.state || null,
    district: user.district || null,
    locality: user.locality || null,
  };
}

function issueTokens(user) {
  const payload = { userId: user.id, role: 'public' };
  return {
    accessToken: jwt.sign(payload, JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' }),
    refreshToken: jwt.sign(payload, JWT_SECRET, { algorithm: 'HS256', expiresIn: '7d' }),
  };
}

function storeRefreshToken(userId, refreshToken) {
  db.prepare('UPDATE users SET refresh_token = ? WHERE id = ?')
    .run(crypto.createHash('sha256').update(refreshToken).digest('hex'), userId);
}

function authenticate(req, res, next) {
  const value = req.header('Authorization');
  if (!value?.startsWith('Bearer ')) return res.status(401).json({ error: 'Sign in is required.' });
  try {
    req.user = jwt.verify(value.slice(7), JWT_SECRET, { algorithms: ['HS256'] });
    return next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (_req, file, callback) => callback(null, `${crypto.randomUUID()}${path.extname(file.originalname || '')}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!file.mimetype.startsWith('image/') && !file.mimetype.startsWith('video/')) {
      return callback(new Error('Only image and video files are allowed.'));
    }
    return callback(null, true);
  },
});

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Platform');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
  if (_req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});

function health(_req, res) {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const reportCount = db.prepare('SELECT COUNT(*) AS count FROM reports').get().count;
  res.json({ status: 'ok', mode: 'private-wifi-laptop', users: userCount, reports: reportCount });
}
app.get('/api/health', health);
app.get('/api/v1/health', health);

app.post('/api/v1/auth/login', (req, res) => {
  const identifier = String(req.body.identifier || req.body.phone || req.body.email || '');
  const isEmail = identifier.includes('@');
  const user = isEmail
    ? db.prepare('SELECT * FROM users WHERE email = ?').get(identifier.trim().toLowerCase())
    : db.prepare('SELECT * FROM users WHERE phone = ?').get(cleanPhone(identifier));
  if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid mobile number or password.' });
  }
  const tokens = issueTokens(user);
  storeRefreshToken(user.id, tokens.refreshToken);
  return res.json({ user: publicUser(user), ...tokens });
});

app.post('/api/v1/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const phone = cleanPhone(req.body.phone);
  const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
  const password = String(req.body.password || '');
  if (name.length < 2 || !/^[6-9]\d{9}$/.test(phone) || password.length < 8) {
    return res.status(400).json({ error: 'Enter a name, a valid mobile number, and a password of at least 8 characters.' });
  }
  if (db.prepare('SELECT id FROM users WHERE phone = ? OR email = ?').get(phone, email)) {
    return res.status(400).json({ error: 'An account already exists with these details.' });
  }
  const user = {
    id: crypto.randomUUID(), name, phone, email,
    password_hash: bcrypt.hashSync(password, 10),
    state: req.body.state || null, district: req.body.district || null, locality: req.body.locality || null,
    created_at: new Date().toISOString(),
  };
  db.prepare(`INSERT INTO users (id, name, phone, email, password_hash, state, district, locality, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    user.id, user.name, user.phone, user.email, user.password_hash, user.state, user.district, user.locality, user.created_at
  );
  const tokens = issueTokens(user);
  storeRefreshToken(user.id, tokens.refreshToken);
  return res.status(201).json({ user: publicUser(user), ...tokens });
});

app.post('/api/v1/auth/refresh', (req, res) => {
  try {
    const payload = jwt.verify(String(req.body.refreshToken || ''), JWT_SECRET, { algorithms: ['HS256'] });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
    const expected = crypto.createHash('sha256').update(String(req.body.refreshToken)).digest('hex');
    if (!user || user.refresh_token !== expected) throw new Error('Invalid refresh token');
    const tokens = issueTokens(user);
    storeRefreshToken(user.id, tokens.refreshToken);
    return res.json(tokens);
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
});

app.get('/api/v1/auth/me', authenticate, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.userId);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  return res.json({ user: publicUser(user) });
});

app.post('/api/v1/uploads/evidence', authenticate, (req, res) => {
  upload.single('media')(req, res, (error) => {
    if (error) return res.status(400).json({ error: error.message || 'Upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'No video or photo was provided.' });
    let metadata;
    try {
      metadata = JSON.parse(String(req.body.metadata || ''));
    } catch {
      fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ error: 'Capture metadata is invalid.' });
    }
    const firstLocation = metadata?.locationTrack?.[0];
    const validMode = metadata?.mode === 'single' || metadata?.mode === 'road';
    const mediaMatches = (metadata?.mode === 'single' && req.file.mimetype.startsWith('image/'))
      || (metadata?.mode === 'road' && req.file.mimetype.startsWith('video/'));
    if (!validMode || !mediaMatches || !Number.isFinite(firstLocation?.latitude) || !Number.isFinite(firstLocation?.longitude)) {
      fs.rmSync(req.file.path, { force: true });
      return res.status(400).json({ error: 'The video/photo or its GPS data is invalid.' });
    }
    const report = {
      id: crypto.randomUUID(),
      reporterId: req.user.userId,
      reportType: metadata.mode,
      mediaKey: `uploads/${req.file.filename}`,
      mediaType: req.file.mimetype,
      metadata: JSON.stringify(metadata),
      latitude: firstLocation.latitude,
      longitude: firstLocation.longitude,
      createdAt: new Date().toISOString(),
    };
    db.prepare(`INSERT INTO reports (id, reporter_id, report_type, media_key, media_type, metadata_json, latitude, longitude, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`)
      .run(report.id, report.reporterId, report.reportType, report.mediaKey, report.mediaType, report.metadata,
        report.latitude, report.longitude, report.createdAt);
    return res.status(201).json({
      evidence_id: metadata.captureId || report.id,
      report_id: report.id,
      media_key: report.mediaKey,
      status: 'pending',
    });
  });
});

app.get('/api/v1/reports', authenticate, (req, res) => {
  const reports = db.prepare(`SELECT id, report_type, status, created_at, latitude, longitude
    FROM reports WHERE reporter_id = ? ORDER BY created_at DESC`).all(req.user.userId);
  return res.json({ reports });
});

app.get('/api/v1/map/config', (_req, res) => res.json({
  tileUrlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '(c) OpenStreetMap contributors', minZoom: 7, maxZoom: 18,
}));

app.get('/api/v1/map/reports', (req, res) => {
  const { south, west, north, east } = req.query;
  const reports = db.prepare(`SELECT id, latitude, longitude, status, created_at FROM reports
    WHERE latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ? ORDER BY created_at DESC LIMIT 500`)
    .all(Number(south), Number(north), Number(west), Number(east));
  return res.json({ reports, lastTenderedAt: null });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: 'Laptop server error.' });
});

app.listen(PORT, HOST, () => {
  console.log(`Laptop server ready on http://0.0.0.0:${PORT}`);
  console.log('Seed sign-in: 9999999999 / Citizen@123');
});
