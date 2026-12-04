// quote-mail.js — รับแบบฟอร์มขอใบเสนอราคาแล้วส่งเข้าอีเมล
// ใช้กับ Express:  app.use(express.json());  app.use('/api/quote', require('./quote-mail'));
// ต้องติดตั้ง:  npm install nodemailer
//
// ตั้งค่าที่ Render > Environment (ห้ามใส่รหัสผ่านในโค้ด):
//   SMTP_HOST   smtp.gmail.com
//   SMTP_PORT   465
//   SMTP_USER   อีเมลที่ใช้ส่ง (เช่น บัญชี Gmail ของบริษัท)
//   SMTP_PASS   App Password 16 หลักของ Gmail (ไม่ใช่รหัสผ่านปกติ)
//   MAIL_TO     อีเมลที่ต้องการรับใบเสนอราคา (คั่นหลายอีเมลด้วย ,)
const express = require('express');
const nodemailer = require('nodemailer');

const router = express.Router();

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT || 465),
  secure: Number(process.env.SMTP_PORT || 465) === 465,
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clip = (v, n = 1000) => String(v ?? '').slice(0, n).trim();

// กันส่งรัว: 5 ครั้ง / 10 นาที ต่อ IP
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 600000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 5;
}

router.post('/', express.json({ limit: '20kb' }), async (req, res) => {
  try {
    if (limited(req.ip)) return res.status(429).json({ ok: false, error: 'too-many-requests' });

    const b = req.body || {};
    const d = {
      name: clip(b.name, 120),
      phone: clip(b.phone, 30),
      email: clip(b.email, 160),
      units: clip(b.units, 30),
      project: clip(b.project, 200),
      type: clip(b.type, 80),
      services: Array.isArray(b.services) ? b.services.slice(0, 10).map((s) => clip(s, 80)) : [],
      message: clip(b.message, 3000)
    };

    if (!d.name || !d.phone || !d.project) return res.status(400).json({ ok: false, error: 'missing-fields' });
    if (!/^[0-9+\-\s()]{9,15}$/.test(d.phone)) return res.status(400).json({ ok: false, error: 'bad-phone' });
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return res.status(400).json({ ok: false, error: 'bad-email' });

    const rows = [
      ['ชื่อ-นามสกุล', d.name], ['เบอร์โทร', d.phone], ['อีเมล', d.email || '-'],
      ['ชื่อโครงการ', d.project], ['ประเภทโครงการ', d.type || '-'], ['จำนวนหน่วย', d.units || '-'],
      ['บริการที่สนใจ', d.services.join(', ') || '-'], ['รายละเอียดเพิ่มเติม', d.message || '-']
    ];
    const html = '<table cellpadding="8" style="border-collapse:collapse;font-family:Tahoma,sans-serif;font-size:15px">' +
      rows.map(([k, v]) => `<tr><td style="border:1px solid #ddd;background:#f6f8fc;font-weight:bold">${esc(k)}</td><td style="border:1px solid #ddd">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('') +
      '</table>';

    await transporter.sendMail({
      from: `"เว็บไซต์ ริช แอสเซท เมเนเจอร์" <${process.env.SMTP_USER}>`,
      to: process.env.MAIL_TO,
      replyTo: d.email || undefined,
      subject: `ขอใบเสนอราคา: ${d.project} (${d.name})`,
      text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
      html
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('quote-mail error:', err.message);
    res.status(500).json({ ok: false, error: 'send-failed' });
  }
});

module.exports = router;
