/**
 * Logo officiel QCM App, partagé entre le portail, l'espace admin et
 * l'authentification. Les variantes WebP et PNG sont servies via <picture> :
 * les navigateurs compatibles gagnent ~90 % de poids, les autres gardent
 * le PNG de repli.
 */
export default function BrandLogo({
  size = 40,
  className = '',
  alt = 'Logo QCM App',
  eager = false,
  priority = false,
  decorative = false
}) {
  return (
    <picture>
      <source srcSet="/logo.webp" type="image/webp" />
      <img
        src="/logo.png"
        alt={decorative ? '' : alt}
        width={size}
        height={size}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : undefined}
        aria-hidden={decorative ? 'true' : undefined}
        className={`shrink-0 object-contain rounded-xl ${className}`}
      />
    </picture>
  );
}
