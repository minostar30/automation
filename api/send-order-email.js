/**
 * Vercel Serverless Function: 발주 이메일 발송
 * 환경 변수: GMAIL_USER, GMAIL_APP_PASSWORD
 */
const nodemailer = require('nodemailer');

function getOrderQty(item) {
  if (item.currentStock >= item.safetyStock) return 0;
  const shortage = item.safetyStock - item.currentStock;
  return Math.max(item.moq, shortage);
}

function buildEmailBody(supplier, items, storeName) {
  const itemList = items
    .map(
      (it) =>
        `- ${it.name}: ${getOrderQty(it)}${it.unit} (현재 ${it.currentStock}${it.unit}, 안전재고 ${it.safetyStock}${it.unit})`
    )
    .join('\n');

  return `안녕하세요 ${supplier.name} ${supplier.manager} 담당자님.

도미노피자 ${storeName}입니다.
아래 품목에 대해 발주 요청드립니다.

${itemList}

첨부한 발주서 확인 부탁드립니다.
감사합니다.`;
}

function buildEmailSubject(supplier, storeName) {
  const today = new Date().toISOString().slice(0, 10);
  return `[발주요청] ${storeName} / ${supplier.name} / ${today}`;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'POST만 허용됩니다.' });
  }

  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;

  if (!user || !pass) {
    return res.status(500).json({
      success: false,
      error: 'Gmail 환경 변수(GMAIL_USER, GMAIL_APP_PASSWORD)가 설정되지 않았습니다.',
    });
  }

  try {
    const { supplier, items, storeName } = req.body || {};

    if (!supplier?.email || !Array.isArray(items) || items.length === 0 || !storeName) {
      return res.status(400).json({
        success: false,
        error: 'supplier, items, storeName이 필요합니다.',
      });
    }

    const subject = buildEmailSubject(supplier, storeName);
    const body = buildEmailBody(supplier, items, storeName);

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass: pass.replace(/\s/g, '') },
    });

    await transporter.sendMail({
      from: `"도미노피자 ${storeName}" <${user}>`,
      to: supplier.email,
      subject,
      text: body,
    });

    return res.status(200).json({ success: true, message: '이메일이 발송되었습니다.' });
  } catch (err) {
    console.error('Email send error:', err);
    return res.status(500).json({
      success: false,
      error: err.message || '이메일 발송 중 오류가 발생했습니다.',
    });
  }
};
