import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { WaveRoleKind } from '../waveDagProjection';
import { ROLE_TAXONOMY_META, SIX_ROLE_ORDER } from './dagRoleMeta';

export function DagRoleIcon({
  role,
  className = 'size-3.5 shrink-0',
}: {
  readonly role: WaveRoleKind;
  readonly className?: string;
}): ReactElement {
  const sharedProps = {
    viewBox: '0 0 18 18',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.5',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    'aria-hidden': true as const,
  };
  switch (role) {
    case 'RESEARCHER':
      return (
        <svg {...sharedProps}>
          <circle cx="8" cy="8" r="4.5" />
          <path d="M11.5 11.5 15 15" />
          <path d="M6.3 8h3.4M8 6.3v3.4" />
        </svg>
      );
    case 'COORDINATOR':
      return (
        <svg {...sharedProps}>
          <circle cx="9" cy="4" r="1.8" />
          <circle cx="4.2" cy="13.5" r="1.8" />
          <circle cx="13.8" cy="13.5" r="1.8" />
          <path d="M8 5.6 5.1 11.9M10 5.6l2.9 6.3M6 13.5h6" />
        </svg>
      );
    case 'WORKER':
      return (
        <svg {...sharedProps}>
          <path d="M6.2 5.2 2.8 9l3.4 3.8M11.8 5.2 15.2 9l-3.4 3.8M10.2 3.8 7.8 14.2" />
        </svg>
      );
    case 'REVIEWER':
      return (
        <svg {...sharedProps}>
          <path d="M2.5 9s2.5-4.5 6.5-4.5S15.5 9 15.5 9s-2.5 4.5-6.5 4.5S2.5 9 2.5 9Z" />
          <circle cx="9" cy="9" r="2" />
        </svg>
      );
    case 'VERIFIER':
      return (
        <svg {...sharedProps}>
          <path d="M9 2.2 14.5 4.3v4.2c0 3.3-2.3 5.8-5.5 6.9-3.2-1.1-5.5-3.6-5.5-6.9V4.3L9 2.2Z" />
          <path d="m6.6 9.1 1.7 1.7 3.2-3.4" />
        </svg>
      );
    case 'SYNTHESIZER':
      return (
        <svg {...sharedProps}>
          <path d="M9 3 3 6.2 9 9.4l6-3.2L9 3Z" />
          <path d="m3 9.4 6 3.2 6-3.2" />
          <path d="m3 12.5 6 3.2 6-3.2" />
        </svg>
      );
  }
}

export function DagRoleBadgePill({ role }: { readonly role: WaveRoleKind }): ReactElement {
  const { t } = useTranslation();
  const meta = ROLE_TAXONOMY_META[role];
  return (
    <span
      data-testid={`dag-role-badge-${role}`}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
    >
      <DagRoleIcon role={role} className="size-3 shrink-0" />
      <span>{t(`dag.hybrid.roles.${role}.name`)}</span>
    </span>
  );
}

export function DagRoleReferenceView(): ReactElement {
  const { t } = useTranslation();
  return (
    <section
      data-testid="dag-hybrid-roles-matrix"
      aria-label={t('dag.hybrid.rolesHeading')}
      className="mx-auto w-full max-w-5xl space-y-5 px-4 py-4 text-xs"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold tracking-tight text-[var(--foreground)]">
          {t('dag.hybrid.rolesHeading')}
        </h2>
        <p className="leading-relaxed text-[var(--muted-foreground)]">
          {t('dag.hybrid.rolesSubtitle')}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {SIX_ROLE_ORDER.map((role) => {
          const meta = ROLE_TAXONOMY_META[role];
          return (
            <article
              key={role}
              data-testid={`dag-role-matrix-card-${role}`}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <DagRoleBadgePill role={role} />
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      meta.isNew
                        ? 'bg-[var(--link-soft)] text-[var(--link)]'
                        : 'bg-[var(--secondary)] text-[var(--muted-foreground)]'
                    }`}
                  >
                    {t(meta.isNew ? 'dag.hybrid.roleStatusNew' : 'dag.hybrid.roleStatusCore')}
                  </span>
                </div>
                <p className="leading-relaxed text-[var(--foreground)]">
                  {t(`dag.hybrid.roles.${role}.summary`)}
                </p>
              </div>
              <div className="space-y-1.5 border-t border-[var(--card-border)] pt-3">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">{t('dag.hybrid.roleOmhLabel')}</span>
                  <span className="font-mono font-medium text-[var(--foreground)]">
                    {t(`dag.hybrid.roles.${role}.omh`)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">{t('dag.hybrid.roleAuthorityLabel')}</span>
                  <span className="font-mono font-semibold text-[var(--foreground)]">
                    {t(`dag.hybrid.roles.${role}.authority`)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--muted-foreground)]">{t('dag.hybrid.roleModelLabel')}</span>
                  <span className="font-mono text-[var(--foreground)]">
                    {t(`dag.hybrid.roles.${role}.recommended`)}
                  </span>
                </div>
                <p className="pt-1 text-[var(--muted-foreground)]">
                  <strong className="font-medium text-[var(--foreground)]">
                    {t('dag.hybrid.roleForbiddenLabel')}:
                  </strong>{' '}
                  {t(`dag.hybrid.roles.${role}.forbidden`)}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
