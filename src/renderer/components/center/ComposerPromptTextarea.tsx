import { useTranslation } from 'react-i18next';
import {
  useLayoutEffect,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactElement,
  type RefObject,
} from 'react';

const MAX_COMPOSER_TEXTAREA_HEIGHT_PX = 240;

export interface ComposerPromptTextareaProps {
  readonly textareaRef: RefObject<HTMLTextAreaElement | null>;
  readonly value: string;
  readonly executionMode: 'chat' | 'dag';
  readonly activeAgentCount: number;
  readonly onChange: (nextValue: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onPaste?: ((event: ClipboardEvent<HTMLTextAreaElement>) => void) | undefined;
}

export function ComposerPromptTextarea({
  textareaRef,
  value,
  executionMode,
  activeAgentCount,
  onChange,
  onKeyDown,
  onPaste,
}: ComposerPromptTextareaProps): ReactElement {
  const { t } = useTranslation();
  const minRows = executionMode === 'chat' ? 1 : 3;

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (el === null) {
      return;
    }
    el.style.height = 'auto';
    const scrollHeight = el.scrollHeight;
    if (scrollHeight > 0) {
      const clamped = Math.min(scrollHeight, MAX_COMPOSER_TEXTAREA_HEIGHT_PX);
      el.style.height = `${String(clamped)}px`;
      el.style.overflowY = scrollHeight > MAX_COMPOSER_TEXTAREA_HEIGHT_PX ? 'auto' : 'hidden';
    }
  }, [textareaRef, value, executionMode]);

  const placeholder =
    executionMode === 'dag'
      ? t('composer.dagPlaceholder', { count: activeAgentCount })
      : t('composer.placeholder');

  return (
    <textarea
      ref={textareaRef}
      rows={minRows}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      placeholder={placeholder}
      aria-label={t('composer.promptAria')}
      data-testid="prompt-composer-textarea"
      className="w-full resize-none bg-transparent text-sm leading-relaxed whitespace-pre-wrap break-words text-[var(--foreground)] placeholder-[var(--placeholder)] focus:outline-none codex-scroll"
    />
  );
}
