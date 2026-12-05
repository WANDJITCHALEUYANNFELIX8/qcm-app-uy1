/**
 * Annonces ciblées · /api/announcements (étudiant) et /api/admin/announcements
 *
 * L'administrateur compose un message et choisit une audience :
 * faculté, filière, niveau et/ou UE. QCM App crée une notification par
 * étudiant concerné, avec une notification push quand l'appareil est inscrit.
 */
import { Router } from 'express';
import { db } from '../db.js';
import { requireAdmin, requireStudent } from '../auth.js';
import { createNotification } from '../notifications.js';
import { sendPushToUsers } from '../push.js';
import { logAudit } from '../utils/audit.js';
import { normalizeFaculte } from '../access.js';

function clean(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

function audienceLabel(row) {
  return [row.targetFaculte, row.targetFiliere, row.targetNiveau, row.targetUe]
    .filter(Boolean).join(' · ') || 'Tous les étudiants';
}

function normalizeExpiresAt(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toISOString();
}

function resolveRecipients({ faculte, filiere, niveau, ue }) {
  const where = [];
  const params = [];
  if (filiere) { where.push('LOWER(TRIM(filiere)) = LOWER(TRIM(?))'); params.push(filiere); }
  if (niveau) { where.push('LOWER(TRIM(niveau)) = LOWER(TRIM(?))'); params.push(niveau); }
  if (faculte) {
    where.push("UPPER(COALESCE(NULLIF(TRIM(faculte), ''), 'FACSCIENCES')) = ?");
    params.push(normalizeFaculte(faculte));
  }

  let users = db.prepare(`
    SELECT id, name, email, filiere, niveau, faculte FROM users
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY name
  `).all(...params);

  // Ciblage UE : étudiants de la salle ayant une trace de cette UE
  // (résultat ou questionnaire disponible). Sans trace, la cible salle
  // complète reste volontairement exclue pour éviter un message hors sujet.
  if (ue) {
    const ueKey = clean(ue, 40).toUpperCase();
    const rows = db.prepare(`
      SELECT DISTINCT email FROM results
      WHERE UPPER(TRIM(ue)) = ? AND email IS NOT NULL AND email <> ''
    `).all(ueKey);
    const emails = new Set(rows.map(r => String(r.email || '').toLowerCase()));
    // Si un UE est ciblé, on inclut aussi les étudiants de la filière/niveau
    // sélectionnée (ils sont concernés par cette UE), sinon on se limite aux
    // étudiants ayant déjà une trace sur l'UE.
    if (filiere || niveau) {
      // déjà filtrés par filière/niveau ci-dessus : on garde cette audience.
    } else {
      users = users.filter(u => emails.has(String(u.email || '').toLowerCase()));
    }
  }

  return users;
}

const router = Router();

router.get('/active', (_req, res) => {
  try {
    const nowIso = new Date().toISOString();
    const rows = db.prepare(`
      SELECT id, title, message, link, targetFaculte, targetFiliere, targetNiveau, targetUe, createdAt, expiresAt
      FROM announcements
      WHERE expiresAt IS NULL OR TRIM(expiresAt) = '' OR expiresAt > ?
      ORDER BY createdAt DESC, id DESC
      LIMIT 20
    `).all(nowIso);
    res.json({ announcements: rows.map(row => ({ ...row, audience: audienceLabel(row) })) });
  } catch (err) {
    console.warn('[announcements] Annonces actives indisponibles :', err.message);
    res.status(500).json({ error: 'Impossible de charger les annonces.' });
  }
});

router.get('/mine', requireStudent, (_req, res) => {
  try {
    const nowIso = new Date().toISOString();
    const rows = db.prepare(`
      SELECT id, title, message, link, targetFaculte, targetFiliere, targetNiveau, targetUe, createdAt, expiresAt
      FROM announcements
      WHERE expiresAt IS NULL OR TRIM(expiresAt) = '' OR expiresAt > ?
      ORDER BY createdAt DESC, id DESC
      LIMIT 50
    `).all(nowIso);
    const student = _req.user || {};
    const faculte = normalizeFaculte(student.faculte || 'FACSCIENCES');
    const filiere = clean(student.filiere).toLowerCase();
    const niveau = clean(student.niveau).toLowerCase();
    const mine = rows.filter(row => {
      const rowFac = clean(row.targetFaculte);
      const rowFil = clean(row.targetFiliere);
      const rowNiv = clean(row.targetNiveau);
      return (!rowFac || normalizeFaculte(rowFac) === faculte)
        && (!rowFil || rowFil.toLowerCase() === filiere)
        && (!rowNiv || rowNiv.toLowerCase() === niveau);
    });
    res.json({ announcements: mine.map(row => ({ ...row, audience: audienceLabel(row) })) });
  } catch (err) {
    console.warn('[announcements] Lecture impossible :', err.message);
    res.status(500).json({ error: 'Impossible de charger les annonces.' });
  }
});

const adminRouter = Router();

adminRouter.get('/', requireAdmin, (_req, res) => {
  try {
    const rows = db.prepare(`
      SELECT * FROM announcements ORDER BY createdAt DESC, id DESC LIMIT 100
    `).all();
    res.json({ announcements: rows.map(row => ({ ...row, audience: audienceLabel(row) })) });
  } catch (err) {
    console.warn('[announcements] Liste admin impossible :', err.message);
    res.status(500).json({ error: 'Impossible de charger les annonces.' });
  }
});

adminRouter.post('/', requireAdmin, (req, res) => {
  const title = clean(req.body?.title, 160);
  const message = clean(req.body?.message, 1200);
  if (!title || !message) {
    return res.status(400).json({ error: 'Le titre et le message sont obligatoires.' });
  }
  const faculte = clean(req.body?.faculte, 80);
  const filiere = clean(req.body?.filiere, 120);
  const niveau = clean(req.body?.niveau, 20);
  const ue = clean(req.body?.ue, 40);
  const link = clean(req.body?.link, 300);
  const expiresAt = normalizeExpiresAt(req.body?.expiresAt);
  if (req.body?.expiresAt && !expiresAt) {
    return res.status(400).json({ error: "La date de validité de l'annonce est invalide." });
  }
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) {
    return res.status(400).json({ error: "La date de validité doit être dans le futur." });
  }
  const users = resolveRecipients({ faculte, filiere, niveau, ue });

  try {
    const now = new Date().toISOString();
    const info = db.prepare(`
      INSERT INTO announcements
        (title, message, link, targetFaculte, targetFiliere, targetNiveau, targetUe, recipients, createdBy, createdAt, expiresAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title, message, link, faculte, filiere, niveau, ue, users.length, req.user?.id || 'admin', now, expiresAt);
    const announcementId = Number(info.lastInsertRowid);

    let created = 0;
    const entityKey = `announcement:${announcementId}`;
    users.forEach((user) => {
      const ok = createNotification({
        userId: user.id,
        type: 'announcement',
        title,
        message,
        link: link || '/dashboard',
        entityKey
      });
      if (ok) created += 1;
    });

    if (users.length) {
      sendPushToUsers(users.map(u => u.id), {
        title,
        body: message.slice(0, 160),
        link: link || '/dashboard'
      }).catch(err => console.warn('[announcements] Push impossible :', err.message));
    }

    logAudit(req, { action: 'announcement.send', entity: 'announcement', entityId: announcementId });
    const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(announcementId);
    res.status(201).json({
      success: true,
      announcement: { ...row, audience: audienceLabel(row) },
      recipients: users.length,
      notifications: created
    });
  } catch (err) {
    console.error('[announcements] Envoi impossible :', err);
    res.status(500).json({ error: "Impossible d'envoyer l'annonce." });
  }
});

adminRouter.delete('/:id', requireAdmin, (req, res) => {
  try {
    const row = db.prepare('SELECT id FROM announcements WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Annonce introuvable.' });
    db.prepare('DELETE FROM notifications WHERE entityKey = ?').run(`announcement:${row.id}`);
    db.prepare('DELETE FROM announcements WHERE id = ?').run(row.id);
    logAudit(req, { action: 'announcement.delete', entity: 'announcement', entityId: row.id });
    res.json({ success: true });
  } catch (err) {
    console.warn('[announcements] Suppression impossible :', err.message);
    res.status(500).json({ error: 'Impossible de supprimer l’annonce.' });
  }
});

export { adminRouter };
export default router;
