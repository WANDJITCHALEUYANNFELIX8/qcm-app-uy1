import { db } from '../db.js';

export function logAudit(req, { actorType = 'admin', actorId = '', actorName = '', action, entity = '', entityId = '', details = '' }) {
  try {
    const ip = String(req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || '').slice(0, 120);
    db.prepare(`
      INSERT INTO audit_logs (actorType, actorId, actorName, action, entity, entityId, details, ip, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(actorType).slice(0, 30),
      String(actorId).slice(0, 100),
      String(actorName).slice(0, 120),
      String(action).slice(0, 120),
      String(entity).slice(0, 60),
      String(entityId).slice(0, 120),
      typeof details === 'string' ? details.slice(0, 2000) : JSON.stringify(details).slice(0, 2000),
      ip,
      new Date().toISOString()
    );
  } catch (err) {
    console.error('[audit] log error:', err?.message || err);
  }
}
