import { useState } from 'react';
import usePageTitle from '../../hooks/usePageTitle';
import Icon from '../ui/icons.jsx';
import { Badge, Button, Card, Modal, Progress } from '../ui/Primitives.jsx';
import { Breadcrumbs, EmptyState, Skeleton } from '../ui/Feedback.jsx';
import { useToast } from '../ui/toast.js';

const SWATCHES = [
  { name: 'canvas', className: 'bg-canvas border border-line', text: 'text-ink' },
  { name: 'surface', className: 'bg-surface border border-line', text: 'text-ink' },
  { name: 'elevated', className: 'bg-elevated border border-line', text: 'text-ink' },
  { name: 'brand', className: 'bg-brand', text: 'text-white' },
  { name: 'ok', className: 'bg-ok', text: 'text-white' },
  { name: 'warn', className: 'bg-warn', text: 'text-white' },
  { name: 'danger', className: 'bg-danger', text: 'text-white' }
];

export default function UiKit() {
  usePageTitle('UI Kit');
  const showToast = useToast();
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <div className="flex-1 bg-canvas py-8 px-4">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <p className="text-label">Design system</p>
          <h1 className="mt-1 text-display font-black tracking-tight text-ink">UI Kit</h1>
          <p className="mt-1 max-w-2xl font-display text-sm text-ink-muted">
            Aperçu des tokens et variantes. Les teintes sont celles du projet : seuls les rôles, la typo et le rythme sont formalisés.
          </p>
          <div className="mt-3">
            <Breadcrumbs items={[{ label: 'UI Kit' }]} />
          </div>
        </header>

        <Card title="Fondations" description="Couleurs sémantiques et échelle typographique.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SWATCHES.map(swatch => (
              <div key={swatch.name} className={`flex h-16 items-end rounded-card p-2.5 ${swatch.className} ${swatch.text}`}>
                <span className="font-mono text-[11px] font-bold">{swatch.name}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 space-y-2 border-t border-line pt-4">
            <p className="text-2xs font-bold text-ink-muted">11 px · étiquette</p>
            <p className="text-xs font-bold text-ink-soft">12 px · légende</p>
            <p className="text-sm text-ink-soft">14 px · texte courant</p>
            <p className="text-base text-ink">16 px · corps · Inter</p>
            <p className="text-title font-black text-ink">Nunito · titre de carte</p>
            <p className="text-subtitle">Nunito · sous-titre</p>
            <p className="font-mono text-sm font-bold text-blue-300">128:45 · JetBrains Mono</p>
          </div>
        </Card>

        <Card title="Boutons" description="Variantes, tailles et états.">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button size="sm">Small</Button>
            <Button size="lg">Large</Button>
            <Button loading>Chargement</Button>
            <Button disabled>Disabled</Button>
            <Button onClick={() => setModalOpen(true)}>
              <Icon name="eye" size={14} />
              Ouvrir la modale
            </Button>
          </div>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Cartes & badges" description="Conteneurs et statuts.">
            <div className="flex flex-wrap gap-2">
              <Badge>Neutral</Badge>
              <Badge tone="brand">Brand</Badge>
              <Badge tone="ok">Ok</Badge>
              <Badge tone="warn">Warn</Badge>
              <Badge tone="danger">Danger</Badge>
            </div>
            <div className="panel-elevated mt-4 p-4">
              <p className="text-xs font-bold text-ink">Carte élevée</p>
              <p className="mt-1 text-xs text-ink-muted">Bordure 1 px, rayon 16 px, ombre douce.</p>
            </div>
          </Card>

          <Card title="Progression" description="Composant réutilisable.">
            <div className="space-y-4">
              <Progress label="Maîtrise UE" value={72} tone="ok" />
              <Progress label="À consolider" value={46} tone="warn" />
              <Progress label="Chargement_collection" value={8} />
            </div>
          </Card>
        </div>

        <Card title="États" description="Chargement, vide et notification.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-20" />
            </div>
            <EmptyState
              icon="sparkles"
              title="État vide"
              description="Icône, titre, description et action optionnelle."
            />
          </div>
          <div className="mt-4">
            <Button variant="secondary" onClick={() => showToast('Notification de démonstration.', 'success')}>
              Afficher un toast
            </Button>
          </div>
        </Card>

        <p className="pb-4 text-center text-[11px] text-ink-muted">
          Page d'aperçu interne · aucune donnée d'évaluation n'est modifiée ici.
        </p>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Modale douce"
        description="Bottom sheet sur mobile, panneau centré sur desktop."
        actions={<Button onClick={() => setModalOpen(false)}>Fermer</Button>}
      >
        Le fond s'estompe, la surface reste lisible et l'échap ferme la fenêtre.
      </Modal>
    </div>
  );
}
