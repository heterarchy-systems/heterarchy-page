import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { TW_BTN_SECONDARY } from '../../styles/twTokens';
import { RefreshIcon } from '../icons/MonolineIcons';
import type { BoardFreshnessView, SituationBoardViewMode } from './situationBoardModel';

export interface SituationBoardHeaderProps {
  readonly projectName: string;
  readonly organizationName: string | null;
  readonly freshness: BoardFreshnessView;
  readonly viewMode: SituationBoardViewMode;
  readonly onChangeViewMode: (mode: SituationBoardViewMode) => void;
  readonly isRefreshing: boolean;
  readonly canRefresh: boolean;
  readonly embedded?: boolean | undefined;
  readonly onRefresh: () => void;
}

const VIEW_MODES: readonly {
  readonly id: SituationBoardViewMode;
  readonly labelKey:
    | 'situationBoard.viewMode.status'
    | 'situationBoard.viewMode.team'
    | 'situationBoard.viewMode.kind';
}[] = [
  { id: 'status', labelKey: 'situationBoard.viewMode.status' },
  { id: 'team', labelKey: 'situationBoard.viewMode.team' },
  { id: 'kind', labelKey: 'situationBoard.viewMode.kind' },
];

function freshnessDotClass(kind: BoardFreshnessView['kind']): string {
  if (kind === 'offline') return 'bg-[var(--muted-foreground)] opacity-50';
  if (kind === 'reconnecting') return 'bg-[var(--muted-foreground)] animate-pulse';
  if (kind === 'live') return 'bg-[var(--foreground)]';
  return 'bg-[var(--muted-foreground)]';
}

export function SituationBoardHeader(props: SituationBoardHeaderProps): ReactElement {
  const { t } = useTranslation();
  const subtitle =
    props.organizationName !== null
      ? t('situationBoard.subtitleWithOrg', {
          project: props.projectName,
          organization: props.organizationName,
        })
      : t('situationBoard.subtitle', { project: props.projectName });

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 pb-1">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {props.embedded === true ? (
            <h2 className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
              {t('home.dashboard.situationTitle')}
            </h2>
          ) : (
            <h1 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
              {t('situationBoard.title')}
            </h1>
          )}
          <span
            data-testid="board-freshness-badge"
            data-freshness={props.freshness.kind}
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-[var(--card-border)] bg-[var(--secondary)] font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${freshnessDotClass(props.freshness.kind)}`}
              aria-hidden="true"
            />
            <span>{props.freshness.label}</span>
          </span>
        </div>
        <p className="text-xs text-[var(--muted-foreground)] truncate">{subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label={t('situationBoard.viewMode.aria')}
          data-testid="board-view-mode-switch"
          className="inline-flex items-center p-0.5 rounded-xl border border-[var(--card-border)] bg-[var(--secondary)]"
        >
          {VIEW_MODES.map((mode) => {
            const active = props.viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                data-testid={`board-mode-${mode.id}`}
                aria-pressed={active}
                onClick={() => {
                  props.onChangeViewMode(mode.id);
                }}
                className={
                  active
                    ? 'px-2.5 py-1 rounded-lg bg-[var(--card)] text-xs font-medium text-[var(--foreground)] shadow-xs transition-colors duration-150'
                    : 'px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors duration-150'
                }
              >
                {t(mode.labelKey)}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="board-refresh-button"
          disabled={!props.canRefresh}
          onClick={props.onRefresh}
          className={TW_BTN_SECONDARY}
        >
          <RefreshIcon className={`w-3.5 h-3.5 ${props.isRefreshing ? 'animate-spin' : ''}`} />
          <span>{props.isRefreshing ? t('situationBoard.refreshing') : t('situationBoard.refresh')}</span>
        </button>
      </div>
    </header>
  );
}
