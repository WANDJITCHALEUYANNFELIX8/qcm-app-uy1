import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.join(__dirname, '..', '..', 'public', 'logo.png');
const SITE_NAME = 'QCM App';
const SITE_URL = 'https://qcm-app.duckdns.org';
const INVITE_LINE = `${SITE_NAME} — ${SITE_URL} — Rejoignez la plateforme pour vos évaluations, corrections et révisions.`;

let logoBytesCache = null;

function getLogoBytes() {
  if (logoBytesCache !== null) return logoBytesCache;
  try {
    logoBytesCache = fs.readFileSync(LOGO_PATH);
  } catch {
    logoBytesCache = false;
  }
  return logoBytesCache;
}

/**
 * Ajoute une signature QCM App sur chaque page d'un PDF.
 * Retourne le buffer original en cas d'échec (fichier corrompu, protégé, etc.).
 */
export async function stampPdfBuffer(inputBuffer, { originalName = '' } = {}) {
  try {
    const pdfDoc = await PDFDocument.load(inputBuffer, { ignoreEncryption: false });
    const pages = pdfDoc.getPages();
    if (!pages.length) return inputBuffer;

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let logoImage = null;
    const logoBytes = getLogoBytes();
    if (logoBytes) {
      try { logoImage = await pdfDoc.embedPng(logoBytes); } catch { logoImage = null; }
    }

    pages.forEach((page, idx) => {
      const { width } = page.getSize();
      const margin = 24;
      const footerY = 18;
      const lineY = 30;

      // Ligne de séparation
      page.drawLine({
        start: { x: margin, y: lineY },
        end: { x: width - margin, y: lineY },
        thickness: 0.6,
        color: rgb(0.8, 0.84, 0.9)
      });

      // Logo petit
      let textX = margin;
      if (logoImage) {
        const logoSize = 12;
        try {
          page.drawImage(logoImage, { x: margin, y: footerY - 2, width: logoSize, height: logoSize });
          textX = margin + logoSize + 4;
        } catch { /* ignore */ }
      }

      const text = INVITE_LINE;
      const size = 6.5;
      const maxWidth = width - textX - margin - 40;
      let drawText = text;
      while (drawText.length > 10 && font.widthOfTextAtSize(drawText, size) > maxWidth) {
        drawText = `${drawText.slice(0, -2)}…`;
      }
      page.drawText(drawText, { x: textX, y: footerY, size, font, color: rgb(0.28, 0.33, 0.41) });

      const pageLabel = `${idx + 1}/${pages.length}`;
      const pageLabelWidth = bold.widthOfTextAtSize(pageLabel, 7);
      page.drawText(pageLabel, {
        x: width - margin - pageLabelWidth,
        y: footerY,
        size: 7,
        font: bold,
        color: rgb(0.15, 0.39, 0.93)
      });
    });

    // Métadonnées
    try {
      pdfDoc.setProducer(`${SITE_NAME} (${SITE_URL})`);
      pdfDoc.setCreator(SITE_NAME);
      pdfDoc.setSubject(`Document partagé via ${SITE_NAME} — ${SITE_URL}`);
      pdfDoc.setKeywords([SITE_NAME, 'QCM', 'évaluation', 'révision', 'étudiants']);
      if (originalName) pdfDoc.setTitle(String(originalName));
    } catch { /* metadata non critique */ }

    const stamped = await pdfDoc.save();
    return Buffer.from(stamped);
  } catch (err) {
    console.warn('[pdfStamp] Tamponnage impossible, fichier original servi:', err?.message || err);
    return inputBuffer;
  }
}

export function isPdfResource(rowOrName = '', mimeType = '') {
  const name = String(rowOrName || '').toLowerCase();
  const mime = String(mimeType || '').toLowerCase();
  return mime === 'application/pdf' || name.endsWith('.pdf');
}
