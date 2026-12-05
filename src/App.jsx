import { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import AdminPanel from './AdminPanel';
import QuizSession from './QuizSession';
import Login from './components/Login';
import Schedule from './components/Schedule';
import ReviewSession from './components/ReviewSession';
import StudentAuth from './components/StudentAuth';
import StudentDashboard from './components/StudentDashboard';
import StudentResources from './components/StudentResources';
import ExerciseGenerator from './components/ExerciseGenerator';
import Navbar from './components/layout/Navbar';
import Footer from './components/layout/Footer';
import ScrollToTop from './components/ScrollToTop';
import OfflineBanner from './components/ui/OfflineBanner';
import UpdateBanner from './components/ui/UpdateBanner';
import OfflineDataBanner from './components/ui/OfflineDataBanner';
import ScrollProgress from './components/ui/ScrollProgress.jsx';
import DownloadProgress from './components/ui/DownloadProgress.jsx';
import Home from './components/pages/Home';
import UeCatalog from './components/pages/UeCatalog';
import UeDetail from './components/pages/UeDetail';
import NotFound from './components/pages/NotFound';
import UiKit from './components/pages/UiKit.jsx';
import ContactPage from './components/pages/ContactPage';
import { getCurrentUser } from './services/authService';
import { initPushNotifications } from './services/pushNotifications';
import { ADMIN_LOGIN_PATH, ADMIN_PANEL_PATH } from './config';

// ── Guard Admin ───────────────────────────────────────────────────────
function RequireAdmin({ children }) {
  const ok = sessionStorage.getItem('adminAuth') === '1';
  return ok ? children : <Navigate to={ADMIN_LOGIN_PATH} replace />;
}

// ── Raccourci discret vers le portail admin (Ctrl + Shift + Alt + A) ──
function AdminShortcut() {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey && e.shiftKey && e.altKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        navigate(ADMIN_LOGIN_PATH);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);
  return null;
}

// ── Guard Étudiant ───────────────────────────────────────────────────
function RequireStudent({ children }) {
  const user = getCurrentUser();
  return user ? children : <Navigate to="/login" replace />;
}

// ── Pages réservées aux non-connectés (login / inscription) ───────────
function OnlyPublic({ children }) {
  const user = getCurrentUser();
  return user ? <Navigate to="/dashboard" replace /> : children;
}

// ── Layout standard : navbar partagée + contenu + footer ─────────────
function Layout({ children }) {
  const location = useLocation();
  return (
    <div className="min-h-screen flex flex-col bg-slate-950">
      <OfflineBanner />
      <OfflineDataBanner />
      <UpdateBanner />
      <ScrollProgress />
      <Navbar />
      <div key={location.pathname} className="page-enter flex-1 flex flex-col">
        {children}
      </div>
      <Footer />
    </div>
  );
}

// ── App ───────────────────────────────────────────────────────────────
export default function App() {
  useEffect(() => {
    initPushNotifications();
    const onAuth = () => initPushNotifications();
    window.addEventListener('qcm:auth-changed', onAuth);
    return () => window.removeEventListener('qcm:auth-changed', onAuth);
  }, []);

  return (
    <Router>
      <ScrollToTop />
      <AdminShortcut />
      <DownloadProgress />
      <Routes>
        {/* Accueil public (présentation, stats, prochaines évaluations) */}
        <Route path="/" element={<Layout><Home /></Layout>} />

        {/* Authentification Étudiant (API Node.js) */}
        <Route
          path="/login"
          element={<OnlyPublic><Layout><StudentAuth defaultTab="login" /></Layout></OnlyPublic>}
        />
        <Route
          path="/register"
          element={<OnlyPublic><Layout><StudentAuth defaultTab="register" /></Layout></OnlyPublic>}
        />
        <Route path="/forgot-password" element={<Layout><StudentAuth defaultTab="forgot" /></Layout>} />

        {/* Espace Étudiant (Tableau de bord protégé) */}
        <Route
          path="/dashboard"
          element={<RequireStudent><Layout><StudentDashboard /></Layout></RequireStudent>}
        />

        {/* Annuaire des UE : cours, QCM, rattrapages et copies regroupés */}
        <Route
          path="/ues"
          element={<RequireStudent><Layout><UeCatalog /></Layout></RequireStudent>}
        />
        <Route
          path="/ues/:code"
          element={<RequireStudent><Layout><UeDetail /></Layout></RequireStudent>}
        />

        {/* Ressources de cours partagées (étudiant connecté) */}
        <Route
          path="/resources"
          element={<RequireStudent><Layout><StudentResources /></Layout></RequireStudent>}
        />

        {/* Générateur d'exercices (Mathématiques/Physique L1 → M2, toutes filières dès L3, contrôlé serveur) */}
        <Route
          path="/exercises"
          element={<RequireStudent><Layout><ExerciseGenerator /></Layout></RequireStudent>}
        />

        {/* Emploi du temps public */}
        <Route path="/schedule" element={<Layout><Schedule /></Layout>} />

        {/* Contact administration (étudiant connecté) */}
        <Route
          path="/contact"
          element={<RequireStudent><Layout><ContactPage /></Layout></RequireStudent>}
        />

        {/* Sessions d'évaluation */}
        <Route path="/quiz/:quizId" element={<RequireStudent><QuizSession /></RequireStudent>} />
        <Route
          path="/review/:quizId"
          element={<RequireStudent><Layout><ReviewSession /></Layout></RequireStudent>}
        />

        {/* Révisions intelligentes (retirées de l'espace étudiant) */}

        {/* Espace Administrateur · portail discret, sans lien public */}
        <Route path={ADMIN_LOGIN_PATH} element={<Login />} />
        <Route path={ADMIN_PANEL_PATH} element={<RequireAdmin><AdminPanel /></RequireAdmin>} />

        {/* 404 · route inconnue */}
        {/* Aperçu interne du design system (tokens, typo, variantes) */}
        <Route path="/ui-kit" element={<Layout><UiKit /></Layout>} />
        <Route path="*" element={<Layout><NotFound /></Layout>} />
      </Routes>
    </Router>
  );
}
