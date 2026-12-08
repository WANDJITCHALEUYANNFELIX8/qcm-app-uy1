import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { getCurrentUser } from '../../services/authService';
import usePageTitle from '../../hooks/usePageTitle';
import Icon from '../ui/icons.jsx';
import { APK_DOWNLOAD_URL, FEATURES, STEPS } from '../../constants/portalInfo.js';
import { showApkDownload } from '../../utils/appEnvironment.js';
import DonationButton from '../DonationButton.jsx';
import Reveal from '../ui/Reveal.jsx';
import CountUp from '../ui/CountUp.jsx';

// Chaîne officielle QCM App : invitée sur toutes les pages, connecté ou non.
const WHATSAPP_CHANNEL = 'https://whatsapp.com/channel/0029Vb96OnjLCoXA4RDPES2n';

/**
 * Page d'accueil publique : présentation du portail et statistiques en direct
 * (API publique).
 */
export default function Home() {
  usePageTitle('Accueil');

  const user = getCurrentUser();
  const apkDownloadAvailable = showApkDownload();
  const [stats, setStats] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [showFeatures, setShowFeatures] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  // Statistiques publiques : QCM, UE, étudiants inscrits et épreuves à venir
  useEffect(() => {
    let ignore = false;
    (async () => {
      let quizList = [];
      let publicStats = null;
      try {
        const [qData, sData] = await Promise.all([api('/quizzes'), api('/stats')]);
        quizList = qData.quizzes || [];
        publicStats = sData;
      } catch (err) {
        console.warn('Erreur chargement des données publiques :', err);
      }
      if (ignore) return;

      setStats(publicStats || {
        quizzes: quizList.length,
        ues: 0,
        students: 0,
        upcoming: 0
      });
    })();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;
    api('/announcements/active')
      .then((data) => { if (!ignore) setAnnouncements(Array.isArray(data?.announcements) ? data.announcements : []); })
      .catch(() => { if (!ignore) setAnnouncements([]); });
    return () => { ignore = true; };
  }, []);

  const statCards = [
    { label: 'Évaluations programmées', value: stats ? stats.quizzes : '…', icon: 'document' },
    { label: 'Étudiants inscrits', value: stats ? stats.students : '…', icon: 'users' },
    { label: "Unités d'enseignement", value: stats ? stats.ues : '…', icon: 'book' },
    { label: 'Épreuves à venir', value: stats ? stats.upcoming : '…', icon: 'calendar' }
  ];

  return (
    <div className="bg-slate-950 text-slate-100">
      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-950">
        <div className="qcm-hero-stars" aria-hidden="true" />
        <div className="qcm-aurora absolute -top-24 -right-24 w-72 h-72 bg-blue-600/20 rounded-full blur-3xl" aria-hidden="true" />
        <div className="qcm-aurora qcm-aurora-reverse absolute -bottom-32 -left-24 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl" aria-hidden="true" />
        <div className="qcm-aurora absolute top-1/3 left-[38%] h-52 w-52 rounded-full bg-indigo-500/10 blur-3xl" aria-hidden="true" />

        {/* Icons flottants discrets sur les bords : livres, réflexion, examen, QCM, idée. */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {[
            { icon: 'book', pos: 'top-[17%] left-[2%] sm:left-[4%] lg:left-[5%]' },
            { icon: 'search', pos: 'top-[29%] right-[2%] sm:right-[5%] lg:right-[6%]' },
            { icon: 'document', pos: 'top-[56%] left-[2%] sm:left-[6%] lg:left-[8%]' },
            { icon: 'list', pos: 'top-[64%] right-[2%] sm:right-[6%] lg:right-[8%]' },
            { icon: 'lightbulb', pos: 'top-[11%] right-[9%] sm:right-[12%] lg:right-[13%]' }
          ].map((item, index) => (
            <span
              key={item.icon}
              className={`qcm-soft-float qcm-float-delay-${index + 1} absolute flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700/50 bg-slate-900/50 text-slate-300/60 backdrop-blur-sm sm:h-9 sm:w-9 sm:rounded-xl lg:h-10 lg:w-10 lg:text-slate-300/70 ${item.pos}`}
            >
              <Icon name={item.icon} size={15} />
            </span>
          ))}
        </div>

        <div className="relative max-w-6xl mx-auto px-4 pt-12 pb-16 sm:pt-16 sm:pb-24 text-center">
          <Reveal variant="fade-down" delay={0}>
            <span className="inline-flex items-center gap-2 bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs font-bold px-4 py-1.5 rounded-full">
              <Icon name="graduation" size={14} />
              QCM App · Évaluation en ligne 2026
            </span>
          </Reveal>

          <Reveal variant="blur" delay={110}>
            <h1 className="text-4xl md:text-5xl font-black text-white leading-tight max-w-3xl mx-auto mt-6">
              Vos évaluations QCM{' '}
              <span className="qcm-gradient-pan bg-gradient-to-r from-blue-400 to-indigo-300 bg-clip-text text-transparent">
                en ligne et sans{' '}
                <span className="qcm-stress">
                  <span className="qcm-stress-word">stress</span>
                  <span className="qcm-stress-strike" aria-hidden="true" />
                </span>
              </span>
            </h1>
          </Reveal>

          <Reveal variant="fade-up" delay={220}>
            <p className="text-slate-300 text-sm md:text-base max-w-2xl mx-auto mt-5 leading-relaxed">
              Passez vos évaluations officielles en ligne : questions chronométrées, corrections
              détaillées, rattrapages garantis et emploi du temps public.
            </p>
          </Reveal>

          {/* Repère animé : QCM et examens à venir, sans changer la palette. */}
          <Reveal variant="scale" delay={310}>
            <div className="qcm-soft-float mt-5 inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3.5 py-1.5 text-xs font-bold text-blue-300">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="qcm-soft-pulse absolute inline-flex h-full w-full rounded-full bg-blue-400" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-400" />
              </span>
              <Icon name="calendar" size={14} />
              QCM & examens à venir
            </div>
          </Reveal>

          <Reveal variant="fade-up" delay={400}>
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center gap-3 mt-8">
            {user ? (
              <>
                <Link
                  to="/dashboard"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-sm px-7 py-3.5 rounded-2xl transition shadow-lg shadow-blue-600/30"
                >
                  Accéder à mon espace
                  <Icon name="arrow-right" size={16} />
                </Link>
                <Link
                  to="/schedule"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm px-6 py-3.5 rounded-2xl transition"
                >
                  <Icon name="calendar" size={16} />
                  Voir le planning
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/register"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-sm px-7 py-3.5 rounded-2xl transition shadow-lg shadow-blue-600/30"
                >
                  Créer mon compte étudiant
                  <Icon name="arrow-right" size={16} />
                </Link>
                <Link
                  to="/schedule"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-sm px-6 py-3.5 rounded-2xl transition"
                >
                  <Icon name="calendar" size={16} />
                  Voir le planning public
                </Link>
                <Link
                  to="/login"
                  className="inline-flex w-full sm:w-auto items-center justify-center text-blue-300 hover:text-white text-sm font-bold underline-offset-4 hover:underline py-2"
                >
                  Déjà inscrit ? Se connecter
                </Link>
              </>
            )}
          </div>
          </Reveal>

          <Reveal variant="fade-up" delay={490}>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <a
              href={WHATSAPP_CHANNEL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-600/25 text-xs font-bold transition"
            >
              <Icon name="chat" size={14} />
              Chaîne WhatsApp
            </a>
            {apkDownloadAvailable && (
              <a
                href={APK_DOWNLOAD_URL}
                download="QCM App.apk"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600/15 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-600/25 text-xs font-bold transition"
              >
                <Icon name="download" size={14} />
                Télécharger l'APK
              </a>
            )}
          </div>
          </Reveal>
        </div>
      </section>

      {/* ── Annonces actives ── */}
      {announcements.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-10" aria-label="Annonces">
          <Reveal variant="fade-up" className="bg-slate-900 border border-blue-500/20 rounded-3xl p-5 sm:p-6">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center">
                <Icon name="mail" size={16} />
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-300">Annonces</p>
                <h2 className="text-base sm:text-lg font-black text-white">Informations importantes</h2>
              </div>
            </div>
            <div className="grid gap-3">
              {announcements.map((a) => (
                <article key={a.id} className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-white">{a.title}</p>
                      <p className="text-xs text-slate-400 mt-1 whitespace-pre-wrap leading-relaxed">{a.message}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                        {a.audience && a.audience !== 'Tous les étudiants' && <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700">{a.audience}</span>}
                        {a.expiresAt ? <span>Valable jusqu’au {new Date(a.expiresAt).toLocaleString('fr-FR')}</span> : <span>Annonce active</span>}
                      </div>
                    </div>
                    {a.link ? (
                      <Link to={a.link} className="shrink-0 text-[11px] font-bold text-blue-300 hover:text-white bg-blue-950/60 hover:bg-blue-900 border border-blue-800 px-3 py-1.5 rounded-lg transition">
                        Ouvrir
                      </Link>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </Reveal>
        </section>
      )}

      {/* ── Soutien à la plateforme ── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-10" aria-label="Soutenir QCM App">
        <Reveal variant="fade-up" className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-7 flex flex-col md:flex-row md:items-center gap-4 md:gap-7">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-indigo-500/15 border border-indigo-400/20 text-indigo-400 flex items-center justify-center shrink-0">
            <Icon name="heart" size={26} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-indigo-300 mb-1">Soutenir la plateforme</p>
            <h2 className="text-lg sm:text-xl font-black text-white">Encouragez les administrateurs de QCM App</h2>
            <p className="text-sm text-slate-400 mt-1.5 leading-relaxed max-w-2xl">
              Votre don aide à soutenir les administrateurs qui font vivre la plateforme et à couvrir la maintenance des services pour tous les étudiants.
            </p>
          </div>
          <div className="shrink-0 w-full md:w-auto">
            <DonationButton variant="card" className="w-full md:w-auto" />
          </div>
        </Reveal>
      </section>

      {/* ── Statistiques en direct ── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-10 relative z-10" aria-label="Statistiques du portail">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {statCards.map((s, index) => (
            <Reveal
              key={s.label}
              variant="scale"
              delay={index * 110}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl shadow-black/30"
            >
              <div className="flex items-center justify-between">
                <CountUp value={s.value} className="text-3xl font-black text-white tabular-nums" />
                <span className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-300 flex items-center justify-center">
                  <Icon name={s.icon} size={17} />
                </span>
              </div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold mt-1">
                {s.label}
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ── IA & documents : ce que beaucoup d'étudiants ignorent ── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-14" aria-label="Tuteur IA et partage de cours">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Reveal variant="fade-right" className="relative overflow-hidden bg-gradient-to-br from-blue-950 via-slate-900 to-indigo-950 border border-blue-700/40 rounded-3xl p-5 sm:p-6 md:p-8">
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-blue-600/20 rounded-full blur-3xl" aria-hidden="true" />
            <div className="relative">
              <span className="inline-flex items-center gap-2 bg-blue-500/15 border border-blue-500/30 text-blue-300 text-[11px] font-bold px-3 py-1 rounded-full">
                <Icon name="sparkles" size={13} />
                Nouveau · Tuteur IA
              </span>
              <h2 className="text-xl md:text-2xl font-black text-white mt-4">
                Une IA pour vous expliquer, pas pour tricher
              </h2>
              <p className="text-xs md:text-sm text-slate-300 mt-2 leading-relaxed">
                Après chaque QCM, demandez au tuteur IA pourquoi une réponse est fausse,
                faites-vous réexpliquer une notion ou obtenir une méthode de révision.
                Il est inclus dans votre espace étudiant.
              </p>
              <div className="flex flex-wrap gap-2 mt-5">
                <Link
                  to={user ? '/dashboard' : '/register'}
                  className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-md shadow-blue-600/25"
                >
                  <Icon name="chat" size={14} />
                  {user ? 'Ouvrir le tuteur IA' : 'Créer un compte pour en profiter'}
                </Link>
              </div>
            </div>
          </Reveal>

          <Reveal variant="fade-left" delay={140} className="relative overflow-hidden bg-gradient-to-br from-emerald-950 via-slate-900 to-teal-950 border border-emerald-700/40 rounded-3xl p-5 sm:p-6 md:p-8">
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-emerald-600/20 rounded-full blur-3xl" aria-hidden="true" />
            <div className="relative">
              <span className="inline-flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold px-3 py-1 rounded-full">
                <Icon name="upload" size={13} />
                Partage de cours
              </span>
              <h2 className="text-xl md:text-2xl font-black text-white mt-4">
                Déposez vos documents, on construit vos QCM
              </h2>
              <p className="text-xs md:text-sm text-slate-300 mt-2 leading-relaxed">
                PDF, Word, PowerPoint, Excel, texte… Partagez vos cours et annales.
                Plus votre filière dépose de documents, plus vite ses QCM et exercices
                sont produits par l'équipe.
              </p>
              <div className="flex flex-wrap gap-2 mt-5">
                <Link
                  to={user ? '/resources' : '/register'}
                  className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-md shadow-emerald-600/25"
                >
                  <Icon name="document" size={14} />
                  {user ? 'Déposer un document' : "Rejoindre ma filière"}
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Présentation réservée aux visiteurs non connectés : une fois le
          compte ouvert, ces explications n'apparaissent plus nulle part. */}
      {!user && (
        <>
          {/* ── Fonctionnalités ── */}
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-14">
            <Reveal variant="fade-down" className="text-center mb-4 sm:mb-8">
              <h2 className="text-xl sm:text-2xl font-black text-white">Ce que le portail vous offre</h2>
              <p className="text-xs text-slate-400 mt-1">Tout ce qu'il faut pour évaluer et être évalué sereinement</p>
              <button
                type="button"
                onClick={() => setShowFeatures(v => !v)}
                className="md:hidden mt-3 inline-flex items-center gap-2 text-xs font-bold text-blue-300 bg-blue-500/10 border border-blue-500/30 px-3 py-2 rounded-xl"
              >
                {showFeatures ? 'Masquer' : 'Voir les fonctionnalités'}
                <Icon name={showFeatures ? 'chevron-up' : 'chevron-down'} size={14} />
              </button>
            </Reveal>

            <div className={`${showFeatures ? 'grid' : 'hidden'} md:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4`}>
              {FEATURES.map((f, index) => (
                <Reveal
                  key={f.title}
                  variant={index % 2 === 0 ? 'fade-up' : 'scale'}
                  delay={index * 90}
                  className="bg-slate-900 border border-slate-800 hover:border-blue-500/40 rounded-2xl p-4 sm:p-5"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${f.style}`}>
                    <Icon name={f.icon} size={20} />
                  </div>
                  <h3 className="font-black text-white text-sm">{f.title}</h3>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{f.desc}</p>
                </Reveal>
              ))}
            </div>
          </section>

          {/* ── Comment ça marche ── */}
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-14">
            <Reveal variant="fade-down" className="text-center mb-4 sm:mb-8">
              <h2 className="text-xl sm:text-2xl font-black text-white">Comment ça marche ?</h2>
              <p className="text-xs text-slate-400 mt-1">Trois étapes, et vous êtes prêt</p>
              <button
                type="button"
                onClick={() => setShowSteps(v => !v)}
                className="md:hidden mt-3 inline-flex items-center gap-2 text-xs font-bold text-blue-300 bg-blue-500/10 border border-blue-500/30 px-3 py-2 rounded-xl"
              >
                {showSteps ? 'Masquer' : 'Voir les étapes'}
                <Icon name={showSteps ? 'chevron-up' : 'chevron-down'} size={14} />
              </button>
            </Reveal>

            <div className={`${showSteps ? 'grid' : 'hidden'} md:grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4`}>
              {STEPS.map((s, index) => (
                <Reveal
                  key={s.n}
                  variant="fade-up"
                  delay={index * 130}
                  className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 sm:p-6 relative"
                >
                  <div className="w-9 h-9 rounded-full bg-blue-600 text-white font-black flex items-center justify-center text-sm shadow-lg shadow-blue-600/30">
                    {s.n}
                  </div>
                  <h3 className="font-black text-white text-sm mt-4">{s.title}</h3>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{s.desc}</p>
                </Reveal>
              ))}
            </div>
          </section>
        </>
      )}

      {/* ── Appel à l'action final ── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 sm:mt-14 mb-6">
        <Reveal variant="scale" className="relative overflow-hidden bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-800 rounded-3xl p-7 sm:p-10 md:p-14 text-center">
          <div className="qcm-aurora absolute -top-16 -right-16 w-64 h-64 bg-white/10 rounded-full blur-3xl" aria-hidden="true" />
          <div className="relative">
            <h2 className="text-2xl md:text-3xl font-black text-white">
              Prêt pour votre prochaine évaluation ?
            </h2>
            <p className="text-blue-100/80 text-sm mt-2 max-w-xl mx-auto">
              {user
                ? 'Retrouvez toutes vos UE, épreuves et résultats au même endroit.'
                : "Créez votre compte en moins d'une minute et rejoignez votre filière."}
            </p>
            <div className="mt-6 flex justify-center gap-3 flex-wrap">
              {user ? (
                <Link
                  to="/dashboard"
                  className="bg-white text-blue-800 hover:bg-blue-50 font-black text-sm px-7 py-3.5 rounded-2xl transition shadow-lg"
                >
                  Accéder à mon espace
                </Link>
              ) : (
                <>
                  <Link
                    to="/register"
                    className="bg-white text-blue-800 hover:bg-blue-50 font-black text-sm px-7 py-3.5 rounded-2xl transition shadow-lg"
                  >
                    Créer mon compte
                  </Link>
                  <Link
                    to="/login"
                    className="bg-white/10 hover:bg-white/20 border border-white/30 text-white font-bold text-sm px-6 py-3.5 rounded-2xl transition"
                  >
                    Se connecter
                  </Link>
                </>
              )}
            </div>
            <a
              href={WHATSAPP_CHANNEL}
              target="_blank"
              rel="noreferrer"
              className="mt-5 inline-flex items-center justify-center gap-2 text-emerald-200 hover:text-white text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 px-4 py-2.5 rounded-xl transition"
            >
              <Icon name="chat" size={14} />
              Suivre la chaîne WhatsApp officielle
            </a>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
