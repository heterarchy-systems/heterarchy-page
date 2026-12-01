import { memo, type ReactElement } from 'react';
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
  readonly title: string;
  readonly prompt: string;
  readonly toneClass: string;
  readonly icon: (props: { readonly className?: string | undefined }) => ReactElement;
}

const STARTER_CARDS: readonly StarterCardDef[] = [
  {
    id: 'explore',
    title: 'Explore and understand codebase',
    prompt: '프로젝트 아키텍처와 주요 계약 경계를 탐색해 요약해줘.',
    toneClass: 'text-[var(--link)]',
    icon: SearchIcon,
  },
  {
    id: 'build',
    title: 'Build a new feature in parallel',
    prompt: '워크트리 격리 스웜으로 새 기능을 설계하고 구현해줘.',
    toneClass: 'text-[var(--foreground)]',
    icon: PlusIcon,
  },
  {
    id: 'review',
    title: 'Review code and verify contracts',
    prompt: '변경된 코드의 타입 안전성, 경계 검증, 회귀 위험을 리뷰해줘.',
    toneClass: 'text-[var(--success)]',
    icon: CheckIcon,
  },
  {
    id: 'fix',
    title: 'Fix issues and test failures',
    prompt: '실패하는 테스트 원인을 추적하고 최소 변경으로 수정해줘.',
    toneClass: 'text-[var(--warning)]',
    icon: AlertIcon,
  },
];

/** Center empty-state canvas matching Codex Desktop "What should we build?" layout. */
function EmptyStarterCanvasImpl({
  activeWorkspaceName,
  onPickStarterPrompt,
}: EmptyStarterCanvasProps): ReactElement {
  return (
    <section
      aria-label="New chat starter"
      className="flex-1 overflow-y-auto px-8 py-10 flex flex-col items-center justify-center"
    >
      <div className="max-w-4xl w-full space-y-6">
        <div className="space-y-1.5 text-center">
          <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
            What should we build?
          </h1>
          {activeWorkspaceName !== null ? (
            <p className="text-xs text-[var(--muted-foreground)] font-mono">
              {activeWorkspaceName}
            </p>
          ) : (
            <p className="text-xs text-[var(--muted-foreground)]">
              Select a workspace project or start with a task template below.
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
                  onPickStarterPrompt(card.prompt);
                }}
                className="text-left p-3.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--border)] hover:bg-[var(--sidebar)]/50 space-y-2.5 transition-colors duration-150"
              >
                <div
                  className={`w-7 h-7 rounded-lg bg-[var(--secondary)] flex items-center justify-center ${card.toneClass}`}
                >
                  <IconComponent className="w-4 h-4" />
                </div>
                <div className="text-xs font-medium leading-snug text-[var(--foreground)]">
                  {card.title}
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
