/**
 * Générateur d'exercices assisté par IA · /api/exercises
 *
 * Fonctionnalité réservée aux étudiants de la filière Mathématiques, niveaux
 * L1, L2, L3 et M1. L'étudiant dépose ses propres documents de cours, choisit
 * un type d'exercice (QCM, QRO, calcul, vrai/faux, mixte) et l'IA produit des
 * exercices strictement fondés sur ces documents.
 *
 * Sécurité :
 * - chaque document et chaque génération est rattaché à l'étudiant courant ;
 * - les fichiers restent hors du dossier public ;
 * - les clés et modèles IA restent côté serveur ;
 * - le budget mensuel de tokens est partagé avec le générateur de QCM admin.
 */
import { Router } from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR } from '../db.js';
import { requireStudent } from '../auth.js';
import {
  getConfig, generateReply, generateWithDocumentBudget, logAiRequest, configuredKeyCount, documentContext
} from './ai.js';
import { extractText } from '../textExtract.js';

const router = Router();

const EXERCISE_DIR = path.join(DATA_DIR, 'student-documents');
fs.mkdirSync(EXERCISE_DIR, { recursive: true });

const MAX_DOC_BYTES = 25 * 1024 * 1024;
const MAX_EXERCISES = 12;

const ALLOWED_LEVELS = new Set(['L1', 'L2', 'L3', 'M1', 'M2']);
const EXERCISE_TYPES = new Set(['qcm', 'qro', 'calcul', 'vrai_faux', 'mixte', 'epreuve', 'autre']);
const TYPE_LABELS = {
  qcm: 'QCM (question à choix multiple)',
  qro: 'QRO (question à réponse ouverte rédigée)',
  calcul: 'exercice de calcul avec étapes',
  vrai_faux: 'vrai ou faux justifié',
  mixte: 'série mixte (QCM, QRO et calcul)',
  epreuve: 'épreuve type d’examen avec corrigé',
  autre: 'exercice libre (démonstration, modélisation, problème)'
};

// Deux documents maximum par jour pour produire une épreuve type.
const EXAM_DOCUMENT_LIMIT = 2;
const REVISION_PROMPT_COUNT = 10;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOC_BYTES, files: 1 }
});

function uploadSingle(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Document trop volumineux (25 Mo maximum).' });
    }
    return res.status(400).json({ error: 'Téléversement invalide.' });
  });
}

function monthStartIso() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
}

function monthlyTokens() {
  const row = db.prepare(
    'SELECT COALESCE(SUM(totalTokens), 0) AS tokens FROM ai_requests WHERE createdAt >= ?'
  ).get(monthStartIso());
  return Number(row?.tokens) || 0;
}

function normalizeLevel(value) {
  return String(value || '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizedFiliere(filiere) {
  return String(filiere || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function isMathematics(filiere) {
  return /math/.test(normalizedFiliere(filiere));
}

function isPhysics(filiere) {
  return /phys/.test(normalizedFiliere(filiere));
}

function isAdvanced(level) {
  return ['L3', 'M1', 'M2'].includes(normalizeLevel(level));
}

function disciplineOf(user) {
  if (isMathematics(user?.filiere)) return 'mathématiques';
  if (isPhysics(user?.filiere)) return 'physique';
  return user?.filiere || 'votre matière';
}

/**
 * Motif d'indisponibilité (ou null si la fonctionnalité est ouverte).
 *
 * Ouverte aux filières Mathématiques et Physique de L1 à M2, et à TOUTES les
 * filières à partir de la L3 : les QCM restent un entraînement, les épreuves
 * sont rédigées avec l'aide du Tuteur IA.
 */
function accessError(user) {
  if (!user) return 'Connexion requise.';
  const targetedFiliere = isMathematics(user.filiere) || isPhysics(user.filiere);
  if (!targetedFiliere && !isAdvanced(user.niveau)) {
    return "Le générateur d'épreuves est ouvert aux filières Mathématiques et Physique (L1 à M2), et à toutes les filières à partir de la L3.";
  }
  if (!ALLOWED_LEVELS.has(normalizeLevel(user.niveau))) {
    return "Le générateur d'épreuves est ouvert aux niveaux L1, L2, L3, M1 et M2.";
  }
  return null;
}

// ── Quota quotidien de documents pour les épreuves ───────────────────
function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function examDocQuotaKey(userId) {
  return `student-exam-docs:${userId}:${todayKey()}`;
}

function examDocQuota(userId) {
  const row = db.prepare(
    'SELECT count FROM ai_usage WHERE userId = ? AND contextKey = ?'
  ).get(userId, examDocQuotaKey(userId));
  const used = Math.max(0, Number(row?.count) || 0);
  return {
    limit: EXAM_DOCUMENT_LIMIT,
    used,
    remaining: Math.max(0, EXAM_DOCUMENT_LIMIT - used)
  };
}

function reserveExamDocs(userId, count) {
  const quota = examDocQuota(userId);
  if (quota.remaining < count) {
    return { ok: false, ...quota };
  }
  const value = quota.used + count;
  db.prepare(`
    INSERT INTO ai_usage (userId, contextKey, count, updatedAt)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(userId, contextKey) DO UPDATE SET
      count = excluded.count,
      updatedAt = excluded.updatedAt
  `).run(userId, examDocQuotaKey(userId), value, new Date().toISOString());
  return { ok: true, limit: EXAM_DOCUMENT_LIMIT, used: value, remaining: Math.max(0, EXAM_DOCUMENT_LIMIT - value) };
}

function releaseExamDocs(userId, count) {
  try {
    db.prepare(
      'UPDATE ai_usage SET count = MAX(0, count - ?) WHERE userId = ? AND contextKey = ?'
    ).run(count, userId, examDocQuotaKey(userId));
  } catch (err) {
    console.warn('[exercises] Quota documents non libéré :', err.message);
  }
}

function extractJson(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  try {
    return JSON.parse(candidate);
  } catch {
    const first = candidate.indexOf('{');
    const last = candidate.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(candidate.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function cleanText(value, max) {
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  return typeof text === 'string' ? text.trim().slice(0, max) : '';
}

function normalizeOptions(raw) {
  let source = raw?.options ?? raw?.Options ?? raw?.choix ?? raw?.propositions;

  // Certains modèles numérotent directement A/B/C/D à la racine.
  if (!source && raw && typeof raw === 'object' && (raw.A || raw.OptA)) {
    source = ['A', 'B', 'C', 'D'].map((label) => ({
      label,
      text: raw[label] || raw[`Opt${label}`] || ''
    }));
  }
  if (!Array.isArray(source)) return [];

  return source
    .slice(0, 6)
    .map((item, index) => {
      if (typeof item === 'string') {
        return { label: String.fromCharCode(65 + index), text: item.trim() };
      }
      const label = String(item?.label || item?.lettre || item?.key || String.fromCharCode(65 + index))
        .trim()
        .toUpperCase()
        .slice(0, 2);
      const text = cleanText(item?.text ?? item?.texte ?? item?.value ?? item?.contenu, 1200);
      return { label, text };
    })
    .filter((option) => option.text);
}

function normalizeSteps(raw) {
  const source = raw?.etapes ?? raw?.steps ?? raw?.Etapes ?? raw?.demarche;
  if (!Array.isArray(source)) return [];
  return source.map((step) => cleanText(step, 1200)).filter(Boolean).slice(0, 12);
}

function normalizeType(raw, fallback) {
  const normalized = String(raw?.type || raw?.Type || fallback || 'mixte')
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, '_');
  if (normalized === 'qcm' || normalized === 'qro' || normalized === 'calcul') return normalized;
  if (normalized === 'vrai_faux' || normalized === 'vraifaux') return 'vrai_faux';
  if (normalized === 'mixte' || normalized === 'mix') return 'mixte';
  if (normalized === 'epreuve' || normalized === 'epreuve_type' || normalized === 'examen') return 'epreuve';
  return 'autre';
}

function normalizeExercise(raw, fallbackType) {
  if (!raw || typeof raw !== 'object') return null;
  const enonce = cleanText(
    raw.enonce || raw.Enonce || raw.question || raw.Question || raw.intitule || raw.statement,
    4000
  );
  if (!enonce) return null;

  const type = normalizeType(raw, fallbackType);
  const options = normalizeOptions(raw);
  if ((type === 'qcm' || type === 'vrai_faux') && options.length < 2) return null;

  const reponse = cleanText(
    raw.reponse ?? raw.Reponse ?? raw.answer ?? raw.solution ?? raw.ReponseCorrecte ?? '',
    4000
  );
  const explication = cleanText(
    raw.explication || raw.Explication || raw.explanation || raw.justification ||
    raw.correction || raw.commentaire || '',
    4000
  );

  return {
    type,
    enonce,
    options,
    reponse: reponse || (type === 'qcm' ? '' : 'Voir la correction détaillée.'),
    explication,
    etapes: normalizeSteps(raw),
    difficulte: ['facile', 'moyenne', 'difficile'].includes(
      String(raw.difficulte || raw.Difficulte || 'moyenne').toLowerCase()
    )
      ? String(raw.difficulte || raw.Difficulte).toLowerCase()
      : 'moyenne'
  };
}

// ── Accès à la fonctionnalité ────────────────────────────────────────
router.get('/access', requireStudent, (req, res) => {
  const reason = accessError(req.user);
  res.json({
    allowed: !reason,
    reason,
    filiere: req.user.filiere || '',
    niveau: normalizeLevel(req.user.niveau),
    discipline: disciplineOf(req.user),
    levels: [...ALLOWED_LEVELS],
    types: Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label })),
    documentQuota: examDocQuota(req.user.id),
    revisionPromptCount: REVISION_PROMPT_COUNT
  });
});

// ── Documents personnels ─────────────────────────────────────────────
router.get('/documents', requireStudent, (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });

  const documents = db.prepare(`
    SELECT id, originalName, mimeType, size, charCount, createdAt
    FROM student_documents
    WHERE userId = ?
    ORDER BY createdAt DESC, id DESC
    LIMIT 200
  `).all(req.user.id);
  res.json({ documents });
});

router.post('/documents', requireStudent, uploadSingle, async (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });
  if (!req.file || !req.file.buffer?.length) {
    return res.status(400).json({ error: 'Veuillez sélectionner un document.' });
  }

  const rawName = path.basename(String(req.file.originalname || 'document'));
  const decodedName = Buffer.from(rawName, 'latin1').toString('utf8');
  const originalName = (decodedName.includes('\uFFFD') ? rawName : decodedName).slice(0, 255);
  const ext = path.extname(originalName).replace('.', '').toLowerCase() || 'bin';

  let extracted;
  try {
    extracted = await extractText({
      buffer: req.file.buffer,
      filename: originalName,
      mimetype: req.file.mimetype
    });
  } catch (err) {
    console.warn('[exercises] Extraction impossible :', err.message);
    return res.status(400).json({ error: err.message || "Impossible d'extraire le texte de ce document." });
  }

  const storedName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(EXERCISE_DIR, storedName);
  fs.writeFileSync(fullPath, req.file.buffer);

  try {
    const info = db.prepare(`
      INSERT INTO student_documents
        (userId, originalName, storedName, mimeType, size, charCount, textContent, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      req.user.id,
      originalName,
      storedName,
      String(req.file.mimetype || '').slice(0, 120),
      Number(req.file.size) || req.file.buffer.length,
      extracted.text.length,
      extracted.text.slice(0, 400000),
      new Date().toISOString()
    );

    res.status(201).json({
      success: true,
      document: {
        id: Number(info.lastInsertRowid),
        originalName,
        charCount: extracted.text.length,
        method: extracted.method,
        warning: extracted.warning
      }
    });
  } catch (err) {
    try { fs.unlinkSync(fullPath); } catch { /* ignore */ }
    console.error('[exercises] Document non enregistré :', err);
    res.status(500).json({ error: "Impossible d'enregistrer le document." });
  }
});

router.delete('/documents/:id', requireStudent, (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });

  const row = db.prepare(
    'SELECT * FROM student_documents WHERE id = ? AND userId = ?'
  ).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Document introuvable.' });

  const fullPath = path.join(EXERCISE_DIR, path.basename(row.storedName || ''));
  try { fs.unlinkSync(fullPath); } catch { /* déjà absent */ }
  db.prepare('DELETE FROM student_documents WHERE id = ?').run(row.id);
  res.json({ success: true });
});

// ── Génération d'exercices ───────────────────────────────────────────
function buildGenerationPrompt({ type, count, difficulte, discipline, user, prompt }) {
  const typeInstruction = type === 'mixte'
    ? 'Alterne les formats : au moins un QCM, un QRO et un exercice de calcul.'
    : type === 'epreuve'
      ? 'Rédige une épreuve type d’examen complète, structurée en parties progressives, avec un corrigé détaillé pour chaque question.'
      : `Tous les exercices doivent être du type : ${TYPE_LABELS[type] || type}.`;

  const system = [
    `Tu es un professeur de ${discipline} expérimenté qui prépare des exercices corrigés.`,
    'Tu t’appuies STRICTEMENT sur les documents de référence fournis : n’invente aucune notion, donnée ou résultat absent du cours.',
    '',
    'Règles de sortie (IMPORTANT pour compatibilité) :',
    '1. Réponds UNIQUEMENT avec un JSON valide, sans texte autour, sans Markdown.',
    '2. Utilise exactement ce schéma :',
    '{"title":"...","exercises":[{"type":"qcm|qro|calcul|vrai_faux|epreuve|autre","enonce":"...","options":[{"label":"A","text":"..."}],"reponse":"...","explication":"...","etapes":["..."],"difficulte":"facile|moyenne|difficile"}]}',
    '3. "title" est un titre court du sujet (max 80 caractères).',
    '4. "enonce", "reponse", "explication", "etapes" peuvent contenir du Markdown et des formules LaTeX entre $...$ ou $$...$$.',
    '5. Pour un QCM : exactement 4 options A,B,C,D, une seule bonne réponse ; "reponse" contient uniquement la lettre.',
    '6. Pour vrai/faux : options A="Vrai", B="Faux" ; "reponse" contient A ou B.',
    '7. Pour calcul/QRO/épreuve/autre : "options" doit être [].',
    '8. Pas de doublon, pas de contenu hors sujet.',
    `9. ${typeInstruction}`,
    `10. Difficulté demandée : ${difficulte}.`,
    `11. Génère exactement ${count} exercice(s).`
  ].join('\n');

  const message = [
    `Génère ${count} exercice(s) de ${discipline}${type === 'epreuve' ? ' sous forme d’épreuve type d’examen corrigée' : ''}.`,
    `Filière : ${user.filiere || discipline} · Niveau : ${normalizeLevel(user.niveau)}.`,
    prompt ? `Consignes de l'étudiant : ${prompt}` : '',
    `Documents de référence :`
  ].filter(Boolean).join('\n\n');

  return { system, message };
}

function parseExercisesFromAi(text, fallbackType, count) {
  const parsed = extractJson(text);
  const rawExercises = Array.isArray(parsed?.exercises)
    ? parsed.exercises
    : (Array.isArray(parsed) ? parsed : []);
  const seen = new Set();
  const exercises = [];
  for (const raw of rawExercises) {
    const exercise = normalizeExercise(raw, fallbackType);
    if (!exercise) continue;
    const key = exercise.enonce
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    exercises.push(exercise);
    if (exercises.length >= count) break;
  }
  const title = cleanText(parsed?.title || parsed?.titre || '', 120);
  return { exercises, title };
}

async function runExerciseGeneration(jobId, payload) {
  const { user, cfg, documents, type, count, prompt, difficulte, reservedDocs } = payload;
  const discipline = disciplineOf(user);
  const startedAt = new Date().toISOString();
  db.prepare('UPDATE student_exercises SET status = ?, error = ?, updatedAt = ? WHERE id = ?')
    .run('running', '', startedAt, jobId);

  try {
    const { system, message } = buildGenerationPrompt({ type, count, difficulte, discipline, user, prompt, documents });
    const result = await generateWithDocumentBudget({
      documents,
      system,
      buildMessage: (context) => `${message}${context}`,
      cfg,
      maxTokens: Math.min(cfg.maxOutputTokens, 1200 + count * 260),
      temperature: 0.25,
      json: true
    });

    logAiRequest({
      userId: user.id,
      contextKey: 'student-exercises',
      status: 'ok',
      provider: result.provider,
      model: result.model,
      usage: result.usage
    });

    let { exercises, title } = parseExercisesFromAi(result.text, type, count);

    if (exercises.length === 0) {
      const retry = await generateReply({
        system: system + '\n\nIMPORTANT: renvoie uniquement le JSON valide, sans aucun texte avant ou après.',
        messages: [{ role: 'user', content: `${message}${documentContext(documents, Math.min(4000, Number(cfg.maxContextChars) || 10000))}\n\nRenvoie uniquement le JSON.` }],
        cfg,
        maxTokens: Math.min(cfg.maxOutputTokens, 1000 + count * 220),
        temperature: 0.2,
        json: true
      });
      logAiRequest({ userId: user.id, contextKey: 'student-exercises-retry', status: 'ok', provider: retry.provider, model: retry.model, usage: retry.usage });
      ({ exercises, title } = parseExercisesFromAi(retry.text, type, count));
    }

    if (exercises.length === 0) {
      if (reservedDocs) releaseExamDocs(user.id, reservedDocs);
      db.prepare('UPDATE student_exercises SET status = ?, error = ?, updatedAt = ? WHERE id = ?')
        .run('error', "L'IA n'a pas renvoyé d'exercices exploitables. Reformulez la demande ou sélectionnez des documents plus courts.", new Date().toISOString(), jobId);
      return;
    }

    const finalTitle = title || (type === 'epreuve' ? 'Épreuve type générée' : 'Exercices générés');
    db.prepare(`
      UPDATE student_exercises
      SET content = ?, provider = ?, status = ?, error = ?, title = ?, updatedAt = ?
      WHERE id = ?
    `).run(JSON.stringify(exercises), result.provider || '', 'done', '', finalTitle, new Date().toISOString(), jobId);
  } catch (err) {
    if (reservedDocs) releaseExamDocs(user.id, reservedDocs);
    logAiRequest({ userId: user.id, contextKey: 'student-exercises', status: 'error' });
    console.warn('[exercises] Génération impossible :', String(err?.message || err).slice(0, 200));
    const msg = err?.code === 'request_too_large'
      ? 'Les documents sont trop volumineux. Sélectionnez moins de documents ou des extraits plus courts.'
      : Number(err?.status) === 429
        ? 'Le service IA est momentanément saturé. Réessayez dans un instant.'
        : "La génération a échoué. Vérifiez vos documents ou réessayez dans un instant.";
    db.prepare('UPDATE student_exercises SET status = ?, error = ?, updatedAt = ? WHERE id = ?')
      .run('error', msg, new Date().toISOString(), jobId);
  }
}

router.post('/generate', requireStudent, async (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });

  const cfg = getConfig();
  if (configuredKeyCount(cfg) === 0) {
    return res.status(503).json({
      error: "L'IA n'est pas encore activée sur le serveur. Revenez plus tard."
    });
  }

  const usedTokens = monthlyTokens();
  if (cfg.tokenBudget > 0 && usedTokens >= cfg.tokenBudget) {
    return res.status(429).json({
      error: 'Le budget mensuel de génération IA est épuisé. Réessayez le mois prochain.'
    });
  }

  const requestedType = String(req.body?.type || 'mixte').trim().toLowerCase().replace(/[-\s]+/g, '_');
  const type = EXERCISE_TYPES.has(requestedType) ? requestedType : normalizeType({ type: requestedType });
  const count = Math.min(MAX_EXERCISES, Math.max(1, Number.parseInt(req.body?.count, 10) || 5));
  const prompt = cleanText(req.body?.prompt, 4000);
  const difficulte = ['facile', 'moyenne', 'difficile'].includes(req.body?.difficulte)
    ? req.body.difficulte
    : 'moyenne';

  const maxDocuments = type === 'epreuve' ? EXAM_DOCUMENT_LIMIT : 5;
  let ids = Array.isArray(req.body?.documentIds)
    ? req.body.documentIds.map((id) => Number(id)).filter(Number.isFinite)
    : [];
  if (type === 'epreuve') ids = ids.slice(0, maxDocuments);

  let documents;
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    documents = db.prepare(`
      SELECT id, originalName, textContent
      FROM student_documents
      WHERE userId = ? AND id IN (${placeholders})
      ORDER BY id ASC
      LIMIT ${maxDocuments}
    `).all(req.user.id, ...ids);
  } else {
    documents = db.prepare(`
      SELECT id, originalName, textContent
      FROM student_documents
      WHERE userId = ?
      ORDER BY createdAt DESC, id DESC
      LIMIT ${maxDocuments}
    `).all(req.user.id);
  }

  if (documents.length === 0) {
    return res.status(400).json({
      error: 'Déposez au moins un document de cours pour générer des exercices.'
    });
  }

  let reservedDocs = 0;
  if (type === 'epreuve') {
    const reservation = reserveExamDocs(req.user.id, documents.length);
    if (!reservation.ok) {
      return res.status(429).json({
        error: `Vous avez utilisé vos ${EXAM_DOCUMENT_LIMIT} documents quotidiens pour générer une épreuve. Réessayez demain.`,
        code: 'document_quota',
        documentQuota: reservation
      });
    }
    reservedDocs = documents.length;
  }

  const now = new Date().toISOString();
  const info = db.prepare(`
    INSERT INTO student_exercises
      (userId, filiere, niveau, type, prompt, documentIds, content, provider, createdAt, status, error, title, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    req.user.filiere || '',
    normalizeLevel(req.user.niveau),
    type,
    prompt,
    documents.map((doc) => doc.id).join(','),
    '[]',
    '',
    now,
    'pending',
    '',
    'Génération en cours…',
    now
  );

  const jobId = Number(info.lastInsertRowid);
  res.status(202).json({
    success: true,
    id: jobId,
    status: 'pending',
    type,
    documentQuota: examDocQuota(req.user.id)
  });

  setImmediate(() => {
    runExerciseGeneration(jobId, {
      user: req.user,
      cfg: getConfig(),
      documents,
      type,
      count,
      prompt,
      difficulte,
      reservedDocs
    }).catch((err) => {
      console.warn('[exercises] Erreur tâche fond :', String(err?.message || err).slice(0, 200));
      try {
        db.prepare('UPDATE student_exercises SET status = ?, error = ?, updatedAt = ? WHERE id = ?')
          .run('error', 'La génération a échoué. Réessayez dans un instant.', new Date().toISOString(), jobId);
      } catch { /* ignore */ }
    });
  });
});

router.get('/history/:id', requireStudent, (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });
  const row = db.prepare(`
    SELECT id, type, prompt, documentIds, content, revisionPrompts, createdAt, status, error, title, updatedAt
    FROM student_exercises WHERE id = ? AND userId = ?
  `).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Génération introuvable.' });
  let exercises = [];
  try { const parsed = JSON.parse(row.content || '[]'); if (Array.isArray(parsed)) exercises = parsed; } catch { /* ignore */ }
  let revisionPrompts = [];
  try { const parsed = JSON.parse(row.revisionPrompts || '[]'); if (Array.isArray(parsed)) revisionPrompts = parsed; } catch { /* ignore */ }
  res.json({
    item: {
      id: row.id,
      type: row.type,
      prompt: row.prompt || '',
      documentIds: String(row.documentIds || '').split(',').filter(Boolean).map(Number),
      exercises,
      revisionPrompts,
      createdAt: row.createdAt,
      status: row.status || 'done',
      error: row.error || '',
      title: row.title || '',
      updatedAt: row.updatedAt || row.createdAt
    }
  });
});

/**
 * Dix invites de révision sur le sujet de l'épreuve générée.
 * Réservé aux générations de l'étudiant ; en physique, ces invites sont
 * proposées automatiquement après la génération.
 */
router.post('/revision-prompts', requireStudent, async (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });

  const generationId = Number(req.body?.generationId);
  const row = db.prepare(
    'SELECT id, filiere, niveau, type, prompt, documentIds, content, revisionPrompts FROM student_exercises WHERE id = ? AND userId = ?'
  ).get(generationId, req.user.id);
  if (!row) return res.status(404).json({ error: 'Génération introuvable.' });

  let stored;
  try {
    stored = JSON.parse(row.revisionPrompts || '[]');
  } catch {
    stored = [];
  }
  if (Array.isArray(stored) && stored.length === REVISION_PROMPT_COUNT) {
    return res.json({ success: true, generationId: row.id, prompts: stored, cached: true });
  }

  const cfg = getConfig();
  if (configuredKeyCount(cfg) === 0) {
    return res.status(503).json({ error: "L'assistant IA n'est pas encore activé. Revenez plus tard." });
  }

  let exercises = [];
  try {
    const parsedContent = JSON.parse(row.content || '[]');
    if (Array.isArray(parsedContent)) exercises = parsedContent;
  } catch { /* contenu illisible : on utilisera le prompt */ }

  const subject = exercises
    .slice(0, 6)
    .map((ex, i) => `${i + 1}. ${String(ex.enonce || '').slice(0, 400)}`)
    .join('\n');
  const discipline = disciplineOf(req.user);
  const system = [
    `Tu es un professeur de ${discipline} qui prépare le plan de révision d'un étudiant.`,
    'À partir du sujet généré, tu proposes exactement 10 invites courtes que l’étudiant pourra envoyer au Tuteur IA.',
    'Chaque invite commence par un verbe d’action, porte sur une notion précise du sujet et tient en une phrase.','',
    'Réponds UNIQUEMENT avec un objet JSON valide : {"prompts":["invite 1", ... "invite 10"]}.',
    'Aucun texte autour, aucune balise Markdown.'
  ].join('\n');
  const userMessage = [
    `Sujet étudié (${discipline}, ${normalizeLevel(row.niveau)}) :`,
    subject || "Sujet basé sur les documents de l'étudiant.",
    row.prompt ? `Consigne initiale : ${row.prompt}` : '',
    `Génère exactement ${REVISION_PROMPT_COUNT} invites de révision distinctes.`
  ].filter(Boolean).join('\n\n');

  try {
    const result = await generateReply({
      system,
      messages: [{ role: 'user', content: userMessage }],
      cfg,
      maxTokens: 1200,
      temperature: 0.4,
      json: true
    });
    const parsed = extractJson(result.text);
    const rawPrompts = Array.isArray(parsed?.prompts) ? parsed.prompts : [];
    const seen = new Set();
    const prompts = rawPrompts
      .map((p) => cleanText(p, 300))
      .filter((p) => {
        const key = p.toLowerCase();
        if (!p || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, REVISION_PROMPT_COUNT);

    while (prompts.length < REVISION_PROMPT_COUNT) {
      const fallback = exercises[prompts.length % Math.max(1, exercises.length)];
      const topic = String(fallback?.enonce || row.prompt || 'la notion principale du sujet')
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      prompts.push(`Explique-moi la méthode pour traiter : ${topic}`);
    }

    db.prepare('UPDATE student_exercises SET revisionPrompts = ? WHERE id = ?')
      .run(JSON.stringify(prompts), row.id);
    logAiRequest({
      userId: req.user.id,
      contextKey: 'student-revision-prompts',
      status: 'ok',
      provider: result.provider,
      model: result.model,
      usage: result.usage
    });
    res.json({ success: true, generationId: row.id, prompts, cached: false });
  } catch (err) {
    logAiRequest({ userId: req.user.id, contextKey: 'student-revision-prompts', status: 'error' });
    console.warn('[exercises] Invites de révision indisponibles :', String(err?.message || err).slice(0, 200));
    res.status(502).json({
      error: "Les invites de révision sont momentanément indisponibles. Revenez plus tard."
    });
  }
});

// ── Historique ───────────────────────────────────────────────────────
router.get('/history', requireStudent, (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });

  const rows = db.prepare(`
    SELECT id, type, prompt, documentIds, content, revisionPrompts, createdAt, status, error, title, updatedAt
    FROM student_exercises
    WHERE userId = ?
    ORDER BY createdAt DESC, id DESC
    LIMIT 30
  `).all(req.user.id);

  const history = rows.map((row) => {
    let exercises = [];
    try {
      const parsed = JSON.parse(row.content || '[]');
      if (Array.isArray(parsed)) exercises = parsed;
    } catch { /* contenu illisible : on renvoie une liste vide */ }
    return {
      id: row.id,
      type: row.type,
      prompt: row.prompt || '',
      documentIds: String(row.documentIds || '').split(',').filter(Boolean).map(Number),
      exercises,
      revisionPrompts: (() => {
        try {
          const parsed = JSON.parse(row.revisionPrompts || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch { return []; }
      })(),
      createdAt: row.createdAt,
      status: row.status || 'done',
      error: row.error || '',
      title: row.title || '',
      updatedAt: row.updatedAt || row.createdAt
    };
  });

  res.json({ history });
});

router.delete('/history/:id', requireStudent, (req, res) => {
  const reason = accessError(req.user);
  if (reason) return res.status(403).json({ error: reason });

  const row = db.prepare(
    'SELECT id FROM student_exercises WHERE id = ? AND userId = ?'
  ).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Génération introuvable.' });
  db.prepare('DELETE FROM student_exercises WHERE id = ?').run(row.id);
  res.json({ success: true });
});

export default router;
