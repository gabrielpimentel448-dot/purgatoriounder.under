require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const multer = require('multer');

const { pool, initDatabase } = require('./db');
const { requestOtp, verifyOtp, logoutAdmin, checkAdminSession, requireAdmin } = require('./auth');
const { uploadAudioToDrive, streamDriveAudio } = require('./driveStream');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '15mb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: { error: 'Muitas tentativas de login. Aguarde 15 minutos.' }
});

// Upload storage (mobile images & audio)
const imageStorage = multer.diskStorage({
  destination: path.join(__dirname, '..', 'uploads', 'images'),
  filename: (_, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'))
});
const audioStorage = multer.diskStorage({
  destination: path.join(__dirname, '..', 'uploads', 'audio'),
  filename: (_, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'))
});
const uploadImage = multer({ storage: imageStorage, limits: { fileSize: 20 * 1024 * 1024 } });
const uploadAudio = multer({ storage: audioStorage, limits: { fileSize: 500 * 1024 * 1024 } });

// Static files & uploads
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Auth routes (Strictly purgatoriounder@gmail.com)
app.post('/api/auth/request-otp', authLimiter, requestOtp);
app.post('/api/auth/verify-otp', authLimiter, verifyOtp);
app.post('/api/auth/logout', logoutAdmin);
app.get('/api/auth/session', checkAdminSession);

// Public State API
app.get('/api/public/state', async (req, res) => {
  try {
    const [heroRes, artistsRes, tracksRes, playlistsRes, eventsRes] = await Promise.all([
      pool.query("SELECT value FROM site_settings WHERE key = 'hero'"),
      pool.query("SELECT * FROM artists WHERE status = 'published' ORDER BY created_at DESC"),
      pool.query("SELECT * FROM tracks WHERE status = 'published' ORDER BY created_at DESC"),
      pool.query("SELECT * FROM playlists WHERE status = 'published' ORDER BY created_at DESC"),
      pool.query("SELECT * FROM events WHERE status = 'published' ORDER BY created_at DESC")
    ]);
    res.json({
      hero: heroRes.rows[0]?.value || { title: 'PURGATÓRIO UNDER', subtitle: 'MÚSICA ELETRÔNICA INDEPENDENTE', ctaLabel: 'OUVIR AGORA', bannerImage: '' },
      artists: artistsRes.rows,
      tracks: tracksRes.rows,
      playlists: playlistsRes.rows,
      events: eventsRes.rows
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Direct Audio Stream Proxy (Google Drive -> Site Player, NEVER opens Drive)
app.get('/api/stream/drive/:fileId', streamDriveAudio);

// Local uploaded audio streaming with HTTP 206 Range support
app.get('/api/stream/local/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(__dirname, '..', 'uploads', 'audio', safeName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Áudio não encontrado.' });

  const stat = fs.statSync(filePath);
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': 'audio/mpeg',
      'Content-Disposition': 'inline'
    });
    return fs.createReadStream(filePath, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Length': stat.size, 'Content-Type': 'audio/mpeg', 'Content-Disposition': 'inline' });
  return fs.createReadStream(filePath).pipe(res);
});

// Admin Mobile Upload Endpoints
app.post('/api/admin/upload/image', requireAdmin, uploadImage.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhuma imagem enviada.' });
  return res.json({ ok: true, url: '/uploads/images/' + req.file.filename });
});

app.post('/api/admin/upload/audio', requireAdmin, uploadAudio.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum áudio enviado.' });
  try {
    const driveFile = await uploadAudioToDrive(req.file.path, req.file.originalname, req.file.mimetype);
    if (driveFile && driveFile.id) {
      fs.unlink(req.file.path, () => {});
      return res.json({
        ok: true,
        storage: 'google_drive',
        driveFileId: driveFile.id,
        streamUrl: '/api/stream/drive/' + driveFile.id
      });
    }
    return res.json({
      ok: true,
      storage: 'vps_local',
      streamUrl: '/api/stream/local/' + req.file.filename
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Admin CRUD Endpoints
app.post('/api/admin/artists', requireAdmin, async (req, res) => {
  const a = req.body;
  await pool.query(
    `INSERT INTO artists (id, name, location, genres, bio, avatar_url, banner_url, instagram_url, soundcloud_url, youtube_url, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (id) DO UPDATE SET name=$2, location=$3, genres=$4, bio=$5, avatar_url=$6, banner_url=$7, instagram_url=$8, soundcloud_url=$9, youtube_url=$10, status=$11, updated_at=NOW()`,
    [a.id, a.name, a.location, JSON.stringify(a.genres || []), a.bio || '', a.avatarImage || '', a.bannerImage || '', a.instagramUrl || '', a.soundcloudUrl || '', a.youtubeUrl || '', a.status || 'published']
  );
  res.json({ ok: true });
});

app.post('/api/admin/tracks', requireAdmin, async (req, res) => {
  const t = req.body;
  await pool.query(
    `INSERT INTO tracks (id, title, artist_id, artist_name, genre, duration, drive_file_id, drive_url, local_audio_path, cover_url, soundcloud_url, youtube_url, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (id) DO UPDATE SET title=$2, artist_id=$3, artist_name=$4, genre=$5, duration=$6, drive_file_id=$7, drive_url=$8, local_audio_path=$9, cover_url=$10, soundcloud_url=$11, youtube_url=$12, status=$13, updated_at=NOW()`,
    [t.id, t.title, t.artistId || null, t.artistName || 'PURGATÓRIO UNDER', t.genre || 'Hard Techno', t.duration || 'SET', t.driveFileId || '', t.driveUrl || '', t.audioUrl || '', t.coverImage || '', t.soundcloudUrl || '', t.youtubeUrl || '', t.status || 'published']
  );
  res.json({ ok: true });
});

app.post('/api/admin/playlists', requireAdmin, async (req, res) => {
  const p = req.body;
  await pool.query(
    `INSERT INTO playlists (id, name, genre, cover_url, track_ids, status)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (id) DO UPDATE SET name=$2, genre=$3, cover_url=$4, track_ids=$5, status=$6, updated_at=NOW()`,
    [p.id, p.name, p.genre || 'Underground', p.coverImage || '', JSON.stringify(p.trackIds || []), p.status || 'published']
  );
  res.json({ ok: true });
});

app.post('/api/admin/events', requireAdmin, async (req, res) => {
  const ev = req.body;
  await pool.query(
    `INSERT INTO events (id, title, date_label, location, lineup, ticket_url, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (id) DO UPDATE SET title=$2, date_label=$3, location=$4, lineup=$5, ticket_url=$6, status=$7, updated_at=NOW()`,
    [ev.id, ev.title, ev.dateLabel || 'EM BREVE', ev.location || 'Belo Horizonte - MG', ev.lineup || '', ev.ticketUrl || '', ev.status || 'published']
  );
  res.json({ ok: true });
});

app.post('/api/admin/hero', requireAdmin, async (req, res) => {
  await pool.query(
    `INSERT INTO site_settings (key, value, updated_at) VALUES ('hero', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET value = $1, updated_at = NOW()`,
    [JSON.stringify(req.body)]
  );
  res.json({ ok: true });
});

app.delete('/api/admin/:entity/:id', requireAdmin, async (req, res) => {
  const allowed = { artists: 'artists', tracks: 'tracks', playlists: 'playlists', events: 'events' };
  const table = allowed[req.params.entity];
  if (!table) return res.status(400).json({ error: 'Entidade inválida.' });
  await pool.query(`DELETE FROM ${table} WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
});

// SPA Fallback
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

initDatabase()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[PURGATÓRIO UNDER] Servidor ativo na porta ${PORT} — https://www.purgatoriounder.under`);
    });
  })
  .catch((err) => {
    console.error('[FATAL DB INIT]', err);
    process.exit(1);
  });
