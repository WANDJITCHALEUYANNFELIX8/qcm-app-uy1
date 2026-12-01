import { Link } from 'react-router-dom';
import { getCurrentUser } from '../../services/authService';
import BrandLogo from '../ui/BrandLogo.jsx';
import DonationButton from '../DonationButton.jsx';

/**
 * Pied de page partagé : identité, navigation rapide et informations
 * institutionnelles. Aucun lien vers le portail administrateur n'est exposé.
 */
export default function Footer() {
  const user = getCurrentUser();
  const year = new Date().getFullYear();

  return (
    <footer className="bg-slate-950 border-t border-slate-800 text-slate-400">
      <div className="max-w-6xl mx-auto px-4 py-10 grid grid-cols-1 sm:grid-cols-3 gap-8">
        {/* ── Marque ── */}
        <div>
          <div className="flex items-center gap-2.5 mb-3">
            <BrandLogo size={36} alt="Logo officiel QCM App" />
            <span className="font-black text-white text-sm">QCM App</span>
          </div>
          <p className="text-xs leading-relaxed">
            Plateforme d'évaluation en ligne par QCM :
            épreuves chronométrées, rattrapages garantis et suivi de vos résultats.
          </p>
        </div>

        {/* ── Navigation ── */}
        <nav aria-label="Navigation pied de page">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3">Navigation</h3>
          <ul className="space-y-2 text-xs font-bold">
            <li><Link to="/" className="hover:text-white transition">Accueil QCM App</Link></li>
            <li><Link to="/schedule" className="hover:text-white transition">Emploi du temps public</Link></li>
            {user ? (
              <>
                <li><Link to="/dashboard" className="hover:text-white transition">Mon espace étudiant</Link></li>
                <li><Link to="/contact" className="hover:text-white transition">Contacter l’administration</Link></li>
              </>
            ) : (
              <>
                <li><Link to="/login" className="hover:text-white transition">Connexion au compte</Link></li>
                <li><Link to="/register" className="hover:text-white transition">Créer un compte</Link></li>
              </>
            )}
          </ul>
        </nav>

        {/* ── Informations ── */}
        <div>
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-3">Informations</h3>
          <ul className="space-y-2 text-xs">
            <li>QCM App</li>
            <li>Évaluation en ligne · Année académique 2025-2026</li>
            <li>
              <a
                href="https://whatsapp.com/channel/0029Vb96OnjLCoXA4RDPES2n"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-bold text-emerald-400 hover:text-emerald-300 transition"
              >
                Rejoindre la chaîne WhatsApp
              </a>
            </li>
            <li className="pt-2">
              <DonationButton />
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-slate-800/70 py-4 text-center text-[11px] text-slate-500">
        © {year} QCM App. Tous droits réservés.
      </div>
    </footer>
  );
}
