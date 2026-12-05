import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CloseIcon, CopyIcon, CheckIcon, HorizontalExpandIcon } from '../icons/MonolineIcons';
import { buildSandboxedMockupSrcDoc, extractMockupTitle } from './uiMockupUtils';

type MockupViewMode = 'preview' | 'code';
type MockupViewportMode = 'desktop' | 'compact';

const DEFAULT_FRAME_HEIGHT_PX = 420;
const EXPANDED_FRAME_HEIGHT_PX = 680;

export interface UiMockupStreamingPlaceholderProps {
  readonly language: string;
  readonly lineCount: number;
}

export function UiMockupStreamingPlaceholder({
  language,
  lineCount,
}: UiMockupStreamingPlaceholderProps): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-testid="ui-mockup-streaming-placeholder"
      className="my-2.5 rounded-2xl border border-[var(--card-border)] bg-[var(--sidebar)]/70 px-4 py-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-[var(--link)] animate-pulse"
          />
          <span className="text-xs font-semibold text-[var(--foreground)]">
            {t('markdown.mockup.streamingStatus')}
          </span>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-[var(--muted-foreground)] tabular-nums">
          {language.trim().length > 0 ? language.trim() : 'html-mockup'} ·{' '}
          {t('markdown.mockup.lineCount', { count: lineCount })}
        </span>
      </div>
      <div className="mt-2.5 h-20 rounded-xl border border-dashed border-[var(--card-border)] bg-[var(--card)]/70 flex items-center justify-center text-xs text-[var(--muted-foreground)]">
        {t('markdown.mockup.streamingHint')}
      </div>
    </div>
  );
}

interface MockupFullscreenModalProps {
  readonly title: string;
  readonly code: string;
  readonly srcDoc: string;
  readonly mode: MockupViewMode;
  readonly viewport: MockupViewportMode;
  readonly onChangeMode: (mode: MockupViewMode) => void;
  readonly onChangeViewport: (viewport: MockupViewportMode) => void;
  readonly onClose: () => void;
}

function MockupFullscreenModal({
  title,
  code,
  srcDoc,
  mode,
  viewport,
  onChangeMode,
  onChangeViewport,
  onClose,
}: MockupFullscreenModalProps): ReactElement {
  const { t } = useTranslation();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      data-testid="ui-mockup-fullscreen-modal"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 sm:p-6 backdrop-blur-[2px]"
    >
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)]/80 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="rounded-md border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
              {t('markdown.mockup.badge')}
            </span>
            <span className="truncate text-xs font-semibold text-[var(--foreground)]">{title}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => onChangeMode('preview')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  mode === 'preview'
                    ? 'bg-[var(--foreground)] text-[var(--background)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t('markdown.mockup.tabPreview')}
              </button>
              <button
                type="button"
                onClick={() => onChangeMode('code')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  mode === 'code'
                    ? 'bg-[var(--foreground)] text-[var(--background)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t('markdown.mockup.tabCode')}
              </button>
            </div>
            {mode === 'preview' ? (
              <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeViewport('desktop')}
                  className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                    viewport === 'desktop'
                      ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {t('markdown.mockup.viewportDesktop')}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeViewport('compact')}
                  className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                    viewport === 'compact'
                      ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {t('markdown.mockup.viewportCompact')}
                </button>
              </div>
            ) : null}
            <button
              type="button"
              data-testid="ui-mockup-fullscreen-close"
              aria-label={t('markdown.mockup.closeFullscreen')}
              onClick={onClose}
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <CloseIcon className="size-3.5" />
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-[var(--background)] p-3">
          {mode === 'preview' ? (
            <div
              className={`h-full overflow-hidden rounded-xl border border-[var(--card-border)] bg-white transition-all ${
                viewport === 'compact' ? 'mx-auto max-w-[390px] shadow-sm' : 'w-full'
              }`}
            >
              <iframe
                data-testid="ui-mockup-fullscreen-iframe"
                title={title}
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={srcDoc}
                className="block h-full w-full border-0 bg-white"
              />
            </div>
          ) : (
            <pre className="h-full overflow-auto rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-4 font-mono text-[12px] leading-relaxed text-[var(--foreground)]">
              <code>{code}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

export interface UiMockupPreviewCardProps {
  readonly code: string;
  readonly language: string;
  readonly title?: string | undefined;
  readonly compactHeight?: boolean | undefined;
}

export function UiMockupPreviewCard({
  code,
  language,
  title,
  compactHeight = false,
}: UiMockupPreviewCardProps): ReactElement {
  const { t } = useTranslation();
  const [mode, setMode] = useState<MockupViewMode>('preview');
  const [viewport, setViewport] = useState<MockupViewportMode>('desktop');
  const [expandedHeight, setExpandedHeight] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const resolvedTitle = useMemo(
    () => title?.trim() || extractMockupTitle(code, t('markdown.mockup.defaultTitle')),
    [title, code, t],
  );
  const srcDoc = useMemo(() => buildSandboxedMockupSrcDoc(code, language), [code, language]);

  const baseHeight = compactHeight ? 340 : DEFAULT_FRAME_HEIGHT_PX;
  const frameHeight = expandedHeight ? EXPANDED_FRAME_HEIGHT_PX : baseHeight;

  const handleCopy = (): void => {
    try {
      void navigator.clipboard.writeText(code).catch(() => undefined);
    } catch {
      // Clipboard API unavailable in restricted environments
    }
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 1800);
  };

  return (
    <div
      data-testid="ui-mockup-preview-card"
      className="my-2.5 overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--card)] shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)]/75 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-md border border-[var(--card-border)] bg-[var(--card)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted-foreground)]">
            {t('markdown.mockup.badge')}
          </span>
          <span className="truncate text-xs font-semibold text-[var(--foreground)]">
            {resolvedTitle}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="tablist"
            aria-label={t('markdown.mockup.modeAria')}
            className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-0.5 text-[11px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview'}
              data-testid="ui-mockup-tab-preview"
              onClick={() => setMode('preview')}
              className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                mode === 'preview'
                  ? 'bg-[var(--foreground)] text-[var(--background)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t('markdown.mockup.tabPreview')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'code'}
              data-testid="ui-mockup-tab-code"
              onClick={() => setMode('code')}
              className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                mode === 'code'
                  ? 'bg-[var(--foreground)] text-[var(--background)]'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {t('markdown.mockup.tabCode')}
            </button>
          </div>

          {mode === 'preview' ? (
            <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-0.5 text-[11px]">
              <button
                type="button"
                data-testid="ui-mockup-viewport-desktop"
                aria-pressed={viewport === 'desktop'}
                onClick={() => setViewport('desktop')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewport === 'desktop'
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t('markdown.mockup.viewportDesktop')}
              </button>
              <button
                type="button"
                data-testid="ui-mockup-viewport-compact"
                aria-pressed={viewport === 'compact'}
                onClick={() => setViewport('compact')}
                className={`cursor-pointer rounded-md px-2 py-0.5 font-medium transition-colors ${
                  viewport === 'compact'
                    ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t('markdown.mockup.viewportCompact')}
              </button>
            </div>
          ) : null}

          {mode === 'preview' ? (
            <button
              type="button"
              data-testid="ui-mockup-expand-height"
              aria-pressed={expandedHeight}
              onClick={() => setExpandedHeight((prev) => !prev)}
              className="cursor-pointer rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              {t(expandedHeight ? 'markdown.mockup.defaultHeight' : 'markdown.mockup.expandHeight')}
            </button>
          ) : null}

          <button
            type="button"
            data-testid="ui-mockup-copy-html"
            onClick={handleCopy}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            {copied ? <CheckIcon className="size-3 text-[var(--success)]" /> : <CopyIcon className="size-3" />}
            <span>{t(copied ? 'markdown.mockup.copied' : 'markdown.mockup.copyHtml')}</span>
          </button>

          <button
            type="button"
            data-testid="ui-mockup-fullscreen-button"
            onClick={() => setFullscreenOpen(true)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2 py-1 text-[11px] font-medium text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
          >
            <HorizontalExpandIcon className="size-3" />
            <span>{t('markdown.mockup.fullscreen')}</span>
          </button>
        </div>
      </div>

      {mode === 'preview' ? (
        <div
          data-testid="ui-mockup-preview-stage"
          data-viewport={viewport}
          className="bg-[var(--background)]/75 p-2.5"
        >
          <div
            className={`overflow-hidden rounded-xl border border-[var(--card-border)] bg-white transition-all ${
              viewport === 'compact' ? 'mx-auto max-w-[390px] shadow-xs' : 'w-full'
            }`}
          >
            <iframe
              data-testid="ui-mockup-sandbox-iframe"
              title={resolvedTitle}
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={srcDoc}
              className="block w-full border-0 bg-white"
              style={{ height: `${String(frameHeight)}px` }}
            />
          </div>
        </div>
      ) : (
        <pre
          data-testid="ui-mockup-code-view"
          className="max-h-[420px] overflow-auto bg-[var(--sidebar)]/80 px-3.5 py-3 font-mono text-[12px] leading-relaxed text-[var(--foreground)]"
        >
          <code>{code}</code>
        </pre>
      )}

      {fullscreenOpen ? (
        <MockupFullscreenModal
          title={resolvedTitle}
          code={code}
          srcDoc={srcDoc}
          mode={mode}
          viewport={viewport}
          onChangeMode={setMode}
          onChangeViewport={setViewport}
          onClose={() => setFullscreenOpen(false)}
        />
      ) : null}
    </div>
  );
}
