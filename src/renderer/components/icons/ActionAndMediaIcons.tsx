import type { ReactElement } from 'react';
import { iconClass, type MonolineIconProps, type StarIconProps } from './iconTypes';

export function PlusIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <path d="M9 4v10M4 9h10" />
    </svg>
  );
}

export function NewChatPencilIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 3.5H4A1.5 1.5 0 002.5 5v7A1.5 1.5 0 004 13.5h7a1.5 1.5 0 001.5-1.5V7.5" />
      <path d="M12.2 2.8a1.2 1.2 0 011.7 1.7L8.5 9.9l-2.3.5.5-2.3 5.5-5.3z" />
    </svg>
  );
}

export function ShieldIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.2L3.2 4.2v3.6c0 3.1 2 5.3 4.8 6.2 2.8-.9 4.8-3.1 4.8-6.2V4.2L8 2.2z" />
    </svg>
  );
}

export function CheckIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-6.5" />
    </svg>
  );
}

export function CloseIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function TerminalIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M5 6.5l2 1.75L5 10" />
      <path d="M8.5 10h2.5" />
    </svg>
  );
}

export function AlertIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <path d="M8 4.5v4M8 11.2v.3" />
      <circle cx="8" cy="8" r="5.5" />
    </svg>
  );
}

export function TrashIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.75 4.25h10.5M6.25 4.25V2.9a.65.65 0 01.65-.65h2.2a.65.65 0 01.65.65v1.35" />
      <path d="M4.1 4.25l.65 8.5a1.2 1.2 0 001.2 1.1h4.1a1.2 1.2 0 001.2-1.1l.65-8.5" />
      <path d="M6.75 7v4.25M9.25 7v4.25" />
    </svg>
  );
}

export function StarIcon({ className, filled = false }: StarIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.25l1.78 3.6 3.97.58-2.87 2.8.68 3.96L8 11.32l-3.56 1.87.68-3.96-2.87-2.8 3.97-.58L8 2.25z" />
    </svg>
  );
}

export function EditPencilIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11.1 2.65a1.3 1.3 0 011.84 1.84L5.6 11.83l-2.6.67.67-2.6 7.43-7.25z" />
      <path d="M9.9 3.85l1.84 1.84" />
    </svg>
  );
}

export function HorizontalExpandIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 3.5v9M13.75 3.5v9" />
      <path d="M4.5 8h7" />
      <path d="M6.25 6.25L4.5 8l1.75 1.75M9.75 6.25L11.5 8l-1.75 1.75" />
    </svg>
  );
}

export function CopyIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M3.5 10.5H3a1.25 1.25 0 01-1.25-1.25V3A1.25 1.25 0 013 1.75h6.25A1.25 1.25 0 0110.5 3v.5" />
    </svg>
  );
}

export function PlanCheckIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="2.5" width="10" height="11.25" rx="1.75" />
      <path d="M5.5 6l1.25 1.25L9 5M5.5 10.25h5M10.5 6.25h1" />
    </svg>
  );
}

export function DownloadFileIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.5v7.25M5.25 7.25L8 10l2.75-2.75" />
      <path d="M2.75 11.25v1.5a1 1 0 001 1h8.5a1 1 0 001-1v-1.5" />
    </svg>
  );
}

export function ExternalLinkIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.5 2.75h3.75V6.5" />
      <path d="M7.5 8.5l5.75-5.75" />
      <path d="M12.5 9.25v3a1.25 1.25 0 01-1.25 1.25H3.75A1.25 1.25 0 012.5 12.25v-7.5A1.25 1.25 0 013.75 3.5h3" />
    </svg>
  );
}

export function BanSlashCircleIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="5.75" />
      <path d="M3.95 3.95l8.1 8.1" />
    </svg>
  );
}

export function ImageIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.75" />
      <circle cx="5.75" cy="6" r="1" />
      <path d="M2.75 11.25l3.25-3 2.5 2.25 2.25-2 2.5 2.5" />
    </svg>
  );
}

/** Monoline person + minus glyph for removing a member from a team (distinct from panel close X). */
export function UserMinusIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="7.25" cy="6" r="2.6" />
      <path d="M2.5 14.5c0-2.35 2.13-4.1 4.75-4.1s4.75 1.75 4.75 4.1" />
      <line x1="12.5" y1="8.75" x2="16" y2="8.75" />
    </svg>
  );
}

/** Counter-clockwise undo arrow for instant member restoration. */
export function UndoRotateIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 7.25h6.75a4.25 4.25 0 110 8.5H6.5" />
      <path d="M6.25 4.5L3.5 7.25 6.25 10" />
    </svg>
  );
}

/** Monoline plug connector icon for MCP quick-connect triggers and headers. */
export function PlugIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 2.25v3M10 2.25v3" />
      <path d="M4.25 5.25h7.5v2.25a3.75 3.75 0 01-7.5 0V5.25z" />
      <path d="M8 11.25v2.5" />
    </svg>
  );
}
