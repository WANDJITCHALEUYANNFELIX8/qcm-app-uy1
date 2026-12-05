import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, getSession } from '../services/api';
import usePageTitle from '../hooks/usePageTitle';
import { pathwayFor } from '../utils/studentProfile.js';
import Icon from './ui/icons.jsx';
import AiMarkdown from './ai/AiMarkdown.jsx';
import Reveal from './ui/Reveal.jsx';

const MAX_FILE_MB = 25;

const TYPE_STYLES = {
  qcm: 'bg-blue-600/15 text-blue-300 border-blue-600/30',
  qro: 'bg-purple-600/15 text-purple-300 border-purple-600/30',
  calcul: 'bg-emerald-600/15 text-emerald-300 border-emerald-600/30',
  vrai_faux: 'bg-amber-600/15 text-amber-300 border-amber-600/30',
  mixte: 'bg-indigo-600/15 text-indigo-300 border-indigo-600/30',
  epreuve: 'bg-amber-600/15 text-amber-300 border-amber-600/30',
  autre: 'bg-slate-600/15 text-slate-300 border-slate-600/30'
};

const TYPE_SHORT = {
  qcm: 'QCM',
  qro: 'QRO',
  calcul: 'Calcul',
  vrai_faux: 'Vrai / Faux',
  mixte: 'Mixte',
  epreuve: 'Épreuve type',
  autre: 'Exercice'
};

const DIFFICULTY_STYLES = {
  facile: 'text-emerald-300 bg-emerald-600/15 border-emerald-600/30',
  moyenne: 'text-amber-300 bg-amber-600/15 border-amber-600/30',
  difficile: 'text-red-300 bg-red-600/15 border-red-600/30'
};

function humanSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`;
}

function typeBadge(type) {
  return TYPE_STYLES[type] || TYPE_STYLES.autre;
}

function RichText({ content, className = '' }) {
  if (!content) return null;
  return (
    <div className={`text-sm text-slate-100 leading-relaxed [&_.ai-markdown]:text-inherit [&_.ai-markdown_p]:my-1 [&_.ai-markdown_ul]:my-1 [&_.ai-markdown_ol]:my-1 [&_.katex]:text-inherit ${className}`}>
      <AiMarkdown content={String(content)} />
    </div>
  );
}

function ExerciseCard({ exercise, index, open, onToggle }) {
  const type = exercise.type || 'autre';
  const hasOptions = Array.isArray(exercise.options) && exercise.options.length > 0;

  return (
    <article className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${typeBadge(type)}`}>
            {TYPE_SHORT[type] || 'Exercice'}
          </span>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${DIFFICULTY_STYLES[exercise.difficulte] || DIFFICULTY_STYLES.moyenne}`}>
            {exercise.difficulte || 'moyenne'}
          </span>
        </div>
        <span className="text-[11px] font-black text-slate-500">#{index + 1}</span>
      </div>

      <div className="mt-3">
        <RichText content={exercise.enonce} className="font-semibold" />
      </div>

      {hasOptions && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          {exercise.options.map((option) => {
            const isCorrect = open && String(option.label).toUpperCase() === String(exercise.reponse).trim().toUpperCase();
            return (
              <div
                key={option.label}
                className={`text-xs p-2.5 rounded-xl border leading-relaxed ${
                  isCorrect
                    ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200 font-bold'
                    : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                <strong className="mr-1">{option.label}.</strong>
                <span className="inline [&_.ai-markdown]:inline [&_.ai-markdown_p]:inline [&_.ai-markdown_p]:m-0">
                  <AiMarkdown content={String(option.text || '')} />
                </span>
                {isCorrect && (
                  <span className="ml-1.5 inline-flex items-center gap-1 text-[10px] font-black uppercase">
                    <Icon name="check" size={10} strokeWidth={3} />
                    Juste
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={onToggle}
        className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-300 hover:text-white bg-blue-950/60 hover:bg-blue-900 border border-blue-800 hover:border-blue-700 px-3 py-1.5 rounded-lg transition"
      >
        <Icon name={open ? 'eye-off' : 'eye'} size={12} />
        {open ? 'Masquer la correction' : 'Afficher la correction'}
      </button>

      {open && (
        <div className="mt-3 space-y-2.5">
          {exercise.reponse && (
            <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl px-3.5 py-3">
              <p className="text-[9px] font-black uppercase tracking-wider text-emerald-300 mb-1 flex items-center gap-1.5">
                <Icon name="check-circle" size={11} />
                Réponse
              </p>
              <RichText content={exercise.reponse} />
            </div>
          )}

          {Array.isArray(exercise.etapes) && exercise.etapes.length > 0 && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-3">
              <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
                <Icon name="list" size={11} />
                Étapes
              </p>
              <ol className="list-decimal list-inside space-y-1.5">
                {exercise.etapes.map((step, i) => (
                  <li key={i} className="text-xs text-slate-300 leading-relaxed">
                    <span className="inline [&_.ai-markdown]:inline [&_.ai-markdown_p]:inline [&_.ai-markdown_p]:m-0"><AiMarkdown content={String(step)} /></span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {exercise.explication && (
            <div className="bg-indigo-950/40 border border-indigo-800/60 rounded-xl px-3.5 py-3">
              <p className="text-[9px] font-black uppercase tracking-wider text-indigo-300 mb-1 flex items-center gap-1.5">
                <Icon name="lightbulb" size={11} />
                Explication
              </p>
              <RichText content={exercise.explication} className="text-slate-200" />
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/**
 * Générateur d'exercices de Mathématiques (L1 → M1).
 *
 * L'étudiant dépose ses propres cours, choisit un format et laisse l'IA
 * produire des exercices corrigés. Toutes les données sont filtrées par le
 * serveur sur l'identité de l'étudiant : aucun document d'un autre compte
 * n'est accessible.
 */
export default function ExerciseGenerator() {
  usePageTitle("Générateur d'exercices");

  const [user] = useState(() => getSession());
  const [access, setAccess] = useState(null);
  const [loadingAccess, setLoadingAccess] = useState(true);

  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);
  const printRef = useRef(null);

  const [searchParams] = useSearchParams();
  const [prompt, setPrompt] = useState(() => {
    const ue = (searchParams.get('ue') || '').trim();
    const focus = (searchParams.get('focus') || '').trim();
    if (!ue && !focus) return '';
    return [ue && `Réviser l'UE ${ue}`, focus && `en insistant sur : ${focus}`].filter(Boolean).join(' — ');
  });
  const [type, setType] = useState('mixte');
  const [count, setCount] = useState(5);
  const [difficulte, setDifficulte] = useState('moyenne');
  const [generating, setGenerating] = useState(false);
  const [generationJob, setGenerationJob] = useState(null); // { id, status, error }
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [exercises, setExercises] = useState([]);
  const [generationId, setGenerationId] = useState(null);
  const [revisionPrompts, setRevisionPrompts] = useState([]);
  const [loadingPrompts, setLoadingPrompts] = useState(false);
  const [revisionError, setRevisionError] = useState('');
  const [documentQuota, setDocumentQuota] = useState(null);
  const [revealed, setRevealed] = useState({});
  const [history, setHistory] = useState([]);
  const [openHistory, setOpenHistory] = useState(null);

  const allowed = access?.allowed === true;
  const pathway = pathwayFor(user);
  const discipline = access?.discipline || user?.filiere || 'votre discipline';
  const examQuota = documentQuota || access?.documentQuota || null;
  // En physique et en L3+, les invites font partie du parcours ; une épreuve
  // type les propose aussi, quelle que soit la filière.
  const wantsRevisionPrompts = type === 'epreuve' || pathway.physics || pathway.l3plus;

  const loadDocuments = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const data = await api('/exercises/documents', { auth: 'student' });
      setDocuments(Array.isArray(data.documents) ? data.documents : []);
    } catch (err) {
      setError(err.message || 'Impossible de charger vos documents.');
    } finally {
      setLoadingDocs(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const data = await api('/exercises/history', { auth: 'student' });
      setHistory(Array.isArray(data.history) ? data.history : []);
    } catch {
      /* l'historique est un bonus : une erreur ne bloque pas la génération */
    }
  }, []);

  useEffect(() => {
    let active = true;
    api('/exercises/access', { auth: 'student' })
      .then((data) => {
        if (!active) return;
        setAccess(data);
        if (data?.documentQuota) setDocumentQuota(data.documentQuota);
        if (data?.allowed) {
          loadDocuments();
          loadHistory();
        }
      })
      .catch((err) => {
        if (active) setAccess({ allowed: false, reason: err.message || 'Accès impossible.' });
      })
      .finally(() => {
        if (active) setLoadingAccess(false);
      });
    return () => { active = false; };
  }, [loadDocuments, loadHistory]);

  const toggleDocument = (id) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((value) => value !== id);
      if (type === 'epreuve' && prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!file) {
      setError('Veuillez sélectionner un document.');
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Le fichier dépasse la limite de ${MAX_FILE_MB} Mo.`);
      return;
    }

    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const token = getSession()?.token;
      const res = await fetch('/api/exercises/documents', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Le dépôt a échoué.');

      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      const doc = data.document || {};
      setNotice(
        [
          `« ${doc.originalName || 'Document'} » lu avec succès`,
          doc.charCount ? `· ${doc.charCount.toLocaleString('fr-FR')} caractères extraits.` : '',
          doc.warning ? ` ${doc.warning}` : ''
        ].filter(Boolean).join(' ')
      );
      if (doc.id) {
        setSelectedIds((prev) => {
          const next = [...new Set([...prev, doc.id])];
          // Une épreuve type n'utilise que les deux derniers documents choisis.
          return type === 'epreuve' ? next.slice(-2) : next;
        });
      }
      await loadDocuments();
    } catch (err) {
      setError(err.message || 'Le dépôt a échoué.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (doc) => {
    if (!window.confirm(`Supprimer « ${doc.originalName} » ?`)) return;
    setError('');
    try {
      await api(`/exercises/documents/${doc.id}`, { method: 'DELETE', auth: 'student' });
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      setSelectedIds((prev) => prev.filter((id) => id !== doc.id));
      setNotice('Document supprimé.');
    } catch (err) {
      setError(err.message || 'Suppression impossible.');
    }
  };

  /** Ouvre le tuteur global avec une invite déjà écrite dans le champ. */
  const openTutorWith = useCallback((message) => {
    window.dispatchEvent(new CustomEvent('qcm:open-ai', { detail: { message } }));
  }, []);

  /** Charge les 10 invites et, si demandé, ouvre le tuteur avec la première. */
  const loadRevisionPrompts = useCallback(async (id, { openTutor = false } = {}) => {
    if (!id) return [];
    setLoadingPrompts(true);
    setRevisionError('');
    try {
      const data = await api('/exercises/revision-prompts', {
        method: 'POST',
        auth: 'student',
        body: { generationId: id }
      });
      const prompts = Array.isArray(data.prompts) ? data.prompts : [];
      setRevisionPrompts(prompts);
      if (openTutor && prompts.length) openTutorWith(prompts[0]);
      return prompts;
    } catch (err) {
      setRevisionError(
        err.message || 'Les invites de révision sont momentanément indisponibles. Revenez plus tard.'
      );
      return [];
    } finally {
      setLoadingPrompts(false);
    }
  }, [openTutorWith]);

  const applyGenerationResult = useCallback(async (item, { openTutor = false } = {}) => {
    const exercisesList = Array.isArray(item?.exercises) ? item.exercises : [];
    setExercises(exercisesList);
    setRevealed({});
    const createdId = Number(item?.id) || null;
    setGenerationId(createdId);
    setNotice(item?.title ? `${item.title} : ${exercisesList.length} exercice(s) prêts.` : `${exercisesList.length} exercice(s) généré(s) à partir de vos documents.`);
    await loadHistory();
    if (createdId && (openTutor || wantsRevisionPrompts)) {
      await loadRevisionPrompts(createdId, { openTutor });
    }
  }, [loadHistory, loadRevisionPrompts, wantsRevisionPrompts]);

  useEffect(() => {
    if (generationJob?.id) return;
    const pending = history.find((h) => h.status === 'pending' || h.status === 'running');
    if (pending) {
      queueMicrotask(() => {
        setGenerating(true);
        setGenerationJob({ id: pending.id, status: pending.status, error: '' });
      });
    }
  }, [history, generationJob?.id]);

  useEffect(() => {
    if (!generationJob?.id || !['pending', 'running'].includes(generationJob.status)) return undefined;
    let active = true;
    const poll = async () => {
      try {
        const data = await api(`/exercises/history/${generationJob.id}`, { auth: 'student' });
        const item = data?.item;
        if (!active || !item) return;
        if (item.status === 'done') {
          setGenerationJob(null);
          setGenerating(false);
          await applyGenerationResult(item, { openTutor: wantsRevisionPrompts });
        } else if (item.status === 'error') {
          setGenerationJob(null);
          setGenerating(false);
          setError(item.error || 'La génération a échoué.');
          await loadHistory();
        } else {
          setGenerationJob({ id: item.id, status: item.status, error: '' });
        }
      } catch (err) {
        if (active) {
          setGenerationJob(null);
          setGenerating(false);
          setError(err.message || 'Impossible de suivre la génération.');
        }
      }
    };
    poll();
    const timer = setInterval(poll, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [generationJob?.id, generationJob?.status, applyGenerationResult, loadHistory, wantsRevisionPrompts]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setRevisionError('');
    setRevisionPrompts([]);
    setGenerationId(null);
    setGenerationJob(null);
    if (documents.length === 0) {
      setError('Déposez d’abord au moins un document de cours.');
      return;
    }

    setGenerating(true);
    try {
      const data = await api('/exercises/generate', {
        method: 'POST',
        auth: 'student',
        body: {
          documentIds: selectedIds,
          prompt: prompt.trim(),
          type,
          count,
          difficulte
        }
      });
      if (data?.documentQuota) setDocumentQuota(data.documentQuota);

      // Compat: ancienne API synchrone
      if (Array.isArray(data?.exercises)) {
        await applyGenerationResult(data, { openTutor: wantsRevisionPrompts });
        setGenerating(false);
        return;
      }

      if (data?.id && (data.status === 'pending' || data.status === 'running')) {
        setNotice('Analyse des documents en cours. QCM App prépare votre document en arrière-plan…');
        setGenerationJob({ id: Number(data.id), status: data.status, error: '' });
        return; // polling prendra le relais
      }

      throw new Error(data?.error || 'Réponse de génération inattendue.');
    } catch (err) {
      setError(err.message || 'La génération a échoué.');
      setGenerating(false);
    }
  };

  const downloadPdf = async () => {
    const node = printRef.current;
    if (!node) return;
    setNotice('Préparation du PDF en cours…');
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf')
      ]);
      const canvas = await html2canvas(node, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#0f172a',
        windowWidth: node.scrollWidth,
      });
      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 10;
      const usableW = pageW - margin * 2;
      const imgH = (canvas.height * usableW) / canvas.width;
      let y = margin;
      let remaining = imgH;
      // First page
      pdf.addImage(imgData, 'JPEG', margin, y, usableW, imgH, undefined, 'FAST');
      remaining -= (pageH - margin * 2);
      while (remaining > 0) {
        y -= (pageH - margin * 2);
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', margin, y, usableW, imgH, undefined, 'FAST');
        remaining -= (pageH - margin * 2);
      }
      // Branding footer on each page
      const total = pdf.getNumberOfPages();
      for (let i = 1; i <= total; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setTextColor(100);
        pdf.text(`QCM App • ${window.location.origin} • Document généré par QCM App`, margin, pageH - 5);
        pdf.text(`${i}/${total}`, pageW - margin - 10, pageH - 5);
      }
      const name = `exercices-qcm-app-${new Date().toISOString().slice(0,10)}.pdf`;
      pdf.save(name);
      setNotice('PDF téléchargé.');
    } catch (err) {
      console.warn('[exercises] Export PDF impossible :', err);
      setError('Export PDF impossible. Utilisez Imprimer / PDF.');
    }
  };

  const toggleReveal = (key) => {
    setRevealed((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDeleteHistory = async (entry) => {
    if (!window.confirm('Supprimer cette génération de votre historique ?')) return;
    try {
      await api(`/exercises/history/${entry.id}`, { method: 'DELETE', auth: 'student' });
      setHistory((prev) => prev.filter((item) => item.id !== entry.id));
      if (openHistory === entry.id) setOpenHistory(null);
    } catch (err) {
      setError(err.message || 'Suppression impossible.');
    }
  };

  if (loadingAccess) {
    return (
      <div className="flex-1 bg-slate-950 py-16 px-4">
        <div className="max-w-2xl mx-auto text-center text-slate-400 text-sm">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          Vérification de votre accès…
        </div>
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="flex-1 bg-slate-950 py-12 px-4">
        <div className="max-w-xl mx-auto bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center mx-auto mb-4">
            <Icon name="lock" size={24} />
          </div>
          <h1 className="text-xl font-black text-white">Générateur d'exercices</h1>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            {access?.reason || "Cette fonctionnalité n'est pas disponible pour votre parcours."}
          </p>
          <p className="text-xs text-slate-500 mt-3">
            Elle est ouverte aux étudiants de <strong className="text-slate-300">Mathématiques</strong> et de
            <strong className="text-slate-300"> Physique</strong> de L1 à M2, et à <strong className="text-slate-300">toutes les filières à partir de la L3</strong>,
            à partir de leurs propres documents de cours.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition"
          >
            <Icon name="arrow-left" size={14} />
            Retour à mon espace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-slate-950 py-8 px-4 pb-28 md:pb-12">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        {/* En-tête */}
        <Reveal variant="fade-down" className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300 text-xs font-bold transition mb-2"
            >
              <Icon name="arrow-left" size={14} />
              Retour à mon espace
            </Link>
            <h1 className="text-2xl font-black text-white flex items-center gap-2">
              <Icon name="sparkles" size={22} className="text-blue-400" />
              Générateur d'épreuves et d'exercices
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              {discipline} · {user?.niveau || access?.niveau}
              <span className="ml-1 text-slate-500">
                — l'IA compose une épreuve type corrigée ou des exercices à partir de vos documents.
              </span>
            </p>
          </div>
          <span className="self-start bg-slate-900 border border-slate-800 text-slate-300 text-[11px] font-bold px-3 py-1.5 rounded-full">
            {documents.length} document(s)
          </span>
        </Reveal>

        {(error || notice || revisionError) && (
          <div
            className={`text-xs rounded-2xl p-3.5 border ${
              error || revisionError
                ? 'bg-red-950/50 border-red-800 text-red-300'
                : 'bg-emerald-950/50 border-emerald-800 text-emerald-300'
            }`}
          >
            {error || revisionError || notice}
          </div>
        )}

        <div className="grid lg:grid-cols-5 gap-5 items-start">
          {/* Documents */}
          <Reveal as="section" variant="fade-right" className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Icon name="document" size={16} className="text-blue-400" />
              <h2 className="text-sm font-black text-white">Mes documents</h2>
            </div>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
              PDF, Word, PowerPoint, Excel, OpenDocument, texte… 25 Mo max.
              Vous seul avez accès à ces fichiers.
            </p>

            <form onSubmit={handleUpload} className="mt-4 space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.ods,.odp,.rtf,.txt,.md,.markdown,.csv,.json,.xml,.html,.htm,.epub,.zip"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-400 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:bg-slate-800 file:text-slate-200 file:text-xs file:font-bold hover:file:bg-slate-700 file:cursor-pointer"
              />
              <button
                type="submit"
                disabled={uploading || !file}
                className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black py-2.5 rounded-xl transition"
              >
                <Icon name="upload" size={14} />
                {uploading ? 'Extraction du texte…' : 'Déposer le document'}
              </button>
            </form>

            <div className="mt-4 space-y-2 max-h-72 overflow-y-auto pr-1">
              {loadingDocs ? (
                <p className="text-xs text-slate-500 text-center py-6 animate-pulse">Chargement…</p>
              ) : documents.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6 border border-dashed border-slate-800 rounded-xl">
                  Aucun document pour le moment.
                </p>
              ) : (
                documents.map((doc) => {
                  const checked = selectedIds.includes(doc.id);
                  return (
                    <div
                      key={doc.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition ${
                        checked
                          ? 'bg-blue-950/40 border-blue-700/60'
                          : 'bg-slate-950 border-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDocument(doc.id)}
                        className="mt-1 accent-blue-500"
                        aria-label={`Utiliser ${doc.originalName}`}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-200 truncate">{doc.originalName}</p>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {humanSize(doc.size)} · {Number(doc.charCount || 0).toLocaleString('fr-FR')} car.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteDocument(doc)}
                        aria-label={`Supprimer ${doc.originalName}`}
                        className="shrink-0 w-7 h-7 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-950/50 flex items-center justify-center transition"
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <p className="text-[10px] text-slate-500 mt-2">
              {type === 'epreuve' ? (
                <>
                  <strong className="text-amber-300">Épreuve type :</strong> 2 documents maximum par jour
                  {examQuota
                    ? ` (${examQuota.used}/${examQuota.limit} utilisés aujourd'hui, ${examQuota.remaining} restant(s)).`
                    : '.'}
                </>
              ) : (
                'Sans sélection, les 5 documents les plus récents sont utilisés.'
              )}
            </p>
          </Reveal>

          {/* Paramètres + résultat */}
          <Reveal as="section" variant="fade-left" delay={80} className="lg:col-span-3 space-y-5">
            <form onSubmit={handleGenerate} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Icon name="sparkles" size={16} className="text-blue-400" />
                <h2 className="text-sm font-black text-white">{type === 'epreuve' ? 'Générer une épreuve type corrigée' : 'Générer des exercices'}</h2>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="text-[11px] font-bold text-slate-400">
                  Type
                  <select
                    value={type}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setType(nextType);
                      // Garde la sélection cohérente avec la limite serveur.
                      if (nextType === 'epreuve') setSelectedIds((prev) => prev.slice(0, 2));
                    }}
                    className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-blue-600"
                  >
                    {(access?.types || []).map((item) => (
                      <option key={item.value} value={item.value}>{item.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-[11px] font-bold text-slate-400">
                  Difficulté
                  <select
                    value={difficulte}
                    onChange={(e) => setDifficulte(e.target.value)}
                    className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-blue-600"
                  >
                    <option value="facile">Facile</option>
                    <option value="moyenne">Moyenne</option>
                    <option value="difficile">Difficile</option>
                  </select>
                </label>
              </div>

              <label className="block text-[11px] font-bold text-slate-400">
                Nombre d'exercices
                <input
                  type="number"
                  min="1"
                  max="12"
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                  className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-blue-600"
                />
              </label>

              <label className="block text-[11px] font-bold text-slate-400">
                Consignes (chapitre, notion, format…)
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  maxLength={4000}
                  placeholder={type === 'epreuve'
                    ? `Ex. : une épreuve de ${discipline} sur le chapitre 3, avec un corrigé détaillé.`
                    : `Ex. : exercices de ${discipline} sur les intégrales du chapitre 3, avec un niveau proche des partiels.`}
                  className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-xs text-slate-200 placeholder:text-slate-600 outline-none focus:border-blue-600 resize-none"
                />
              </label>

              <button
                type="submit"
                disabled={generating}
                className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black py-3 rounded-xl transition shadow-md shadow-indigo-600/25"
              >
                <Icon name={generating ? 'refresh' : 'sparkles'} size={15} />
                {generating
                  ? 'Génération en cours…'
                  : (type === 'epreuve' ? 'Générer l’épreuve type' : 'Générer les exercices')}
              </button>
            </form>

            {generating && (
              <div className="bg-slate-900 border border-indigo-800/50 rounded-2xl p-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black text-white">Génération en arrière-plan</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {generationJob?.status === 'running'
                        ? 'L’IA a analysé vos documents. QCM App structure et met en forme le document…'
                        : 'Analyse de vos documents en cours. L’IA renvoie les données structurées, puis QCM App reconstruit le document.'}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                    {generationJob?.status === 'running' ? 'Mise en forme' : 'Analyse'}
                  </span>
                </div>
                <div className="mt-3 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className={`h-full bg-indigo-500 transition-all duration-700 ${generationJob?.status === 'running' ? 'w-4/5' : 'w-2/5'} animate-pulse`} />
                </div>
              </div>
            )}

            {exercises.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h2 className="text-sm font-black text-white">
                    {generationJob ? 'Document généré' : 'Exercices générés'} ({exercises.length})
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={downloadPdf}
                      className="text-[11px] font-bold text-white bg-blue-600 hover:bg-blue-500 px-3 py-1.5 rounded-lg transition"
                    >
                      Télécharger PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="text-[11px] font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-1.5 rounded-lg transition"
                    >
                      Imprimer
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevealed({})}
                      className="text-[11px] font-bold text-slate-400 hover:text-white transition"
                    >
                      Tout masquer
                    </button>
                  </div>
                </div>
                <div ref={printRef} className="space-y-3 bg-slate-950/30 rounded-2xl p-1">
                {exercises.map((exercise, index) => (
                  <ExerciseCard
                    key={index}
                    exercise={exercise}
                    index={index}
                    open={!!revealed[`gen:${index}`]}
                    onToggle={() => toggleReveal(`gen:${index}`)}
                  />
                ))}
                </div>
              </div>
            )}
          </Reveal>
        </div>

        {/* Dix invites de révision sur le sujet généré */}
        {generationId && (
          <Reveal as="section" variant="fade-up" delay={60} className="bg-slate-900 border border-indigo-800/50 rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <Icon name="lightbulb" size={16} className="text-indigo-400" />
                  <h2 className="text-sm font-black text-white">10 invites de révision sur votre sujet</h2>
                </div>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                  Cliquez sur une invite : elle est écrite dans le Tuteur IA, prête à être envoyée.
                  Elles sont conservées avec votre génération.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => loadRevisionPrompts(generationId)}
                  disabled={loadingPrompts}
                  className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 rounded-xl transition disabled:opacity-50"
                >
                  <Icon name="refresh" size={12} />
                  {loadingPrompts ? 'Génération…' : 'Actualiser les invites'}
                </button>
                {revisionPrompts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openTutorWith(revisionPrompts[0])}
                    className="inline-flex items-center gap-1.5 text-[11px] font-black text-white bg-blue-600 hover:bg-blue-500 px-3 py-2 rounded-xl transition"
                  >
                    <Icon name="sparkles" size={12} />
                    Ouvrir dans le Tuteur IA
                  </button>
                )}
              </div>
            </div>

            {loadingPrompts ? (
              <div className="py-8 text-center text-xs text-slate-400">
                <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                Le Tuteur IA prépare vos invites…
              </div>
            ) : revisionPrompts.length === 0 ? (
              <button
                type="button"
                onClick={() => loadRevisionPrompts(generationId)}
                className="mt-4 w-full text-xs font-bold text-indigo-300 hover:text-white border border-dashed border-indigo-800 rounded-xl py-4 transition"
              >
                Générer les 10 invites de révision
              </button>
            ) : (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {revisionPrompts.map((prompt, index) => (
                  <button
                    key={`${index}-${prompt}`}
                    type="button"
                    onClick={() => openTutorWith(prompt)}
                    className="w-full text-left flex items-start gap-2.5 bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-indigo-700 rounded-xl px-3 py-2.5 transition"
                  >
                    <span className="shrink-0 w-6 h-6 rounded-lg bg-indigo-600/20 text-indigo-300 flex items-center justify-center text-[10px] font-black">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="flex-1 text-xs text-slate-200 leading-relaxed">{prompt}</span>
                    <Icon name="arrow-right" size={12} className="text-slate-500 mt-1 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </Reveal>
        )}

        {/* Historique */}
        {history.length > 0 && (
          <Reveal as="section" variant="scale" delay={100} className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center gap-2">
              <Icon name="clock" size={16} className="text-blue-400" />
              <h2 className="text-sm font-black text-white">Mes générations récentes</h2>
            </div>
            <div className="mt-3 space-y-2">
              {history.map((entry) => {
                const isOpen = openHistory === entry.id;
                return (
                  <div key={entry.id} className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between gap-3 p-3">
                      <button
                        type="button"
                        onClick={() => setOpenHistory(isOpen ? null : entry.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-xs font-bold text-slate-200 truncate flex items-center gap-2">
                          <span className="truncate">{entry.title || TYPE_SHORT[entry.type] || 'Exercices'} · {entry.exercises.length} exercice(s)</span>
                          {entry.status === 'pending' || entry.status === 'running' ? (
                            <span className="shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">En cours</span>
                          ) : entry.status === 'error' ? (
                            <span className="shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30">Erreur</span>
                          ) : null}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                          {new Date(entry.createdAt).toLocaleString('fr-FR')}
                          {entry.prompt ? ` · ${entry.prompt}` : ''}
                        </p>
                        {entry.status === 'error' && entry.error ? (
                          <p className="text-[10px] text-red-400 mt-0.5 truncate">{entry.error}</p>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteHistory(entry)}
                        aria-label="Supprimer cette génération"
                        className="shrink-0 w-7 h-7 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-950/50 flex items-center justify-center transition"
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                    {isOpen && (
                      <div className="p-3 pt-0 space-y-2.5">
                        {entry.exercises.map((exercise, index) => (
                          <ExerciseCard
                            key={index}
                            exercise={exercise}
                            index={index}
                            open={!!revealed[`h${entry.id}:${index}`]}
                            onToggle={() => toggleReveal(`h${entry.id}:${index}`)}
                          />
                        ))}
                        {entry.revisionPrompts?.length > 0 && (
                          <div className="border-t border-slate-800 pt-3">
                            <p className="text-[10px] font-black uppercase tracking-wider text-indigo-300 mb-2">
                              Invites de révision ({entry.revisionPrompts.length})
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {entry.revisionPrompts.map((prompt, index) => (
                                <button
                                  key={`${entry.id}-${index}-${prompt}`}
                                  type="button"
                                  onClick={() => openTutorWith(prompt)}
                                  className="w-full text-left text-[11px] text-slate-300 hover:text-white bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-indigo-700 rounded-lg px-2.5 py-2 leading-relaxed transition"
                                >
                                  {index + 1}. {prompt}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Reveal>
        )}
      </div>
    </div>
  );
}
