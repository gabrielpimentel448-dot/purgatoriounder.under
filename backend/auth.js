const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const { pool } = require('./db');

const OWNER_EMAIL = (process.env.ADMIN_EMAIL || 'purgatoriounder@gmail.com').trim().toLowerCase();
const JWT_SECRET = process.env.JWT_SECRET || 'troque-esta-chave-secreta-no-env-da-vps';
const COOKIE_NAME = 'purgatorio_adm_token';

function normalizeEmail(email) {
  return String(email || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function hashOtp(code) {
  return crypto.createHash('sha256').update(String(code) + ':' + JWT_SECRET).digest('hex');
}

function createMailer() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function requestOtp(req, res) {
  const email = normalizeEmail(req.body.email);
  if (email !== OWNER_EMAIL) {
    return res.status(403).json({ error: 'Acesso negado. Somente purgatoriounder@gmail.com pode acessar o ADM.' });
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashOtp(code);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await pool.query('UPDATE admin_otps SET used = TRUE WHERE email = $1 AND used = FALSE', [OWNER_EMAIL]);
  await pool.query(
    'INSERT INTO admin_otps (email, code_hash, expires_at) VALUES ($1, $2, $3)',
    [OWNER_EMAIL, codeHash, expiresAt]
  );

  const mailer = createMailer();
  if (mailer) {
    await mailer.sendMail({
      from: `"PURGATÓRIO ADMIN" <${process.env.SMTP_USER}>`,
      to: OWNER_EMAIL,
      subject: `Código de Acesso ADM — PURGATÓRIO UNDER: ${code}`,
      html: `
        <div style="background:#050606;color:#e8ecea;padding:28px;font-family:Arial,sans-serif;border:1px solid #00FF41;">
          <h2 style="color:#00FF41;letter-spacing:2px;margin:0 0 12px;">PURGATÓRIO ADMIN</h2>
          <p>Seu código único de verificação para acessar o painel administrativo de <strong>https://www.purgatoriounder.under</strong>:</p>
          <div style="font-size:32px;font-weight:bold;letter-spacing:10px;color:#00FF41;background:#0c110e;padding:16px;text-align:center;border-radius:8px;margin:18px 0;">${code}</div>
          <p style="font-size:12px;color:#8c9492;">Válido por 10 minutos. Se você não solicitou este acesso, ignore este e-mail.</p>
        </div>
      `
    });
    return res.json({ ok: true, message: 'Código OTP enviado para purgatoriounder@gmail.com.' });
  } else {
    console.log(`[AUTH DEV] Código OTP para ${OWNER_EMAIL}: ${code}`);
    return res.json({ ok: true, message: 'SMTP não configurado no .env; consulte o log do servidor para o código OTP.' });
  }
}

async function verifyOtp(req, res) {
  const email = normalizeEmail(req.body.email);
  const code = String(req.body.code || '').trim();
  if (email !== OWNER_EMAIL) {
    return res.status(403).json({ error: 'E-mail não autorizado.' });
  }

  const result = await pool.query(
    'SELECT * FROM admin_otps WHERE email = $1 AND used = FALSE AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
    [OWNER_EMAIL]
  );
  const record = result.rows[0];
  if (!record) {
    return res.status(401).json({ error: 'Código expirado ou inexistente. Solicite um novo código.' });
  }

  if (record.attempts >= 5) {
    await pool.query('UPDATE admin_otps SET used = TRUE WHERE id = $1', [record.id]);
    return res.status(429).json({ error: 'Limite de tentativas excedido. Solicite um novo código.' });
  }

  if (hashOtp(code) !== record.code_hash) {
    await pool.query('UPDATE admin_otps SET attempts = attempts + 1 WHERE id = $1', [record.id]);
    return res.status(401).json({ error: 'Código incorreto.' });
  }

  await pool.query('UPDATE admin_otps SET used = TRUE WHERE id = $1', [record.id]);
  await pool.query(
    'INSERT INTO audit_logs (actor_email, action, ip_address) VALUES ($1, $2, $3)',
    [OWNER_EMAIL, 'ADMIN_LOGIN_OTP', req.ip || '']
  );

  const token = jwt.sign({ email: OWNER_EMAIL, role: 'owner' }, JWT_SECRET, { expiresIn: '24h' });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000
  });
  return res.json({ ok: true, email: OWNER_EMAIL });
}

function logoutAdmin(req, res) {
  res.clearCookie(COOKIE_NAME);
  return res.json({ ok: true });
}

function checkAdminSession(req, res) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return res.json({ authenticated: false });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return res.json({ authenticated: payload.email === OWNER_EMAIL, email: payload.email });
  } catch {
    return res.json({ authenticated: false });
  }
}

function requireAdmin(req, res, next) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Acesso restrito ao PURGATÓRIO ADMIN.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.email !== OWNER_EMAIL) return res.status(403).json({ error: 'Não autorizado.' });
    req.admin = payload;
    return next();
  } catch {
    return res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' });
  }
}

module.exports = { requestOtp, verifyOtp, logoutAdmin, checkAdminSession, requireAdmin };
