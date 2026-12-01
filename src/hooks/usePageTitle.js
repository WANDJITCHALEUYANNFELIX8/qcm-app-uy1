import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  DEFAULT_DESCRIPTION,
  OG_IMAGE,
  SITE_TITLE,
  SITE_URL,
  descriptionForTitle
} from '../constants/seo.js';

function upsertMeta(attribute, key, value) {
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', value);
}

function upsertCanonical(url) {
  let element = document.head.querySelector('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.rel = 'canonical';
    document.head.appendChild(element);
  }
  element.href = url;
}

/**
 * Met à jour le titre et les métadonnées SEO de la page courante.
 * Accepte soit un titre (API historique), soit { title, description }.
 */
export default function usePageTitle(input) {
  const { pathname, search } = useLocation();
  const config = typeof input === 'string' ? { title: input } : (input || {});
  const title = String(config.title || '');
  const description = String(config.description || descriptionForTitle(title) || DEFAULT_DESCRIPTION);
  const canonical = `${SITE_URL}${pathname === '/' && !search ? '/' : `${pathname}${search}`}`;

  const fullTitle = title && title !== 'Accueil' ? `${title} · ${SITE_TITLE}` : SITE_TITLE;

  useEffect(() => {
    document.title = fullTitle;
    upsertMeta('name', 'description', description);

    upsertMeta('property', 'og:title', fullTitle);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonical);
    upsertMeta('property', 'og:image', OG_IMAGE);

    upsertMeta('name', 'twitter:title', fullTitle);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', OG_IMAGE);

    upsertCanonical(canonical);
  }, [canonical, description, fullTitle]);

  return undefined;
}
