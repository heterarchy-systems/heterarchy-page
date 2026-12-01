import type { ReactElement } from 'react';
import {
  formatSubagentPolicyTooltip,
  formatSubagentToggleLabel,
  isReadOnlySubagentRole,
  type SubagentRoleKind,
} from './dagNodeSubagentSlots';

export type { SubagentRoleKind };

/** Crisp 1.45px stroke monoline branching-subagent icon. */
export function SubagentBranchIcon({
  className = 'size-3 shrink-0',
}: {
  readonly className?: string | undefined;
}): ReactElement {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="4.5" cy="4.25" r="1.75" />
      <circle cx="11.5" cy="4.25" r="1.5" />
      <circle cx="11.5" cy="11.75" r="1.5" />
      <path d="M4.5 6v2.75a3 3 0 0 0 3 3H10" />
      <path d="M6.25 4.25H10" />
    </svg>
  );
}

function resolveToneClasses(role: SubagentRoleKind, enabled: boolean): string {
  if (!enabled) {
    return 'border-[var(--border)]/75 bg-[var(--sidebar)] text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]';
  }
  if (isReadOnlySubagentRole(role)) {
    return 'border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] text-[var(--debate-lavender-ink)] font-semibold hover:bg-[var(--debate-lavender-soft)]';
  }
  return 'border-[color-mix(in_srgb,var(--link)_38%,var(--border))] bg-[var(--link-soft)] text-[var(--link)] font-semibold hover:opacity-90';
}

export interface SubagentPolicyToggleProps {
  readonly role: SubagentRoleKind;
  readonly enabled: boolean;
  readonly disabled?: boolean | undefined;
  readonly size?: 'xs' | 'sm' | undefined;
  readonly testId?: string | undefined;
  readonly ariaLabel?: string | undefined;
  readonly className?: string | undefined;
  readonly onToggle: () => void;
}

export function SubagentPolicyToggle({
  role,
  enabled,
  disabled = false,
  size = 'sm',
  testId,
  ariaLabel,
  className,
  onToggle,
}: SubagentPolicyToggleProps): ReactElement {
  const label = formatSubagentToggleLabel(role, enabled);
  const tooltip = formatSubagentPolicyTooltip(role);
  const paddingClass = size === 'xs' ? 'px-1.5 py-0.5' : 'px-2 py-0.5';
  const toneClass = resolveToneClasses(role, enabled);

  return (
    <button
      type="button"
      data-testid={testId}
      data-subagent-enabled={enabled ? 'true' : 'false'}
      aria-pressed={enabled}
      aria-label={ariaLabel ?? `${label} — ${tooltip}`}
      title={tooltip}
      disabled={disabled}
      onClick={onToggle}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border font-mono text-[11px] leading-none transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${paddingClass} ${toneClass} ${className ?? ''}`}
    >
      <SubagentBranchIcon className="size-3 shrink-0" />
      <span>{label}</span>
    </button>
  );
}

export interface SubagentStatusBadgeProps {
  readonly role: SubagentRoleKind;
  readonly enabled: boolean;
  readonly testId?: string | undefined;
}

/** Non-interactive status pill for display inside clickable parent controls. */
export function SubagentStatusBadge({
  role,
  enabled,
  testId,
}: SubagentStatusBadgeProps): ReactElement {
  const label = formatSubagentToggleLabel(role, enabled);
  const tooltip = formatSubagentPolicyTooltip(role);
  const toneClass = enabled
    ? isReadOnlySubagentRole(role)
      ? 'border-[var(--debate-lavender-border)] bg-[var(--debate-lavender-bg)] text-[var(--debate-lavender-ink)] font-semibold'
      : 'border-[color-mix(in_srgb,var(--link)_35%,var(--border))] bg-[var(--link-soft)] text-[var(--link)] font-semibold'
    : 'border-[var(--border)]/65 bg-[var(--secondary)]/70 text-[var(--muted-foreground)]';

  return (
    <span
      data-testid={testId}
      data-subagent-enabled={enabled ? 'true' : 'false'}
      title={tooltip}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[11px] leading-none ${toneClass}`}
    >
      <SubagentBranchIcon className="size-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}
