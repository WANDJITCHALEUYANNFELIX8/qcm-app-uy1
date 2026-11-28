import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../ui/icons.jsx';
import AiMarkdown from './AiMarkdown.jsx';
import { askTutor, fetchAiStatus } from '../../services/aiService.js';
import { getCurrentUser } from '../../services/authService';
import { pathwayFor, normalizeProfileText } from '../../utils/studentProfile.js';

/**
 * Drawer « Tuteur IA » · aide les étudiants à comprendre leurs mauvaises
 * réponses de QCM. Les appels passent par le proxy serveur /api/ai : aucune
 * clé, aucun fournisseur et aucun modèle ne sont exposés au navigateur.
 *
 * Props :
 * - open      : affichage du drawer
 * - onClose   : fermeture
 * - context   : {
 *     key: 'q12' | 'general',   // changement => réinitialise la discussion
 *     kind: 'question' | 'general',
 *     quizId: 'INF232',
 *     questionId: 42,
 *     question: 'Texte de la question',
 *     options: [{label:'A', text:'...'}, ...],
 *     selected: 'A',              // réponse de l'étudiant (fausse)
 *     correct: 'B'                // bonne réponse
 *   }
 * - status    : { available, maxPerError, dailyLimit, remainingToday }
 */

const QUICK_PROMPTS_QUESTION = [
  'Pourquoi ma réponse est-elle incorrecte ?',
  'Explique-moi la bonne réponse simplement.',
  'Donne-moi un exemple concret pour mieux comprendre.',
  'Comment retenir facilement cette notion ?'
];

const QUICK_PROMPTS_GENERAL = [
  'Explique-moi une notion de mon cours avec un exemple.',
  'Donne-moi un exercice corrigé pour mieux comprendre.',
  'Comment organiser mes révisions efficacement ?',
  'Aide-moi à comprendre une question que j\'ai ratée.',
  'Quelles méthodes pour mieux réussir mes QCM ?'
];

const QUICK_PROMPTS_PATHWAY = [
  'Propose-moi un sujet type d’épreuve avec son corrigé.',
  'Génère un QCM d’entraînement sur mon chapitre avec les réponses.',
  'Rédige un exercice de rédaction comme au partiel.',
  'Explique-moi la méthode pour résoudre ce type de problème.'
];

/** Libellé court de la matière, utilisé dans les invites rapides. */
function disciplineLabelFor(user) {
  const filiere = normalizeProfileText(user?.filiere);
  if (/info|informat/.test(filiere)) return 'calcul scientifique / informatique';
  if (/math/.test(filiere)) return 'mathématiques';
  if (/phys/.test(filiere)) return 'physique';
  if (/droit|jurid/.test(filiere)) return 'droit';
  return user?.filiere || 'ta filière';
}

// Identifiant de message · crypto.randomUUID n'existe qu'en contexte sécurisé
let idSeq = 0;
function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  idSeq += 1;
  return `msg-${idSeq}-${Math.random().toString(36).slice(2)}`;
}

// ── Persistance locale de la discussion ─────────────────────────────
// La conversation est conservée par étudiant et par contexte (question ou
// QCM). Un rafraîchissement du site ne la fait donc plus disparaître.
const MAX_SAVED_MESSAGES = 60;

function storageKeyFor(context) {
  if (!context?.key) return '';
  const user = getCurrentUser();
  const identity = user?.id || user?.email || 'anon';
  return `qcm_ai_history:${identity}:${context.key}`;
}

function readSavedHistory(key) {
  if (!key || typeof localStorage === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content, id: m.id || newId() }));
  } catch {
    return [];
  }
}

function persistHistory(key, messages) {
  if (!key || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(messages.slice(-MAX_SAVED_MESSAGES)));
  } catch {
    /* stockage plein ou désactivé : la discussion reste en mémoire */
  }
}

export default function AiTutor({ open, onClose, context, status, initialMessage = '' }) {
  const [history, setHistory] = useState([]);
  const [input, setInput] = useState(initialMessage || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [aiStatus, setAiStatus] = useState(status || null);
  const [remaining, setRemaining] = useState(status?.maxPerError ?? null);
  const [limit, setLimit] = useState(status?.maxPerError ?? 2);
  const [quotaReached, setQuotaReached] = useState(false);
  const [resetAt, setResetAt] = useState(null);
  const scrollRef = useRef(null);
  const [lastAttempt, setLastAttempt] = useState(null);
  const storageKey = storageKeyFor(context);
  const currentUser = getCurrentUser();
  const pathway = pathwayFor(currentUser);
  const disciplineLabel = disciplineLabelFor(currentUser);

  const unavailable = aiStatus ? aiStatus.available === false : false;
  const blocked = unavailable || quotaReached || remaining === 0;

  // Empêche le défilement de la page en arrière-plan lorsque le tuteur est
  // ouvert (le panneau et sa discussion restent les seules zones défilantes).
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Recharge la conversation sauvegardée à l'ouverture (ou au changement de
  // contexte). Le rafraîchissement de la page ne perd plus l'historique.
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) setHistory(readSavedHistory(storageKey));
    });
    return () => { active = false; };
  }, [open, storageKey]);

  // L'invite préparée par une autre page est consommée à l'initialisation du
  // composant (la navbar le remonte quand le message change). Elle reste
  // modifiable : rien n'est envoyé automatiquement.

  // Le quota est propre à la question ouverte : on interroge le serveur à
  // chaque ouverture (et à chaque changement de contexte) pour afficher le
  // restant réel, même après une fermeture / réouverture avant 24 h.
  useEffect(() => {
    if (!open) return undefined;
    let active = true;

    fetchAiStatus({ context })
      .then((next) => {
        if (!active) return;
        setAiStatus(next);
        const fallbackLimit = context?.kind === 'question'
          ? next.maxPerError
          : next.generalLimit;
        const nextLimit = Number.isFinite(next.contextLimit)
          ? next.contextLimit
          : (Number.isFinite(fallbackLimit) ? fallbackLimit : 2);
        const nextRemaining = Number.isFinite(next.remainingForContext)
          ? next.remainingForContext
          : nextLimit;
        setLimit(nextLimit);
        setRemaining(nextRemaining);
        setQuotaReached(nextRemaining === 0);
        setResetAt(next.contextResetAt || null);
        setError(next.available ? null : "L'assistant IA n'est pas encore activé sur cette plateforme.");
      })
      .catch(() => { /* indisponibilité silencieuse : le bouton reste masqué */ });
    return () => { active = false; };
  }, [open, context]);

  // Défilement automatique vers le dernier message
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [history, loading, open]);

  // Échap pour fermer
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const send = useCallback(
    async (text) => {
      const content = (text || input).trim();
      if (!content || loading || blocked) return;

      const previous = history.map(({ role, content: c }) => ({ role, content: c }));
      const userMessage = { role: 'user', content, id: newId() };
      const withUser = [...history, userMessage];
      setLastAttempt({ content, previous });
      setHistory(withUser);
      persistHistory(storageKey, withUser);
      setInput('');
      setError(null);
      setLoading(true);

      try {
        const data = await askTutor({ context, message: content, history: previous });
        const assistantMessage = { role: 'assistant', content: data.reply, id: newId() };
        setHistory((h) => {
          const next = [...h, assistantMessage];
          persistHistory(storageKey, next);
          return next;
        });
        if (Number.isFinite(data.limit)) setLimit(data.limit);
        if (Number.isFinite(data.remaining)) setRemaining(data.remaining);
        if (data.resetAt) setResetAt(data.resetAt);
        if (data.remaining === 0) setQuotaReached(true);
      } catch (e) {
        if (e?.status === 429) {
          setQuotaReached(true);
          setRemaining(0);
          if (e?.data?.resetAt) setResetAt(e.data.resetAt);
        }
        setError(e.message || 'Une erreur inattendue est survenue.');
      } finally {
        setLoading(false);
      }
    },
    [input, loading, blocked, history, context, storageKey]
  );

  // Relance exactement la dernière question en conservant l'historique qui la
  // précédait : l'étudiant ne perd pas sa place dans la conversation.
  const retry = useCallback(() => {
    const attempt = lastAttempt;
    if (!attempt || loading || blocked) return;
    setError(null);
    setHistory(attempt.previous);
    persistHistory(storageKey, attempt.previous);
    // La mise à jour de `history` est asynchrone : on renvoie la question avec
    // l'historique capturé plutôt que d'attendre le prochain rendu.
    const content = attempt.content;
    const previous = attempt.previous;
    setLoading(true);
    askTutor({ context, message: content, history: previous })
      .then((data) => {
        const next = [
          ...previous,
          { role: 'user', content, id: newId() },
          { role: 'assistant', content: data.reply, id: newId() }
        ];
        setHistory(next);
        persistHistory(storageKey, next);
        setLastAttempt(null);
        if (Number.isFinite(data.limit)) setLimit(data.limit);
        if (Number.isFinite(data.remaining)) setRemaining(data.remaining);
        if (data.resetAt) setResetAt(data.resetAt);
        if (data.remaining === 0) setQuotaReached(true);
      })
      .catch((e) => {
        if (e?.status === 429) {
          setQuotaReached(true);
          setRemaining(0);
          if (e?.data?.resetAt) setResetAt(e.data.resetAt);
        }
        setError(e.message || 'Une erreur inattendue est survenue.');
      })
      .finally(() => setLoading(false));
  }, [lastAttempt, loading, blocked, storageKey, context, setLastAttempt]);

  const quickPrompts = context?.kind === 'question'
    ? QUICK_PROMPTS_QUESTION
    : pathway.highlighted
      ? QUICK_PROMPTS_PATHWAY.map((p) =>
        p.replace(
          'un sujet type d’épreuve',
          `un sujet type de ${disciplineLabel}${currentUser?.niveau ? ` ${currentUser.niveau}` : ''}`
        )
      )
      : QUICK_PROMPTS_GENERAL;
  const quotaLabel = context?.kind === 'question'
    ? 'cette erreur'
    : "aujourd'hui, toutes matières";
  const resetLabel = resetAt && Number.isFinite(Date.parse(resetAt))
    ? new Date(resetAt).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : null;

  return (
    <div
      className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`}
      aria-hidden={!open}
    >
      {/* Fond assombri */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-slate-950/70 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Panneau */}
      <aside
        role="dialog"
        aria-label="Aide à la révision"
        className={`absolute right-0 top-0 h-full w-full max-w-md bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* En-tête */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-800 bg-slate-900">
          <span
            className={`w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center ${
              open ? 'qcm-spark-in' : ''
            }`}
          >
            <Icon name="sparkles" size={18} />
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-white leading-tight">Aide à la révision</h2>
            <p className="text-[11px] text-slate-400">Assistant pédagogique QCM App</p>
          </div>
          {!unavailable && remaining !== null && (
            <span
              className={`text-[10px] font-bold px-2 py-1 rounded-full ${
                remaining > 0
                  ? 'bg-blue-600/20 text-blue-300'
                  : 'bg-slate-800 text-slate-500'
              }`}
              title={`Questions restantes pour ${quotaLabel}`}
            >
              {remaining}/{limit}
            </span>
          )}
          <button
            onClick={onClose}
            aria-label="Fermer l'aide à la révision"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* Carte de contexte : la question en cours */}
        {context?.kind === 'question' && (
          <div className="mx-4 mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
            <div className="flex items-center gap-1.5 text-slate-400 mb-1.5">
              <Icon name="book" size={13} />
              <span>Question en cours · {context.quizId}</span>
            </div>
            <p className="text-slate-200 leading-relaxed line-clamp-3">{context.question}</p>
            <div className="mt-2.5 flex flex-col gap-1.5">
              <span className="inline-flex items-start gap-1.5 text-red-400">
                <Icon name="x-circle" size={13} className="mt-0.5 shrink-0" />
                <span>
                  <span className="font-bold">Votre réponse :</span>{' '}
                  {context.selected || 'aucune case cochée'}
                </span>
              </span>
              <span className="inline-flex items-start gap-1.5 text-emerald-400">
                <Icon name="check-circle" size={13} className="mt-0.5 shrink-0" />
                <span>
                  <span className="font-bold">Réponse correcte :</span>{' '}
                  {context.correct || 'non renseignée'}
                </span>
              </span>
            </div>
          </div>
        )}

        {/* Discussion */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
          {unavailable && (
            <div className="flex items-start gap-2 bg-slate-800/60 border border-slate-700 text-slate-300 text-xs rounded-xl px-3.5 py-3">
              <Icon name="info" size={15} className="mt-0.5" />
              <p>L'aide à la révision n'est pas encore activée sur cette plateforme.</p>
            </div>
          )}

          {pathway.highlighted && (
            <div className="bg-indigo-950/50 border border-indigo-800/60 rounded-xl px-3.5 py-3">
              <p className="text-[10px] font-black uppercase tracking-wider text-indigo-300 mb-1.5">
                {pathway.title}
              </p>
              <div className="space-y-1.5">
                {pathway.messages.map((message) => (
                  <p key={message} className="text-[11px] text-slate-300 leading-relaxed">{message}</p>
                ))}
              </div>
            </div>
          )}

          {history.length === 0 && !loading && !unavailable && (
            <div className="text-center py-8 space-y-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-600/10 border border-blue-600/30 text-blue-400 flex items-center justify-center">
                <Icon name="lightbulb" size={22} />
              </div>
              <p className="text-xs text-slate-400 max-w-[16rem] mx-auto leading-relaxed">
                {context?.kind === 'question'
                  ? 'Posez vos questions sur cette erreur, ou choisissez une suggestion pour démarrer.'
                  : 'Posez jusqu\'à 5 questions par jour sur n\'importe quelle matière scolaire, avec des exemples et des explications détaillées.'}
              </p>
              <div className="flex flex-col gap-2 items-center">
                {quickPrompts.map((p) => (
                  <button
                    key={p}
                    onClick={() => send(p)}
                    disabled={blocked}
                    className="text-xs text-slate-300 bg-slate-800/70 hover:bg-blue-600 hover:text-white border border-slate-700 hover:border-blue-600 rounded-xl px-3.5 py-2 transition text-left max-w-[17rem] disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {history.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white rounded-br-sm whitespace-pre-wrap'
                    : 'bg-slate-800 text-slate-200 border border-slate-700 rounded-bl-sm'
                }`}
              >
                {m.role === 'assistant' ? <AiMarkdown content={m.content} /> : m.content}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-slate-800 border border-slate-700 rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          )}

          {quotaReached && !unavailable && (
            <div className="flex items-start gap-2 bg-indigo-950/50 border border-indigo-800 text-indigo-300 text-xs rounded-xl px-3.5 py-3">
              <Icon name="info" size={15} className="mt-0.5" />
              <p>
                Limite atteinte : {limit} questions maximum pour {quotaLabel} sur 24 h.
                {resetLabel
                  ? ` Vous pourrez à nouveau poser une question à partir du ${resetLabel}.`
                  : ' Continuez à relire la correction en attendant la réinitialisation.'}
              </p>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 bg-red-950/60 border border-red-800 text-red-300 text-xs rounded-xl px-3.5 py-3">
              <Icon name="alert" size={15} className="mt-0.5" />
              <div className="flex-1">
                <p>{error}</p>
                <div className="mt-2 flex items-center gap-3 flex-wrap">
                  {lastAttempt && !blocked && (
                    <button
                      onClick={retry}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 bg-red-900/50 hover:bg-red-800 border border-red-700 text-red-100 text-[11px] font-black px-3 py-1.5 rounded-lg transition disabled:opacity-50"
                    >
                      <Icon name="refresh" size={12} />
                      Réessayer
                    </button>
                  )}
                  <button
                    onClick={() => setError(null)}
                    className="text-[11px] font-semibold underline underline-offset-2 hover:text-red-200"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Saisie */}
        <div className="border-t border-slate-800 bg-slate-900 p-3.5">
          <form
            onSubmit={(e) => { e.preventDefault(); send(); }}
            className="flex items-center gap-2 bg-slate-950 border border-slate-800 focus-within:border-blue-600 rounded-xl px-3 py-2 transition"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={blocked ? 'Limite atteinte pour ce contexte' : 'Posez votre question au tuteur…'}
              disabled={loading || blocked}
              className="flex-1 bg-transparent text-xs text-slate-200 placeholder:text-slate-500 outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || blocked || !input.trim()}
              aria-label="Envoyer"
              className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center transition hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Icon name="send" size={15} />
            </button>
          </form>
          <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500">
            <Icon name="info" size={11} />
            {unavailable
              ? 'Assistant pédagogique QCM App · bientôt disponible'
              : remaining === 0 && resetLabel
                ? `Quota épuisé pour ${quotaLabel} · réinitialisation le ${resetLabel}`
                : `${remaining ?? limit} question(s) restante(s) pour ${quotaLabel} · assistant QCM App`}
          </p>
        </div>
      </aside>
    </div>
  );
}
