import { memo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertIcon,
  CheckIcon,
  PlusIcon,
  SearchIcon,
} from '../icons/MonolineIcons';

export interface EmptyStarterCanvasProps {
  readonly activeWorkspaceName: string | null;
  readonly onPickStarterPrompt: (prompt: string) => void;
}

interface StarterCardDef {
  readonly id: string;
  readonly titleKey: 'starter.exploreTitle' | 'starter.buildTitle' | 'starter.reviewTitle' | 'starter.fixTitle';
  readonly promptKey:
    | 'starter.explorePrompt'
    | 'starter.buildPrompt'
    | 'starter.reviewPrompt'
    | 'starter.fixPrompt';
  readonly toneClass: string;
  readonly icon: (props: { readonly className?: string | undefined }) => ReactElement;
}

const STARTER_CARDS: readonly StarterCardDef[] = [
  {
    id: 'explore',
    titleKey: 'starter.exploreTitle',
    promptKey: 'starter.explorePrompt',
    toneClass: 'text-[var(--link)]',
    icon: SearchIcon,
  },
  {
    id: 'build',
    titleKey: 'starter.buildTitle',
    promptKey: 'starter.buildPrompt',
    toneClass: 'text-[var(--foreground)]',
    icon: PlusIcon,
  },
  {
    id: 'review',
    titleKey: 'starter.reviewTitle',
    promptKey: 'starter.reviewPrompt',
    toneClass: 'text-[var(--success)]',
    icon: CheckIcon,
  },
  {
    id: 'fix',
    titleKey: 'starter.fixTitle',
    promptKey: 'starter.fixPrompt',
    toneClass: 'text-[var(--warning)]',
    icon: AlertIcon,
  },
];

/** Center empty-state canvas matching Codex Desktop "What should we build?" layout. */
function EmptyStarterCanvasImpl({
  activeWorkspaceName,
  onPickStarterPrompt,
}: EmptyStarterCanvasProps): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('starter.aria')}
      className="flex-1 overflow-y-auto px-8 py-10 flex flex-col items-center justify-center"
    >
      <div className="max-w-4xl w-full space-y-8">
        <div className="space-y-1.5 text-center">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
            {t('starter.heading')}
          </h1>
          {activeWorkspaceName !== null ? (
            <p className="text-sm text-[var(--muted-foreground)]">
              {activeWorkspaceName}
            </p>
          ) : (
            <p className="text-xs text-[var(--muted-foreground)]">
              {t('starter.noWorkspace')}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {STARTER_CARDS.map((card) => {
            const IconComponent = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  onPickStarterPrompt(t(card.promptKey));
                }}
                className="flex min-h-28 cursor-pointer flex-col items-start justify-start gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 text-left transition-colors duration-150 hover:border-[var(--border)] hover:bg-[var(--sidebar)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--link)]"
              >
                <div
                  className={`flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--secondary)] ${card.toneClass}`}
                >
                  <IconComponent className="size-4" />
                </div>
                <div className="text-sm font-medium leading-snug text-[var(--foreground)]">
                  {t(card.titleKey)}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export const EmptyStarterCanvas = memo(EmptyStarterCanvasImpl);
