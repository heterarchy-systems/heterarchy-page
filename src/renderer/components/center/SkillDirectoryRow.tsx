import type { ReactElement } from 'react';

const HOME_PREFIX_RE = /^(?:\/Users|\/home)\/[^/]+\//;

/** Shortens `/Users/<me>/.codex/skills/x/SKILL.md` to `~/.codex/skills/x` for display. */
function formatSkillSourcePath(path: string): string {
  return path.replace(HOME_PREFIX_RE, '~/').replace(/\/SKILL\.md$/i, '');
}

export interface SkillDirectoryRowProps {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly sourcePath: string;
}

/** One installed skill: invocation name, a readable two-line description and its folder. */
export function SkillDirectoryRow({ id, name, description, sourcePath }: SkillDirectoryRowProps): ReactElement {
  const text = description.length > 0 ? description : name;
  return (
    <div className="flex flex-col gap-1 px-4 py-3 transition-colors duration-150 hover:bg-[var(--sidebar)]/50">
      <span className="font-mono text-xs font-semibold text-[var(--foreground)]">${id}</span>
      <p title={text} className="line-clamp-2 max-w-[72ch] text-xs leading-relaxed text-[var(--muted-foreground)]">
        {text}
      </p>
      <span title={sourcePath} className="truncate font-mono text-[11px] text-[var(--muted-foreground)]/70">
        {formatSkillSourcePath(sourcePath)}
      </span>
    </div>
  );
}
