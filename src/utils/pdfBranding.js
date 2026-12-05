/**
 * Branding partagé pour tous les PDF générés côté navigateur (jsPDF).
 * Ajoute logo, nom du site, URL, date et une signature/invitation sur chaque page.
 */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export const SITE_NAME = 'QCM App';
export const SITE_URL = 'https://qcm-app.duckdns.org';
export const BRAND_TAGLINE = 'Ressources, évaluations et révision assistée par IA';
export const BRAND_INVITE = `Document généré par ${SITE_NAME} • ${SITE_URL} • Propriété de ${SITE_NAME} • Plateforme de ressources, documents, évaluations et révision assistée par IA.`;

let logoDataUrlPromise = null;

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function loadLogoDataUrl() {
  if (!logoDataUrlPromise) {
    logoDataUrlPromise = fetch('/logo.png', { cache: 'force-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`Logo HTTP ${res.status}`);
        return res.blob();
      })
      .then(blobToDataUrl)
      .catch((err) => {
        console.warn('[pdfBranding] Logo indisponible:', err);
        logoDataUrlPromise = null;
        return null;
      });
  }
  return logoDataUrlPromise;
}

function pageMetrics(doc) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  return { pageWidth, pageHeight };
}

function drawHeader(doc, { title, subtitle, metaLines = [], logoDataUrl }) {
  const { pageWidth } = pageMetrics(doc);
  const margin = 14;
  const headerH = 24;

  // Bandeau
  doc.setFillColor(15, 23, 42); // slate-950
  doc.rect(0, 0, pageWidth, headerH, 'F');
  doc.setFillColor(37, 99, 235); // blue-600 accent
  doc.rect(0, headerH - 1.2, pageWidth, 1.2, 'F');

  // Logo
  const logoSize = 14;
  const logoX = margin;
  const logoY = (headerH - logoSize) / 2 - 0.5;
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', logoX, logoY, logoSize, logoSize);
    } catch { /* ignore logo render errors */ }
  }

  const textX = logoDataUrl ? logoX + logoSize + 4 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(SITE_NAME, textX, 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(191, 219, 254); // blue-200
  doc.text(BRAND_TAGLINE, textX, 14);
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text(SITE_URL, textX, 18.5);

  // Titre document à droite
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(String(title || 'Document'), pageWidth - margin - textX - 70);
  doc.text(titleLines.slice(0, 2), pageWidth - margin, 9, { align: 'right' });

  let y = headerH + 8;
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const allMeta = [subtitle, ...metaLines].filter(Boolean);
  allMeta.forEach((line) => {
    const lines = doc.splitTextToSize(String(line), pageWidth - margin * 2);
    doc.text(lines, margin, y);
    y += lines.length * 4.5;
  });

  return Math.max(y + 2, headerH + 10);
}

export function addBrandedFooters(doc, { extra = '' } = {}) {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const { pageWidth, pageHeight } = pageMetrics(doc);
    const margin = 14;
    const footerY = pageHeight - 8;

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    const left = extra ? `${BRAND_INVITE} ${extra}` : BRAND_INVITE;
    const leftLines = doc.splitTextToSize(left, pageWidth - margin * 2 - 24);
    doc.text(leftLines.slice(0, 2), margin, footerY - 1.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(37, 99, 235);
    doc.text(`${i}/${pageCount}`, pageWidth - margin, footerY - 1.5, { align: 'right' });
  }
}

export async function createBrandedPdf({
  orientation = 'portrait',
  unit = 'mm',
  format = 'a4',
  title = 'Document',
  subtitle = '',
  metaLines = [],
} = {}) {
  const doc = new jsPDF({ orientation, unit, format });
  const logoDataUrl = await loadLogoDataUrl();
  const startY = drawHeader(doc, { title, subtitle, metaLines, logoDataUrl });
  return { doc, startY, logoDataUrl };
}

export function brandedAutoTable(doc, options, branding = {}) {
  const { pageWidth } = pageMetrics(doc);
  const margin = 14;
  autoTable(doc, {
    margin: { left: margin, right: margin, top: 28, bottom: 16, ...options.margin },
    didDrawPage: (data) => {
      // Redraw compact header on continuation pages
      if (data.pageNumber > 1) {
        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageWidth, 12, 'F');
        doc.setFillColor(37, 99, 235);
        doc.rect(0, 11.2, pageWidth, 0.8, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(255, 255, 255);
        doc.text(SITE_NAME, margin, 7.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(191, 219, 254);
        const shortTitle = String(branding.title || 'Document');
        const t = doc.splitTextToSize(shortTitle, pageWidth - margin * 2 - 35);
        doc.text(t[0], pageWidth - margin, 7.5, { align: 'right' });
      }
      if (typeof options.didDrawPage === 'function') options.didDrawPage(data);
    },
    ...options,
  });
  addBrandedFooters(doc, { extra: branding.footerExtra || '' });
  return doc;
}

export function saveBrandedPdf(doc, filename) {
  doc.save(filename);
}
