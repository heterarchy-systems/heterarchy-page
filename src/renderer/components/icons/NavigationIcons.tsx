import type { ReactElement } from 'react';
import {
  iconClass,
  type MonolineIconProps,
  type OrchestrationModeIconProps,
} from './iconTypes';

/** Codex closed folder icon with horizontal top divider bar. */
export function FolderClosedIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 5.25A1.75 1.75 0 014 3.5h2.9a1.5 1.5 0 011.06.44l1.12 1.12H14A1.75 1.75 0 0115.75 6.8v6.45A1.75 1.75 0 0114 15H4a1.75 1.75 0 01-1.75-1.75V5.25z" />
      <line x1="2.25" y1="7.25" x2="15.75" y2="7.25" />
    </svg>
  );
}

/** Codex open folder icon with balanced parallel front leaf and clean non-overlapping strokes. */
export function FolderOpenIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 13.5V5.25A1.75 1.75 0 014 3.5h2.9a1.5 1.5 0 011.06.44l1.12 1.12H13.5A1.5 1.5 0 0115 6.56v1.94" />
      <path d="M2.45 14.35l1.35-4.95a1.25 1.25 0 011.21-.9h9.74a1.05 1.05 0 011.01 1.32l-1.26 4.62A1.45 1.45 0 0113.1 15H3.5a1.05 1.05 0 01-1.05-.65z" />
    </svg>
  );
}

export function SidebarToggleIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="3" width="13" height="12" rx="2" />
      <line x1="6.8" y1="3" x2="6.8" y2="15" />
    </svg>
  );
}

export function WorkspaceToggleIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="3" width="13" height="12" rx="2" />
      <line x1="11.2" y1="3" x2="11.2" y2="15" />
    </svg>
  );
}

export function HomeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7.5L9 3l6 4.5v6.5a1 1 0 01-1 1h-3.5v-4h-3v4H4a1 1 0 01-1-1V7.5z" />
    </svg>
  );
}

export function DiscussionIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.7 11.8H6l-2.3 1.8v-1.9a3.7 3.7 0 0 1 .7-7.4h4.3a3.75 3.75 0 0 1 0 7.5Z" />
      <path d="M12.4 7h.9a3.2 3.2 0 0 1 .7 6.3V15l-2.2-1.6H9.9" />
    </svg>
  );
}

export function ScheduledIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="9" r="5.75" />
      <path d="M9 5.75V9l2.25 1.5" />
    </svg>
  );
}

export function SkillsLayersIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 2.5L2.5 6 9 9.5 15.5 6 9 2.5z" />
      <path d="M2.5 9.5L9 13l6.5-3.5M2.5 12.8L9 16.3l6.5-3.5" />
    </svg>
  );
}

export function ProfilesIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="6.2" r="2.8" />
      <path d="M3.8 14.8c0-2.5 2.3-4.3 5.2-4.3s5.2 1.8 5.2 4.3" />
    </svg>
  );
}

export function SearchIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2L13.5 13.5" />
    </svg>
  );
}

/** Animated web-information scanner icon: wireframe globe + scanline + signal nodes + roving loupe. */
export function WebSearchScanIcon({
  className,
  active = false,
  burstKey = 0,
}: OrchestrationModeIconProps): ReactElement {
  return (
    <svg
      key={burstKey > 0 ? `web-search-scan-${String(burstKey)}` : undefined}
      className={`web-search-scan-icon ${iconClass(className)}`}
      data-active={active ? 'true' : 'false'}
      data-burst={burstKey > 0 ? 'true' : 'false'}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle className="web-search-radar-ring" cx="7.6" cy="8.2" r="5.2" />
      <g className="web-search-globe">
        <circle cx="7.6" cy="8.2" r="5.1" />
        <path d="M2.7 8.2h9.8" />
        <ellipse cx="7.6" cy="8.2" rx="2.4" ry="5.1" />
      </g>
      <line className="web-search-scan-beam" x1="3.2" y1="8.2" x2="12" y2="8.2" />
      <circle className="web-search-node web-search-node-1" cx="5.6" cy="6.1" r="0.95" />
      <circle className="web-search-node web-search-node-2" cx="9.4" cy="6.7" r="0.95" />
      <circle className="web-search-node web-search-node-3" cx="6.7" cy="10.2" r="0.95" />
      <g className="web-search-loupe">
        <circle className="web-search-loupe-lens" cx="12.2" cy="11.9" r="2.75" />
        <path d="M14.2 13.9L16.35 16.05" />
      </g>
    </svg>
  );
}

export function ArrowUpIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 12.5v-9M4.5 7L8 3.5 11.5 7" />
    </svg>
  );
}

export function ArrowRightIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 6h8M7 3l3 3-3 3" />
    </svg>
  );
}

export function ArrowLeftIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.5 8h-9M7 4.5L3.5 8 7 11.5" />
    </svg>
  );
}

export function ChevronDownIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 5.25L7 8.75l3.5-3.5" />
    </svg>
  );
}

export function ChevronRightIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5.25 3.5L8.75 7l-3.5 3.5" />
    </svg>
  );
}

export function SettingsIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="9" r="2.35" />
      <path d="M9 2.6v1.5M9 13.9v1.5M2.6 9h1.5M13.9 9h1.5M4.47 4.47l1.06 1.06M12.47 12.47l1.06 1.06M13.53 4.47l-1.06 1.06M5.53 12.47l-1.06 1.06" />
    </svg>
  );
}

export function PackageBoxIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 2.2L15 5.5v7L9 15.8 3 12.5v-7L9 2.2z" />
      <path d="M3 5.5L9 8.8l6-3.3M9 8.8v7" />
    </svg>
  );
}

/** Organization hierarchy tree: top node branching into two child nodes and leaves. */
export function OrganizationHierarchyIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6.75" y="1.9" width="4.5" height="3.4" rx="1" />
      <path d="M9 5.3v2.6M4.25 10.4V7.9h9.5v2.5" />
      <rect x="2" y="10.4" width="4.5" height="3.2" rx="1" />
      <rect x="11.5" y="10.4" width="4.5" height="3.2" rx="1" />
      <path d="M4.25 13.6v1.1M13.75 13.6v1.1M2.9 14.7h2.7M12.4 14.7h2.7" />
    </svg>
  );
}

export function BellIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.25 9.75V6.5a4.25 4.25 0 10-8.5 0v3.25l-1.25 1.75h11l-1.25-1.75z" />
      <path d="M6.5 12.75a1.5 1.5 0 003 0" />
    </svg>
  );
}

export function ArchiveBookIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.25 2.5h8.25a1.5 1.5 0 011.5 1.5v9.5H4.5a1.5 1.5 0 01-1.5-1.5V2.75a.25.25 0 01.25-.25z" />
      <path d="M3 11.25h10" />
      <path d="M5.75 5.5h4.5M5.75 8h3.25" />
    </svg>
  );
}

export function InboxIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 9.25l1.4-5.5A1.2 1.2 0 015.07 2.85h5.86a1.2 1.2 0 011.17.9l1.4 5.5" />
      <path d="M2.5 9.25v3a1.25 1.25 0 001.25 1.25h8.5a1.25 1.25 0 001.25-1.25v-3h-3.3a1.5 1.5 0 01-1.34.83H7.14a1.5 1.5 0 01-1.34-.83H2.5z" />
    </svg>
  );
}

/** Crisp 1.6-stroke folder + horizontal sliders icon for project-scoped settings. */
export function FolderSettingsIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.25 5.25A1.75 1.75 0 014 3.5h2.8l1.2 1.5H14A1.75 1.75 0 0115.75 6.75v6.5A1.75 1.75 0 0114 15H4a1.75 1.75 0 01-1.75-1.75v-8z" />
      <path d="M5.75 8.75h6.5M5.75 11.75h6.5" />
      <circle cx="8" cy="8.75" r="1" />
      <circle cx="10.75" cy="11.75" r="1" />
    </svg>
  );
}
