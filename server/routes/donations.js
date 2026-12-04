/**
 * Dons volontaires via SasPay (softpay mobile money).
 *
 * Le flux suit la documentation SasPay :
 * - GET /pricing/my-rates/ pour savoir si le réseau est disponible et s'il
 *   exige un OTP pré-paiement ;
 * - POST /payments/softpay/ pour pousser la demande OU obtenir checkout_url ;
 * - GET /payments/{id}/verify/ pour connaître le statut réel côté gateway ;
 * - POST /payments/{id}/confirm-otp/ pour les rares réseaux qui l'exigent ;
 * - POST /payments/{id}/retry/ pour relancer un paiement échoué.
 *
 * La clé secrète reste côté serveur. Aucun endpoint de solde client n'existe
 * dans l'API SasPay : le solde est vérifié par l'opérateur lors de la
 * confirmation, et le motif d'échec est remonté quand il est disponible.
 */
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';

const router = Router();

const SASPAY_BASE_URL = (process.env.SASPAY_BASE_URL || 'https://api.saspay.me/api/v1').replace(/\/$/, '');
const SASPAY_CURRENCY = (process.env.SASPAY_CURRENCY || 'XAF').trim().toUpperCase();
const SASPAY_COUNTRY = (process.env.SASPAY_COUNTRY || 'CM').trim().toUpperCase();
const MIN_AMOUNT = 200;
const MAX_AMOUNT = 500000;

const ALLOWED_NETWORKS = ['mtn_cm', 'orange_cm'];
const RATES_CACHE_MS = 5 * 60 * 1000;
let ratesCache = { at: 0, rows: null };

function getSecretKey() {
  return (process.env.SASPAY_SECRET_KEY || '').trim();
}

function asText(value, max = 220) {
  return String(value ?? '').trim().slice(0, max);
}

function isTrue(value) {
  return value === true || String(value ?? '').toLowerCase() === 'true';
}

function instructionsText(value) {
  if (Array.isArray(value)) return value.map(v => asText(v, 200)).filter(Boolean).join('\n').slice(0, 500);
  return asText(value, 500);
}

function normalizeAmount(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const amount = Math.round(n);
  if (amount < MIN_AMOUNT || amount > MAX_AMOUNT) return null;
  return amount;
}

function safeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254) return email;
  return 'donateur@qcm-app.local';
}

function splitName(value) {
  const clean = String(value || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!clean) return { first: 'Donateur', last: 'QCM' };
  const parts = clean.split(' ');
  return { first: parts[0].slice(0, 40), last: (parts.slice(1).join(' ') || 'QCM').slice(0, 40) };
}

function normalizePhone(value) {
  const raw = String(value || '').trim().replace(/[\s().-]/g, '');
  if (!raw) return '';
  // La doc accepte +237, 237 et le format local ; on normalise vers le format
  // local attendu par les gateway Cameroun (le numéro est ensuite enregistré
  // côté SasPay avec l'indicatif 237 dans operation_msisdn).
  if (/^\+237[26]\d{8}$/.test(raw)) return raw.slice(4);
  if (/^237[26]\d{8}$/.test(raw)) return raw.slice(3);
  if (/^[26]\d{8}$/.test(raw)) return raw;
  return '';
}

function validPaymentId(value) {
  return /^[a-zA-Z0-9-]{10,80}$/.test(asText(value, 80));
}

function sasHeaders(secretKey, idempotencyKey) {
  const h = {
    Authorization: `Bearer ${secretKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
  if (idempotencyKey) h['Idempotency-Key'] = idempotencyKey;
  return h;
}

async function sasFetch(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const data = await res.json().catch(() => null);
    return { res, data };
  } finally {
    clearTimeout(timer);
  }
}

function pickData(data) {
  if (!data || typeof data !== 'object') return {};
  return (data.data && typeof data.data === 'object') ? data.data : data;
}

function pickRows(data) {
  const payload = pickData(data);
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function errorMessage(data, body = {}) {
  let fieldError = '';
  const error = data?.error;
  if (error && typeof error === 'object' && !Array.isArray(error)) {
    fieldError = Object.values(error)
      .map(v => Array.isArray(v) ? v[0] : v)
      .find(v => typeof v === 'string' && v.trim()) || '';
  }
  return body?.message || body?.detail || data?.message || data?.error?.message || data?.error?.detail
    || (typeof error === 'string' ? error : '')
    || fieldError
    || 'initiation échouée';
}

function sendSasPayError(res, label, sr, data, fallback) {
  const body = pickData(data);
  const msg = asText(errorMessage(data, body));
  const code = asText(body?.code || data?.code || data?.error?.code, 80);
  console.error(`[donations] SasPay ${label} error:`, sr.status, code, msg);
  if (sr.status === 401 || sr.status === 403) {
    return res.status(502).json({ error: 'Le service de don est mal configuré côté serveur. Contactez l’administrateur.' });
  }
  if (sr.status === 429) {
    return res.status(503).json({ error: 'Trop de demandes. Merci de patienter quelques instants puis réessayez.' });
  }
  if (sr.status === 400 || sr.status === 422) {
    return res.status(422).json({ error: msg || fallback });
  }
  return res.status(502).json({ error: msg || fallback });
}

async function getRates(secretKey) {
  if (ratesCache.rows !== null && Date.now() - ratesCache.at < RATES_CACHE_MS) return ratesCache.rows;
  const { res, data } = await sasFetch(`${SASPAY_BASE_URL}/pricing/my-rates/`, {
    method: 'GET',
    headers: sasHeaders(secretKey)
  });
  if (!res.ok) {
    console.error('[donations] SasPay my-rates error:', res.status, asText(errorMessage(data)));
    return null; // On ne bloque pas le paiement si la consultation des tarifs échoue.
  }
  ratesCache = { at: Date.now(), rows: pickRows(data) };
  return ratesCache.rows;
}

function findRateRow(rows, network) {
  return rows.find(r => r?.network_code === network) || null;
}

function amountWithinTiers(rate, amount) {
  const tiers = rate?.payin?.tiers;
  if (!Array.isArray(tiers) || !tiers.length) return true;
  return tiers.some(t => {
    const min = Number(t.min_amount ?? 0);
    const maxRaw = t.max_amount;
    const hasMax = maxRaw !== null && maxRaw !== undefined && maxRaw !== '' && Number.isFinite(Number(maxRaw));
    const max = hasMax ? Number(maxRaw) : Infinity;
    return Number.isFinite(min) && amount >= min && amount <= max;
  });
}

function paymentResult(body, fallbackId = '') {
  return {
    paymentId: asText(body?.id || body?.payment_id || fallbackId, 100),
    status: asText(body?.status || 'PENDING', 40).toUpperCase(),
    checkoutUrl: asText(body?.checkout_url || body?.checkoutUrl, 2000),
    instructions: instructionsText(body?.instructions)
  };
}

function failureInfo(body) {
  const attempts = Array.isArray(body?.attempts) ? body.attempts : [];
  const logs = Array.isArray(body?.status_logs) ? body.status_logs : [];
  const failedAttempt = [...attempts].reverse().find(a => /FAILED|FAIL|ERROR/i.test(asText(a?.status)));
  const reasonLog = [...logs].reverse().find(l => asText(l?.reason));
  const raw = body?.failure_reason || body?.failureReason || reasonLog?.reason
    || failedAttempt?.error_message || failedAttempt?.error_code || '';
  const reason = asText(raw);
  // SasPay renvoie souvent « Refusé par l'opérateur » pour un solde Mobile
  // Money insuffisant : on l'assimile au même message explicite à l'étudiant.
  const insufficientBalance =
    /solde[^.]{0,60}insuffis|insuffis[^.]{0,60}solde|insufficient[^.]{0,60}balance/i.test(reason) ||
    /refus[ée]+\s+par\s+l['’]?op[ée]rateur|operator.{0,30}refus|refused\s+by\s+(the\s+)?operator/i.test(reason);
  return {
    failureReason: reason,
    insufficientBalance,
    notConfirmed: /non confirmée par le client|not confirmed by (the )?customer/i.test(reason)
  };
}

function maskPhone(phone) {
  const p = asText(phone, 30).replace(/\D/g, '');
  if (p.length < 4) return '***';
  return `${'*'.repeat(Math.max(0, p.length - 2))}${p.slice(-2)}`;
}

function recordDonation({ paymentId, amount, network, phone, donorName, donorEmail, status, statusReason = '', checkoutUrl = '', rawInitiate = '', rawVerify = '' }) {
  if (!paymentId) return;
  const now = new Date().toISOString();
  try {
    db.prepare(`
      INSERT INTO donations (paymentId, amount, currency, network, phoneMasked, donorName, donorEmail, status, statusReason, checkoutUrl, rawInitiate, rawVerify, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(paymentId) DO UPDATE SET
        status=excluded.status,
        statusReason=CASE WHEN excluded.statusReason <> '' THEN excluded.statusReason ELSE donations.statusReason END,
        checkoutUrl=CASE WHEN excluded.checkoutUrl <> '' THEN excluded.checkoutUrl ELSE donations.checkoutUrl END,
        rawVerify=CASE WHEN excluded.rawVerify <> '' THEN excluded.rawVerify ELSE donations.rawVerify END,
        updatedAt=excluded.updatedAt
    `).run(
      asText(paymentId, 100),
      Number(amount) || 0,
      SASPAY_CURRENCY,
      asText(network, 40),
      maskPhone(phone),
      asText(donorName, 80),
      safeEmail(donorEmail),
      asText(status || 'PENDING', 40).toUpperCase(),
      asText(statusReason, 500),
      asText(checkoutUrl, 2000),
      asText(rawInitiate, 4000),
      asText(rawVerify, 4000),
      now,
      now
    );
  } catch (err) {
    console.error('[donations] DB record error:', err?.message || err);
  }
}

/**
 * GET /api/donations/options
 * Réseaux disponibles et exigences OTP pré-paiement pour le Cameroun.
 */
router.get('/options', async (req, res) => {
  const secretKey = getSecretKey();
  if (!secretKey) return res.status(503).json({ error: 'Service de don non configuré.' });
  try {
    const rows = await getRates(secretKey);
    const options = ALLOWED_NETWORKS.map((code) => {
      const rate = rows ? findRateRow(rows, code) : null;
      return {
        code,
        available: rows === null ? true : !!rate && isTrue(rate?.payin?.available),
        otpRequired: isTrue(rate?.payin?.otp_required),
        otpInstructions: asText(rate?.payin?.otp_instructions, 500),
        tiers: Array.isArray(rate?.payin?.tiers) ? rate.payin.tiers : []
      };
    });
    return res.json({
      options,
      ratesAvailable: rows !== null,
      minimumAmount: MIN_AMOUNT,
      maximumAmount: MAX_AMOUNT
    });
  } catch (err) {
    console.error('[donations] options error:', err?.message || err);
    return res.status(502).json({ error: 'Impossible de charger les options de paiement.' });
  }
});

/**
 * POST /api/donations/initiate
 * Body: { amount, name?, email?, phone, network, otp? }
 */
router.post('/initiate', async (req, res) => {
  const secretKey = getSecretKey();
  if (!secretKey) {
    return res.status(503).json({
      error: 'Le service de don n’est pas encore configuré. Merci de réessayer plus tard.'
    });
  }

  const amount = normalizeAmount(req.body?.amount);
  if (!amount) {
    return res.status(400).json({ error: `Montant invalide. Choisissez entre ${MIN_AMOUNT} et ${MAX_AMOUNT} FCFA.` });
  }

  const network = String(req.body?.network || '').trim().toLowerCase();
  if (!ALLOWED_NETWORKS.includes(network)) {
    return res.status(400).json({ error: 'Réseau mobile money invalide. Choisissez MTN ou Orange.' });
  }

  const phone = normalizePhone(req.body?.phone);
  if (!phone) {
    return res.status(400).json({ error: 'Numéro de téléphone invalide. Exemple : 6XXXXXXXX ou +2376XXXXXXXX.' });
  }

  const { first, last } = splitName(req.body?.name);
  const email = safeEmail(req.body?.email);
  const otp = asText(req.body?.otp, 20);

  let rates = null;
  try {
    rates = await getRates(secretKey);
  } catch (err) {
    console.error('[donations] my-rates indisponible:', err?.message || err);
  }
  const rate = rates ? findRateRow(rates, network) : null;
  if (rate && !isTrue(rate?.payin?.available)) {
    return res.status(422).json({ error: 'Ce réseau mobile money n’est pas disponible pour les dons pour le moment.' });
  }
  if (isTrue(rate?.payin?.otp_required) && !otp) {
    return res.status(422).json({
      error: asText(rate?.payin?.otp_instructions, 500) || 'Ce réseau exige un code de paiement avant de continuer.'
    });
  }
  if (rate && !amountWithinTiers(rate, amount)) {
    return res.status(400).json({ error: 'Montant non disponible pour ce réseau. Choisissez un montant dans la plage autorisée.' });
  }

  const payload = {
    amount: amount.toFixed(2),
    currency: SASPAY_CURRENCY,
    country: SASPAY_COUNTRY,
    network,
    description: `Don volontaire QCM App - ${amount} FCFA`,
    customer: {
      email,
      first_name: first,
      last_name: last,
      phone
    },
    metadata: { source: 'qcm-app', type: 'donation' },
    ...(otp ? { otp } : {})
  };

  try {
    const { res: sr, data } = await sasFetch(`${SASPAY_BASE_URL}/payments/softpay/`, {
      method: 'POST',
      headers: sasHeaders(secretKey, randomUUID()),
      body: JSON.stringify(payload)
    });

    const body = pickData(data);
    if (!sr.ok) {
      console.error('[donations] SasPay initiate payload:', JSON.stringify({
        amount: payload.amount,
        currency: payload.currency,
        country: payload.country,
        network: payload.network
      }));
      return sendSasPayError(res, 'initiate', sr, data, 'Paiement impossible avec ces informations. Vérifiez le numéro et le réseau.');
    }

    const result = paymentResult(body);
    if (!result.paymentId) {
      console.error('[donations] SasPay sans id:', JSON.stringify(data));
      return res.status(502).json({ error: 'Réponse de paiement invalide. Merci de réessayer.' });
    }
    recordDonation({
      paymentId: result.paymentId,
      amount,
      network,
      phone,
      donorName: `${first} ${last}`.trim(),
      donorEmail: email,
      status: result.status || 'PENDING',
      checkoutUrl: result.checkoutUrl || '',
      rawInitiate: JSON.stringify({ status: result.status, hasCheckout: Boolean(result.checkoutUrl) })
    });
    return res.json(result);
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    console.error('[donations] Erreur initiate:', aborted ? 'timeout' : err?.message || err);
    return res.status(502).json({
      error: aborted ? 'Le service de paiement met trop de temps à répondre.' : 'Impossible d’initier le paiement pour le moment.'
    });
  }
});

/**
 * GET /api/donations/status/:id
 * Vérifie le statut réel du paiement auprès de SasPay.
 */
router.get('/status/:id', async (req, res) => {
  const secretKey = getSecretKey();
  if (!secretKey) return res.status(503).json({ error: 'Service de don non configuré.' });

  const id = String(req.params.id || '').trim();
  if (!validPaymentId(id)) {
    return res.status(400).json({ error: 'Identifiant de paiement invalide.' });
  }

  try {
    const { res: sr, data } = await sasFetch(`${SASPAY_BASE_URL}/payments/${encodeURIComponent(id)}/verify/`, {
      method: 'GET',
      headers: sasHeaders(secretKey)
    });
    const body = pickData(data);
    if (!sr.ok) {
      return sendSasPayError(res, 'verify', sr, data, 'Impossible de vérifier le paiement pour le moment.');
    }

    // Le endpoint /verify/ ne renvoie pas toujours attempts[]/status_logs[] :
    // on lit le détail de la transaction pour remonter le vrai motif d'échec.
    let detail = body;
    const status = asText(body?.status).toUpperCase();
    if (/FAILED|CANCELLED|CANCELED|EXPIRED|REJECTED/.test(status)) {
      try {
        const detailFetch = await sasFetch(`${SASPAY_BASE_URL}/transactions/${encodeURIComponent(id)}/`, {
          method: 'GET',
          headers: sasHeaders(secretKey)
        });
        if (detailFetch.res.ok) detail = pickData(detailFetch.data);
      } catch (err) {
        console.error('[donations] transaction detail error:', err?.message || err);
      }
    }

    const result = { ...paymentResult(body, id), ...failureInfo(detail) };
    recordDonation({
      paymentId: id,
      amount: Number(body?.amount) || 0,
      network: asText(body?.network, 40),
      phone: asText(body?.customer?.phone || body?.phone, 30),
      donorName: asText(body?.customer?.first_name ? `${body.customer.first_name} ${body.customer.last_name || ''}` : '', 80),
      donorEmail: asText(body?.customer?.email, 120),
      status: result.status,
      statusReason: result.failureReason || '',
      rawVerify: JSON.stringify({ status: result.status, failureReason: result.failureReason || '' })
    });
    return res.json(result);
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    console.error('[donations] Erreur verify:', aborted ? 'timeout' : err?.message || err);
    return res.status(502).json({ error: 'Impossible de vérifier le paiement pour le moment.' });
  }
});

/**
 * POST /api/donations/confirm-otp/:id
 * Body: { otp } — uniquement pour les réseaux qui envoient un OTP après push.
 */
router.post('/confirm-otp/:id', async (req, res) => {
  const secretKey = getSecretKey();
  if (!secretKey) return res.status(503).json({ error: 'Service de don non configuré.' });

  const id = String(req.params.id || '').trim();
  if (!validPaymentId(id)) {
    return res.status(400).json({ error: 'Identifiant de paiement invalide.' });
  }
  const otp = asText(req.body?.otp, 20);
  if (!otp) return res.status(400).json({ error: 'Saisissez le code de confirmation reçu par SMS.' });

  try {
    const { res: sr, data } = await sasFetch(`${SASPAY_BASE_URL}/payments/${encodeURIComponent(id)}/confirm-otp/`, {
      method: 'POST',
      headers: sasHeaders(secretKey),
      body: JSON.stringify({ otp })
    });
    const body = pickData(data);
    if (!sr.ok) {
      return sendSasPayError(res, 'confirm-otp', sr, data, 'Code de confirmation invalide ou non applicable.');
    }
    const result = { ...paymentResult(body, id), ...failureInfo(body) };
    recordDonation({
      paymentId: id,
      amount: Number(body?.amount) || 0,
      network: asText(body?.network, 40),
      phone: asText(body?.customer?.phone || body?.phone, 30),
      donorName: asText(body?.customer?.first_name ? `${body.customer.first_name} ${body.customer.last_name || ''}` : '', 80),
      donorEmail: asText(body?.customer?.email, 120),
      status: result.status,
      statusReason: result.failureReason || '',
      rawVerify: JSON.stringify({ status: result.status, source: 'confirm-otp' })
    });
    return res.json(result);
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    console.error('[donations] Erreur confirm-otp:', aborted ? 'timeout' : err?.message || err);
    return res.status(502).json({ error: 'Impossible de confirmer le code pour le moment.' });
  }
});

/**
 * POST /api/donations/retry/:id
 * Relance le routage sur la même transaction SasPay, sans en créer une nouvelle.
 */
router.post('/retry/:id', async (req, res) => {
  const secretKey = getSecretKey();
  if (!secretKey) return res.status(503).json({ error: 'Service de don non configuré.' });

  const id = String(req.params.id || '').trim();
  if (!validPaymentId(id)) {
    return res.status(400).json({ error: 'Identifiant de paiement invalide.' });
  }

  try {
    const { res: sr, data } = await sasFetch(`${SASPAY_BASE_URL}/payments/${encodeURIComponent(id)}/retry/`, {
      method: 'POST',
      headers: sasHeaders(secretKey, randomUUID())
    });
    const body = pickData(data);
    if (!sr.ok) {
      return sendSasPayError(res, 'retry', sr, data, 'Impossible de relancer ce paiement.');
    }
    const result = paymentResult(body, id);
    recordDonation({
      paymentId: id,
      amount: Number(body?.amount) || 0,
      network: asText(body?.network, 40),
      phone: asText(body?.customer?.phone || body?.phone, 30),
      donorName: asText(body?.customer?.first_name ? `${body.customer.first_name} ${body.customer.last_name || ''}` : '', 80),
      donorEmail: asText(body?.customer?.email, 120),
      status: result.status,
      checkoutUrl: result.checkoutUrl || '',
      rawVerify: JSON.stringify({ status: result.status, source: 'retry' })
    });
    return res.json(result);
  } catch (err) {
    const aborted = err?.name === 'AbortError';
    console.error('[donations] Erreur retry:', aborted ? 'timeout' : err?.message || err);
    return res.status(502).json({ error: 'Impossible de relancer le paiement pour le moment.' });
  }
});

export default router;
