import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { DagNodeView } from '../types/uiModels';
import type { EffectiveDagNodeStatus } from './DagStudioStageGraph';

interface DagNodeWaitingContextProps {
  readonly node: DagNodeView;
  readonly status: EffectiveDagNodeStatus;
  readonly nodeTitleById: ReadonlyMap<string, string>;
}

export function DagNodeWaitingContext({
  node,
  status,
  nodeTitleById,
}: DagNodeWaitingContextProps): ReactElement {
  const { t } = useTranslation();
  const blocked = node.lifecycle === 'blocked' || node.status === 'blocked';
  const waiting = status === 'pending';
  const reason = node.lifecycleReason?.trim() ?? '';
  const contextKey = blocked
    ? 'dag.nodeWorkspace.blockedContext'
    : waiting
      ? 'dag.nodeWorkspace.waitingContext'
      : 'dag.nodeWorkspace.dependencies';
  const missingReasonKey = blocked
    ? 'dag.nodeWorkspace.blockedReasonUnknown'
    : 'dag.nodeWorkspace.waitingReasonUnknown';
  const dependencies = node.waitingOn.map((id) => ({
    id,
    title: nodeTitleById.get(id) ?? id.slice(0, 8),
  }));

  return (
    <section className="space-y-1.5 py-3.5">
      <h3 className="text-[11px] font-semibold text-[var(--muted-foreground)]">{t(contextKey)}</h3>
      {reason.length > 0 ? (
        <p className="break-words text-xs leading-relaxed text-[var(--foreground)]">{reason}</p>
      ) : blocked || waiting ? (
        <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
          {t(missingReasonKey)}
        </p>
      ) : null}
      {dependencies.length > 0 ? (
        <ul className="space-y-1 text-xs leading-relaxed text-[var(--foreground)]">
          {dependencies.map(({ id, title }) => (
            <li key={id} className="break-words">
              <span className="text-[var(--muted-foreground)]">
                {t('dag.nodeWorkspace.waitingOnPrefix')}{' '}
              </span>
              {title}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
          {t('dag.nodeWorkspace.noDependencies')}
        </p>
      )}
    </section>
  );
}
