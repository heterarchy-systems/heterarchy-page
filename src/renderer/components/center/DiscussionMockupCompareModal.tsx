import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { CloseIcon } from '../icons/MonolineIcons';
import { buildSandboxedMockupSrcDoc, type ExtractedUiMockup } from '../common/uiMockupUtils';

export interface DiscussionArenaMockupEntry {
  readonly id: string;
  readonly turnSeq: number;
  readonly roundIndex: number;
  readonly speakerName: string;
  readonly speakerKey: string;
  readonly tagLabel: string;
  readonly isConclusion: boolean;
  readonly mockup: ExtractedUiMockup;
}

export interface DiscussionMockupCompareModalProps {
  readonly entries: readonly DiscussionArenaMockupEntry[];
  readonly onClose: () => void;
}

function selectInitialComparePair(
  entries: readonly DiscussionArenaMockupEntry[],
): { readonly leftId: string; readonly rightId: string } {
  const first = entries[0];
  if (first === undefined) {
    return { leftId: '', rightId: '' };
  }
  if (entries.length === 1) {
    return { leftId: first.id, rightId: first.id };
  }

  // Prefer comparing latest mockup from two distinct speakers (e.g. Participant A vs B, or Debater vs Moderator synthesis).
  const latestBySpeaker = new Map<string, DiscussionArenaMockupEntry>();
  for (const entry of entries) {
    latestBySpeaker.set(entry.speakerKey, entry);
  }
  const speakerEntries = [...latestBySpeaker.values()];
  if (speakerEntries.length >= 2) {
    const nonConclusionSpeakers = speakerEntries.filter((item) => !item.isConclusion);
    const conclusionEntry = speakerEntries.find((item) => item.isConclusion);
    if (nonConclusionSpeakers.length >= 2) {
      const left = nonConclusionSpeakers[0];
      const right = nonConclusionSpeakers[1];
      if (left !== undefined && right !== undefined) {
        return { leftId: left.id, rightId: right.id };
      }
    }
    if (nonConclusionSpeakers[0] !== undefined && conclusionEntry !== undefined) {
      return { leftId: nonConclusionSpeakers[0].id, rightId: conclusionEntry.id };
    }
    const left = speakerEntries[0];
    const right = speakerEntries[1];
    if (left !== undefined && right !== undefined) {
      return { leftId: left.id, rightId: right.id };
    }
  }

  const last = entries.at(-1) ?? first;
  return { leftId: first.id, rightId: last.id };
}

function CompareColumn({
  side,
  entries,
  selectedId,
  onSelectId,
  mode,
  viewport,
}: {
  readonly side: 'left' | 'right';
  readonly entries: readonly DiscussionArenaMockupEntry[];
  readonly selectedId: string;
  readonly onSelectId: (id: string) => void;
  readonly mode: 'preview' | 'code';
  readonly viewport: 'desktop' | 'compact';
}): ReactElement {
  const { t } = useTranslation();
  const active = entries.find((item) => item.id === selectedId) ?? entries[0];
  const srcDoc = useMemo(
    () => (active !== undefined ? buildSandboxedMockupSrcDoc(active.mockup.code, active.mockup.language) : ''),
    [active],
  );

  return (
    <div
      data-testid={`mockup-compare-column-${side}`}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--card)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)]/70 px-3 py-2">
        <select
          data-testid={`mockup-compare-${side}-select`}
          aria-label={t(
            side === 'left'
              ? 'discussionArena.mockup.selectLeftAria'
              : 'discussionArena.mockup.selectRightAria',
          )}
          value={active?.id ?? ''}
          onChange={(event) => onSelectId(event.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-[var(--card-border)] bg-[var(--card)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] focus:border-[var(--link)] focus:outline-none"
        >
          {entries.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {t('discussionArena.mockup.optionLabel', {
                round: String(entry.roundIndex),
                speaker: entry.speakerName,
                title: entry.mockup.title,
              })}
            </option>
          ))}
        </select>
        {active !== undefined ? (
          <span className="shrink-0 rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[10px] font-medium text-[var(--muted-foreground)]">
            {active.tagLabel}
          </span>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-[var(--background)]/75 p-2.5">
        {active === undefined ? null : mode === 'preview' ? (
          <div
            className={`h-full min-h-[420px] overflow-hidden rounded-xl border border-[var(--card-border)] bg-white transition-all ${
              viewport === 'compact' ? 'mx-auto max-w-[390px] shadow-xs' : 'w-full'
            }`}
          >
            <iframe
              data-testid={`mockup-compare-${side}-iframe`}
              title={`${active.speakerName} — ${active.mockup.title}`}
              sandbox=""
              referrerPolicy="no-referrer"
              srcDoc={srcDoc}
              className="block h-full min-h-[420px] w-full border-0 bg-white"
            />
          </div>
        ) : (
          <pre
            data-testid={`mockup-compare-${side}-code`}
            className="h-full min-h-[420px] overflow-auto rounded-xl border border-[var(--card-border)] bg-[var(--sidebar)] p-3.5 font-mono text-[12px] leading-relaxed text-[var(--foreground)]"
          >
            <code>{active.mockup.code}</code>
          </pre>
        )}
      </div>
    </div>
  );
}

export function DiscussionMockupCompareModal({
  entries,
  onClose,
}: DiscussionMockupCompareModalProps): ReactElement {
  const { t } = useTranslation();
  const initialPair = useMemo(() => selectInitialComparePair(entries), [entries]);
  const [leftId, setLeftId] = useState(initialPair.leftId);
  const [rightId, setRightId] = useState(initialPair.rightId);
  const [mode, setMode] = useState<'preview' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'compact'>('desktop');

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

  const effectiveLeftId = entries.some((e) => e.id === leftId) ? leftId : initialPair.leftId;
  const effectiveRightId = entries.some((e) => e.id === rightId) ? rightId : initialPair.rightId;

  return (
    <div
      data-testid="discussion-mockup-compare-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('discussionArena.mockup.compareTitle')}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6 backdrop-blur-[2px]"
    >
      <div className="flex h-[88vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] bg-[var(--sidebar)]/80 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              {t('discussionArena.mockup.compareTitle')}
            </h2>
            <span className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted-foreground)] tabular-nums">
              {t('discussionArena.mockup.totalCount', { count: entries.length })}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-0.5 text-[11px]">
              <button
                type="button"
                data-testid="mockup-compare-mode-preview"
                aria-pressed={mode === 'preview'}
                onClick={() => setMode('preview')}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                  mode === 'preview'
                    ? 'bg-[var(--foreground)] text-[var(--background)]'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t('markdown.mockup.tabPreview')}
              </button>
              <button
                type="button"
                data-testid="mockup-compare-mode-code"
                aria-pressed={mode === 'code'}
                onClick={() => setMode('code')}
                className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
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
                  data-testid="mockup-compare-viewport-desktop"
                  aria-pressed={viewport === 'desktop'}
                  onClick={() => setViewport('desktop')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
                    viewport === 'desktop'
                      ? 'bg-[var(--secondary)] text-[var(--foreground)]'
                      : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {t('markdown.mockup.viewportDesktop')}
                </button>
                <button
                  type="button"
                  data-testid="mockup-compare-viewport-compact"
                  aria-pressed={viewport === 'compact'}
                  onClick={() => setViewport('compact')}
                  className={`cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors ${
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
              data-testid="discussion-mockup-compare-close"
              aria-label={t('discussionArena.mockup.closeCompare')}
              onClick={onClose}
              className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-[var(--card-border)] bg-[var(--card)] p-1.5 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--secondary)] hover:text-[var(--foreground)]"
            >
              <CloseIcon className="size-4" />
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-2">
          <CompareColumn
            side="left"
            entries={entries}
            selectedId={effectiveLeftId}
            onSelectId={setLeftId}
            mode={mode}
            viewport={viewport}
          />
          <CompareColumn
            side="right"
            entries={entries}
            selectedId={effectiveRightId}
            onSelectId={setRightId}
            mode={mode}
            viewport={viewport}
          />
        </div>
      </div>
    </div>
  );
}
