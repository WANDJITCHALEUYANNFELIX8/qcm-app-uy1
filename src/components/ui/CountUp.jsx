import { useEffect, useRef, useState } from 'react';

const easeOutCubic = (progress) => 1 - Math.pow(1 - progress, 3);

/**
 * Compteur progressif pour les statistiques.
 * L'animation démarre quand le nombre devient visible et reste silencieuse
 * lorsque l'utilisateur préfère réduire les animations.
 */
export default function CountUp({ value, duration = 1500, className = '' }) {
  const numericValue = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ref = useRef(null);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (numericValue === null) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    const el = ref.current;
    if (!el) return undefined;

    let frame = 0;
    let start = 0;

    const tick = (now) => {
      if (!start) start = now;
      const progress = Math.min((now - start) / duration, 1);
      setDisplay(Math.round(numericValue * easeOutCubic(progress)));
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        frame = window.requestAnimationFrame(tick);
      },
      { threshold: 0.35 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [duration, numericValue]);

  const shown = numericValue === null || reduceMotion ? value : display;

  return (
    <span ref={ref} className={className}>
      {typeof shown === 'number' ? shown.toLocaleString('fr-FR') : shown}
    </span>
  );
}
