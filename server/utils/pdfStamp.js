import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.join(__dirname, '..', '..', 'public', 'logo.png');
const SITE_NAME = 'QCM App';
const SITE_URL = 'https://qcm-app.duckdns.org';
const SITE_TAGLINE = 'Ressources, évaluations et révision assistée par IA';
const INVITE_LINE = `${SITE_NAME} • ${SITE_URL} • Retrouvez des ressources, des évaluations et un accompagnement de révision assisté par IA.`;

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

function wrapText(text, font, size, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawCenteredLines(page, lines, { font, size, color, y, width, lineHeight }) {
  let currentY = y;
  for (const line of lines) {
    const textWidth = font.widthOfTextAtSize(line, size);
    page.drawText(line, { x: (width - textWidth) / 2, y: currentY, size, font, color });
    currentY -= lineHeight;
  }
  return currentY;
}

async function addBrandPage(pdfDoc, { logoImage, font, bold, pageSize, title, subtitle, paragraphs, footerNote }) {
  const [w, h] = pageSize;
  const page = pdfDoc.addPage([w, h]);
  const margin = 48;
  const contentWidth = w - margin * 2;

  // Fond
  page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: rgb(0.985, 0.99, 1) });
  page.drawRectangle({ x: 0, y: h - 110, width: w, height: 110, color: rgb(0.06, 0.09, 0.16) });
  page.drawRectangle({ x: 0, y: h - 114, width: w, height: 4, color: rgb(0.15, 0.39, 0.93) });

  if (logoImage) {
    const logoSize = 52;
    page.drawImage(logoImage, { x: margin, y: h - 82, width: logoSize, height: logoSize });
  }

  const textX = logoImage ? margin + 64 : margin;
  page.drawText(SITE_NAME, { x: textX, y: h - 48, size: 28, font: bold, color: rgb(1, 1, 1) });
  page.drawText(SITE_TAGLINE, { x: textX, y: h - 68, size: 11, font, color: rgb(0.75, 0.86, 0.99) });
  page.drawText(SITE_URL, { x: textX, y: h - 84, size: 10, font, color: rgb(0.58, 0.64, 0.72) });

  let y = h - 160;
  const titleLines = wrapText(title, bold, 22, contentWidth);
  y = drawCenteredLines(page, titleLines, { font: bold, size: 22, color: rgb(0.12, 0.16, 0.23), y, width: w, lineHeight: 28 });

  y -= 8;
  if (subtitle) {
    const subLines = wrapText(subtitle, font, 11, contentWidth);
    y = drawCenteredLines(page, subLines, { font, size: 11, color: rgb(0.33, 0.4, 0.5), y, width: w, lineHeight: 16 });
    y -= 18;
  }

  // Carte info
  const boxTop = y;
  const boxPadding = 18;
  const paragraphLines = paragraphs.flatMap((p, i) => {
    const lines = wrapText(p, i === 0 ? bold : font, i === 0 ? 11.5 : 10.5, contentWidth - boxPadding * 2);
    return [...lines, ''];
  });
  const boxHeight = Math.max(120, paragraphLines.length * 15 + boxPadding * 2);
  const boxY = boxTop - boxHeight;
  page.drawRectangle({
    x: margin,
    y: boxY,
    width: contentWidth,
    height: boxHeight,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.85, 0.89, 0.94),
    borderWidth: 1,
  });
  page.drawRectangle({ x: margin, y: boxTop - 4, width: contentWidth, height: 4, color: rgb(0.15, 0.39, 0.93) });

  let ty = boxTop - boxPadding - 12;
  for (const raw of paragraphLines) {
    if (!raw) { ty -= 6; continue; }
    const isHeading = raw.startsWith('Propriété') || raw.startsWith('Source du téléchargement') || raw.startsWith('Invitation');
    page.drawText(raw, {
      x: margin + boxPadding,
      y: ty,
      size: isHeading ? 11.5 : 10.5,
      font: isHeading ? bold : font,
      color: isHeading ? rgb(0.12, 0.16, 0.23) : rgb(0.28, 0.33, 0.41),
    });
    ty -= 15;
  }

  // Footer
  page.drawLine({ start: { x: margin, y: 42 }, end: { x: w - margin, y: 42 }, thickness: 0.7, color: rgb(0.82, 0.86, 0.91) });
  const footerLines = wrapText(footerNote, font, 8.5, contentWidth);
  drawCenteredLines(page, footerLines.slice(0, 2), { font, size: 8.5, color: rgb(0.4, 0.45, 0.53), y: 30, width: w, lineHeight: 11 });

  return page;
}

/**
 * Ajoute une signature QCM App sur chaque page d'un PDF, plus une page de garde
 * et une page de clôture. Retourne l'original en cas d'échec.
 */
export async function stampPdfBuffer(inputBuffer, { originalName = '', title = '', uploaderName = '', ue = '', resourceType = '' } = {}) {
  try {
    let pdfDoc;
    try {
      pdfDoc = await PDFDocument.load(inputBuffer, { ignoreEncryption: false });
    } catch {
      pdfDoc = await PDFDocument.load(inputBuffer, { ignoreEncryption: true });
    }
    const originalPages = pdfDoc.getPages();
    if (!originalPages.length) return inputBuffer;

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let logoImage = null;
    const logoBytes = getLogoBytes();
    if (logoBytes) {
      try { logoImage = await pdfDoc.embedPng(logoBytes); } catch { logoImage = null; }
    }

    const firstSize = originalPages[0].getSize();
    const pageSize = [firstSize.width, firstSize.height];
    const docTitle = String(title || originalName || 'Document partagé').slice(0, 180);
    const owner = String(uploaderName || 'son auteur/propriétaire').slice(0, 120);
    const ueText = ue ? `UE : ${String(ue).slice(0, 40)}` : '';
    const typeText = resourceType ? `Type : ${String(resourceType).slice(0, 40)}` : '';
    const subtitle = [ueText, typeText].filter(Boolean).join(' • ') || 'Document consulté via la plateforme QCM App';

    const ownerLabel = owner || 'son auteur, ses ayants droit ou le déposant';
    const coverParagraphs = [
      'Propriété du contenu',
      `Ce document demeure la propriété de ses auteurs et ayants droit, notamment les enseignants concernés le cas échéant. ${SITE_NAME} ne revendique aucun droit sur son contenu, sa mise en forme ou sa diffusion. Le déposant (${ownerLabel}) a partagé ce fichier via la plateforme.`,
      'Source du téléchargement',
      `Ce fichier a été téléchargé depuis ${SITE_NAME} (${SITE_URL}), une plateforme permettant de consulter des ressources et documents, de s’entraîner aux évaluations et de bénéficier d’un accompagnement à la révision assisté par intelligence artificielle.`,
      'Invitation à rejoindre la plateforme',
      `Pour accéder aux ressources, documents, évaluations et outils de révision assistée par IA, rejoignez ${SITE_NAME} sur ${SITE_URL}.`
    ];
    const closingParagraphs = [
      'Propriété du contenu',
      `Ce document demeure la propriété de ses auteurs et ayants droit, notamment les enseignants concernés le cas échéant. ${SITE_NAME} ne revendique aucun droit sur ce contenu.`,
      'Source du téléchargement',
      `Document téléchargé depuis ${SITE_NAME} (${SITE_URL}). Merci de respecter les droits des auteurs, enseignants et ayants droit.`,
      'Invitation à rejoindre la plateforme',
      `Découvrez ${SITE_NAME} sur ${SITE_URL} pour consulter des ressources, des documents, vous entraîner aux évaluations et réviser avec l’aide de l’IA.`
    ];

    const footerNote = `Document téléchargé via ${SITE_NAME} (${SITE_URL}) • Contenu propriété de ses auteurs/ayants droit • ${SITE_NAME} ne revendique aucun droit.`;

    // Page de clôture d'abord (ajoutée à la fin)
    await addBrandPage(pdfDoc, { logoImage, font, bold, pageSize, title: 'Merci d’utiliser QCM App', subtitle: docTitle, paragraphs: closingParagraphs, footerNote });
    // Page de garde au début
    await addBrandPage(pdfDoc, { logoImage, font, bold, pageSize, title: docTitle, subtitle, paragraphs: coverParagraphs, footerNote });
    // Déplacer la couverture (actuellement dernière ajoutée) en position 0
    const coverIndex = pdfDoc.getPageCount() - 1;
    if (coverIndex > 0) {
      // pdf-lib n'a pas movePage; on reconstruit l'ordre
      const order = [coverIndex, ...Array.from({ length: coverIndex }, (_, i) => i)];
      const newDoc = await PDFDocument.create();
      const copied = await newDoc.copyPages(pdfDoc, order);
      copied.forEach(p => newDoc.addPage(p));
      // Ré-embed fonts/images? copyPages conserve le contenu ; on doit tamponner sur newDoc
      const finalDoc = newDoc;
      const finalPages = finalDoc.getPages();
      const finalFont = await finalDoc.embedFont(StandardFonts.Helvetica);
      const finalBold = await finalDoc.embedFont(StandardFonts.HelveticaBold);
      let finalLogo = null;
      const lb = getLogoBytes();
      if (lb) { try { finalLogo = await finalDoc.embedPng(lb); } catch { finalLogo = null; } }
      stampAllPages(finalPages, { font: finalFont, bold: finalBold, logoImage: finalLogo, skip: new Set([0, finalPages.length - 1]) });
      setMeta(finalDoc, originalName, docTitle);
      return Buffer.from(await finalDoc.save());
    }

    // Fallback (ne devrait pas arriver)
    stampAllPages(pdfDoc.getPages(), { font, bold, logoImage });
    setMeta(pdfDoc, originalName, docTitle);
    return Buffer.from(await pdfDoc.save());
  } catch (err) {
    console.warn('[pdfStamp] Tamponnage impossible, fichier original servi:', err?.message || err);
    return inputBuffer;
  }
}

function stampAllPages(pages, { font, bold, logoImage, skip = new Set() }) {
  pages.forEach((page, idx) => {
    if (skip.has(idx)) return;
    const { width } = page.getSize();
    const margin = 24;
    const bandH = 22;
    // bande blanche de fond pour lisibilité
    page.drawRectangle({ x: 0, y: 0, width, height: bandH, color: rgb(1, 1, 1), opacity: 0.92 });
    page.drawLine({ start: { x: margin, y: bandH }, end: { x: width - margin, y: bandH }, thickness: 0.7, color: rgb(0.15, 0.39, 0.93) });

    let textX = margin;
    if (logoImage) {
      const logoSize = 11;
      try { page.drawImage(logoImage, { x: margin, y: 5, width: logoSize, height: logoSize }); textX = margin + logoSize + 4; } catch { /* ignore */ }
    }

    const size = 6.2;
    const maxWidth = width - textX - margin - 34;
    let drawText = INVITE_LINE;
    while (drawText.length > 10 && font.widthOfTextAtSize(drawText, size) > maxWidth) {
      drawText = `${drawText.slice(0, -2)}…`;
    }
    page.drawText(drawText, { x: textX, y: 8, size, font, color: rgb(0.22, 0.27, 0.35) });
    const label = `${idx + 1}/${pages.length}`;
    const lw = bold.widthOfTextAtSize(label, 7);
    page.drawText(label, { x: width - margin - lw, y: 8, size: 7, font: bold, color: rgb(0.15, 0.39, 0.93) });
  });
}

function setMeta(pdfDoc, originalName, title) {
  try {
    pdfDoc.setProducer(`${SITE_NAME} (${SITE_URL})`);
    pdfDoc.setCreator(SITE_NAME);
    pdfDoc.setSubject(`Document partagé via ${SITE_NAME} — ${SITE_URL}`);
    pdfDoc.setKeywords([SITE_NAME, 'QCM', 'évaluation', 'révision', 'étudiants']);
    if (originalName || title) pdfDoc.setTitle(String(title || originalName));
  } catch { /* metadata non critique */ }
}

export function isPdfResource(rowOrName = '', mimeType = '') {
  const name = String(rowOrName || '').toLowerCase();
  const mime = String(mimeType || '').toLowerCase();
  return mime === 'application/pdf' || name.endsWith('.pdf');
}
