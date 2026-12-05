import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutMockupIcon } from '../icons/MockupIcons';

export interface UiMockupPillToggleProps {
  readonly active: boolean;
  readonly onToggle: () => void;
  readonly testId: string;
  readonly labelKey: 'composer.uiMockup' | 'discussionRoom.composer.uiMockups';
  readonly titleKey: 'composer.uiMockupTitle' | 'discussionRoom.composer.uiMockupsTitle';
  readonly disabled?: boolean | undefined;
  readonly compact?: boolean | undefined;
}

export function UiMockupPillToggle({
  active,
  onToggle,
  testId,
  labelKey,
  titleKey,
  disabled = false,
  compact = false,
}: UiMockupPillToggleProps): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      data-testid={testId}
      data-active={active ? 'true' : 'false'}
      aria-pressed={active}
      disabled={disabled}
      title={t(titleKey)}
      onClick={onToggle}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
        compact ? 'px-2.5 py-1 text-[11px] font-medium' : 'px-2.5 py-1 text-xs font-medium'
      } ${
        active
          ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
          : 'border-[var(--card-border)] bg-[var(--card)]/90 text-[var(--muted-foreground)] hover:bg-[var(--secondary)] hover:text-[var(--foreground)]'
      }`}
    >
      <LayoutMockupIcon className="size-3.5 shrink-0" />
      <span>{t(labelKey)}</span>
    </button>
  );
}
