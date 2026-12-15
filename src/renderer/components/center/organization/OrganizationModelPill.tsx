import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AntigravityBadgeIcon,
  ClaudeBadgeIcon,
  CodexBadgeIcon,
  TerminalIcon,
} from '../../icons/MonolineIcons';
import type { AgentEngineKind, ResolvedAgentModelBadge } from './organizationViewContracts';

export interface OrganizationModelPillProps {
  readonly badge: ResolvedAgentModelBadge;
  readonly className?: string | undefined;
  readonly testId?: string | undefined;
}

/** Monoline or official provider glyph for an agent execution engine. */
export function EngineGlyph({
  engine,
  className = 'w-3 h-3 shrink-0',
}: {
  readonly engine: AgentEngineKind;
  readonly className?: string | undefined;
}): ReactElement {
  switch (engine) {
    case 'claude':
      return <ClaudeBadgeIcon className={`${className} text-[var(--foreground)]`} />;
    case 'agy':
      return <AntigravityBadgeIcon className={className} />;
    case 'codex':
      return <CodexBadgeIcon className={`${className} text-[var(--foreground)]`} />;
    case 'unknown':
      return <TerminalIcon className={`${className} text-[var(--muted-foreground)]`} />;
  }
}

/** Compact model and reasoning-effect badge with engine glyph and optional runtime receipt dot. */
export function OrganizationModelPill({
  badge,
  className,
  testId,
}: OrganizationModelPillProps): ReactElement {
  const { t } = useTranslation();
  const hasModel = badge.modelId !== null;
  const label = hasModel ? badge.compactLabel : badge.engineLabel;
  const verifiedModel = badge.verifiedRuntimeModel?.trim() ?? '';
  const hasVerifiedReceipt = verifiedModel.length > 0;

  const titleText = hasVerifiedReceipt
    ? t('organization.model.verifiedReceipt', { model: verifiedModel })
    : hasModel
      ? badge.compactLabel
      : t('organization.model.unconfigured');

  const surfaceClass = hasModel
    ? 'border-[var(--card-border)] bg-[var(--background)] text-[var(--foreground)]'
    : 'border-[var(--card-border)] bg-[var(--sidebar)] text-[var(--muted-foreground)]';

  return (
    <span
      data-testid={testId}
      title={titleText}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border font-mono text-[11px] max-w-full ${surfaceClass} ${className ?? ''}`}
    >
      <EngineGlyph engine={badge.engine} />
      <span className="truncate">{label}</span>
      {hasVerifiedReceipt ? (
        <span
          className="w-1.5 h-1.5 rounded-full bg-[var(--success)] shrink-0"
          aria-hidden="true"
        />
      ) : null}
    </span>
  );
}
