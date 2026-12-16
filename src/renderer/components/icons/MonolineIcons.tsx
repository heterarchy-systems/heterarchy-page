import { useId, type ReactElement } from 'react';

export interface MonolineIconProps {
  readonly className?: string | undefined;
}

const DEFAULT_ICON_CLASS = 'w-4 h-4 shrink-0';

function iconClass(className: string | undefined): string {
  return className ?? DEFAULT_ICON_CLASS;
}

/** Codex closed folder icon with horizontal top divider bar. */
export function FolderClosedIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.25 5.25A1.75 1.75 0 014 3.5h2.9a1.5 1.5 0 011.06.44l1.12 1.12H14A1.75 1.75 0 0115.75 6.8v6.45A1.75 1.75 0 0114 15H4a1.75 1.75 0 01-1.75-1.75V5.25z" />
      <line x1="2.25" y1="7.25" x2="15.75" y2="7.25" />
    </svg>
  );
}

/** Codex open folder icon with balanced parallel front leaf and clean non-overlapping strokes. */
export function FolderOpenIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.25 13.5V5.25A1.75 1.75 0 014 3.5h2.9a1.5 1.5 0 011.06.44l1.12 1.12H13.5A1.5 1.5 0 0115 6.56v1.94" />
      <path d="M2.45 14.35l1.35-4.95a1.25 1.25 0 011.21-.9h9.74a1.05 1.05 0 011.01 1.32l-1.26 4.62A1.45 1.45 0 0113.1 15H3.5a1.05 1.05 0 01-1.05-.65z" />
    </svg>
  );
}

export function SidebarToggleIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="3" width="13" height="12" rx="2" />
      <line x1="6.8" y1="3" x2="6.8" y2="15" />
    </svg>
  );
}

export function WorkspaceToggleIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="3" width="13" height="12" rx="2" />
      <line x1="11.2" y1="3" x2="11.2" y2="15" />
    </svg>
  );
}

export function HomeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 7.5L9 3l6 4.5v6.5a1 1 0 01-1 1h-3.5v-4h-3v4H4a1 1 0 01-1-1V7.5z" />
    </svg>
  );
}

export function DiscussionIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8.7 11.8H6l-2.3 1.8v-1.9a3.7 3.7 0 0 1 .7-7.4h4.3a3.75 3.75 0 0 1 0 7.5Z" />
      <path d="M12.4 7h.9a3.2 3.2 0 0 1 .7 6.3V15l-2.2-1.6H9.9" />
    </svg>
  );
}

export function ScheduledIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="9" r="5.75" />
      <path d="M9 5.75V9l2.25 1.5" />
    </svg>
  );
}

export function PlusIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M9 4v10M4 9h10" />
    </svg>
  );
}

export function SkillsLayersIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 2.5L2.5 6 9 9.5 15.5 6 9 2.5z" />
      <path d="M2.5 9.5L9 13l6.5-3.5M2.5 12.8L9 16.3l6.5-3.5" />
    </svg>
  );
}

export function ProfilesIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="6.2" r="2.8" />
      <path d="M3.8 14.8c0-2.5 2.3-4.3 5.2-4.3s5.2 1.8 5.2 4.3" />
    </svg>
  );
}

export function SearchIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="7" cy="7" r="4.2" />
      <path d="M10.2 10.2L13.5 13.5" />
    </svg>
  );
}

/**
 * Animated web-information scanner icon: wireframe globe + scanline + signal nodes + roving loupe.
 */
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
      {/* Concentric radar lock ring emitted on search activation */}
      <circle className="web-search-radar-ring" cx="7.6" cy="8.2" r="5.2" />

      {/* Wireframe knowledge globe */}
      <g className="web-search-globe">
        <circle cx="7.6" cy="8.2" r="5.1" />
        <path d="M2.7 8.2h9.8" />
        <ellipse cx="7.6" cy="8.2" rx="2.4" ry="5.1" />
      </g>

      {/* Horizontal telemetry scanline sweeping across globe meridians */}
      <line className="web-search-scan-beam" x1="3.2" y1="8.2" x2="12" y2="8.2" />

      {/* Discovered web source coordinate nodes */}
      <circle className="web-search-node web-search-node-1" cx="5.6" cy="6.1" r="0.95" />
      <circle className="web-search-node web-search-node-2" cx="9.4" cy="6.7" r="0.95" />
      <circle className="web-search-node web-search-node-3" cx="6.7" cy="10.2" r="0.95" />

      {/* Roving magnifying loupe */}
      <g className="web-search-loupe">
        <circle
          className="web-search-loupe-lens"
          cx="12.2"
          cy="11.9"
          r="2.75"
        />
        <path d="M14.2 13.9L16.35 16.05" />
      </g>
    </svg>
  );
}

export function NewChatPencilIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8.5 3.5H4A1.5 1.5 0 002.5 5v7A1.5 1.5 0 004 13.5h7a1.5 1.5 0 001.5-1.5V7.5" />
      <path d="M12.2 2.8a1.2 1.2 0 011.7 1.7L8.5 9.9l-2.3.5.5-2.3 5.5-5.3z" />
    </svg>
  );
}

export function ShieldIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.2L3.2 4.2v3.6c0 3.1 2 5.3 4.8 6.2 2.8-.9 4.8-3.1 4.8-6.2V4.2L8 2.2z" />
    </svg>
  );
}

export function ArrowUpIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 12.5v-9M4.5 7L8 3.5 11.5 7" />
    </svg>
  );
}

export function ArrowRightIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2 6h8M7 3l3 3-3 3" />
    </svg>
  );
}

export function CheckIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 8.5l3 3 6-6.5" />
    </svg>
  );
}

export function CloseIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

export function TerminalIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2.75" width="12" height="10.5" rx="2" />
      <path d="M5 6.5l2 1.75L5 10" />
      <path d="M8.5 10h2.5" />
    </svg>
  );
}

export function AlertIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M8 4.5v4M8 11.2v.3" />
      <circle cx="8" cy="8" r="5.5" />
    </svg>
  );
}

export function ChevronDownIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 5.25L7 8.75l3.5-3.5" />
    </svg>
  );
}

export function ChevronRightIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5.25 3.5L8.75 7l-3.5 3.5" />
    </svg>
  );
}

export interface OrchestrationModeIconProps extends MonolineIconProps {
  readonly active?: boolean | undefined;
  readonly burstKey?: number | undefined;
}

export function GitBranchIcon({
  className,
  active = false,
  burstKey = 0,
}: OrchestrationModeIconProps): ReactElement {
  return (
    <svg
      key={burstKey > 0 ? `dag-flow-${String(burstKey)}` : undefined}
      className={`dag-flow-icon ${iconClass(className)}`}
      data-active={active ? 'true' : 'false'}
      data-burst={burstKey > 0 ? 'true' : 'false'}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path className="dag-flow-trunk" pathLength={1} d="M5 5.5v5" />
      <path className="dag-flow-branch" pathLength={1} d="M5 10.5c0-2.2 6.5-1.2 6.5-3" />
      <circle className="dag-flow-node dag-flow-node-1" cx="5" cy="4" r="1.5" />
      <circle className="dag-flow-node dag-flow-node-2" cx="5" cy="12" r="1.5" />
      <circle className="dag-flow-node dag-flow-node-3" cx="11.5" cy="6" r="1.5" />
    </svg>
  );
}

/** Monoline spark icon denoting automatic role-characteristic model matching. */
export function AutoSparkIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.2 9.45 6.05 13.3 7.5 9.45 8.95 8 12.8 6.55 8.95 2.7 7.5 6.55 6.05 8 2.2Z" />
      <path d="M12.5 2.3v2M11.5 3.3h2" />
    </svg>
  );
}

export function StepStartIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 4v8M11.5 4L6.5 8l5 4V4z" />
    </svg>
  );
}

export function PlayIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 3.5l7.5 4.5L5 12.5V3.5z" />
    </svg>
  );
}

export function PauseIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M5.5 3.75v8.5M10.5 3.75v8.5" />
    </svg>
  );
}

export function StopSquareIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.75" fill="currentColor" fillOpacity="0.18" />
    </svg>
  );
}

export function RefreshIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M13.25 8a5.25 5.25 0 11-1.4-3.57" />
      <path d="M13.5 2.75v2.75h-2.75" />
    </svg>
  );
}

export function SettingsIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="9" r="2.35" />
      <path d="M9 2.6v1.5M9 13.9v1.5M2.6 9h1.5M13.9 9h1.5M4.47 4.47l1.06 1.06M12.47 12.47l1.06 1.06M13.53 4.47l-1.06 1.06M5.53 12.47l-1.06 1.06" />
    </svg>
  );
}

export function ArrowLeftIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.5 8h-9M7 4.5L3.5 8 7 11.5" />
    </svg>
  );
}

export function CodexBadgeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="9 2.2 14.8 5.6 14.8 12.4 9 15.8 3.2 12.4 3.2 5.6" />
      <path d="M6.8 7.5L8.6 9l-1.8 1.5M9.6 10.5h1.8" />
    </svg>
  );
}

export function ClaudeBadgeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M9 9 3 5.6M9 9 5.5 15.1M9 9 15.7 8.3M9 9 7.8 2.2M9 9l4.2 5.7M9 9l3.6-5.5M9 9 2.3 11" />
    </svg>
  );
}

export function GeminiBadgeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 2.2C9.65 6.1 11.9 8.35 15.8 9 11.9 9.65 9.65 11.9 9 15.8 8.35 11.9 6.1 9.65 2.2 9 6.1 8.35 8.35 6.1 9 2.2Z" />
    </svg>
  );
}

export function AntigravityBadgeIcon({ className }: MonolineIconProps): ReactElement {
  const assetId = useId();
  const markPath =
    'M85.973 89.344c5.25 3.937 13.125 1.312 5.907-5.906-21.657-21-17.063-78.75-43.97-78.75-26.905 0-22.312 57.75-43.968 78.75-7.875 7.874.656 9.843 5.906 5.906C30.192 75.563 28.88 51.28 47.911 51.28c19.031 0 17.719 24.282 38.062 38.063Z';
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`${assetId}-mark`}>
          <path d={markPath} />
        </clipPath>
        <radialGradient id={`${assetId}-yellow`} cx="0" cy="0" r="1" gradientTransform="translate(33 5) rotate(70) scale(49 45)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE432" />
          <stop offset="1" stopColor="#FFE432" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${assetId}-red`} cx="0" cy="0" r="1" gradientTransform="translate(82 5) rotate(128) scale(55 51)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FC413D" />
          <stop offset="1" stopColor="#FC413D" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${assetId}-green`} cx="0" cy="0" r="1" gradientTransform="translate(4 36) rotate(23) scale(57 48)" gradientUnits="userSpaceOnUse">
          <stop stopColor="#00B95C" />
          <stop offset="1" stopColor="#00B95C" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${assetId}-mark)`}>
        <path d={markPath} fill="#3186FF" />
        <rect width="96" height="96" fill={`url(#${assetId}-yellow)`} />
        <rect width="96" height="96" fill={`url(#${assetId}-green)`} />
        <rect width="96" height="96" fill={`url(#${assetId}-red)`} />
      </g>
    </svg>
  );
}

export function PackageBoxIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 2.2L15 5.5v7L9 15.8 3 12.5v-7L9 2.2z" />
      <path d="M3 5.5L9 8.8l6-3.3M9 8.8v7" />
    </svg>
  );
}

/** Organization hierarchy tree: top node branching into two child nodes and leaves. */
export function OrganizationHierarchyIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6.75" y="1.9" width="4.5" height="3.4" rx="1" />
      <path d="M9 5.3v2.6M4.25 10.4V7.9h9.5v2.5" />
      <rect x="2" y="10.4" width="4.5" height="3.2" rx="1" />
      <rect x="11.5" y="10.4" width="4.5" height="3.2" rx="1" />
      <path d="M4.25 13.6v1.1M13.75 13.6v1.1M2.9 14.7h2.7M12.4 14.7h2.7" />
    </svg>
  );
}

export function TrashIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.75 4.25h10.5M6.25 4.25V2.9a.65.65 0 01.65-.65h2.2a.65.65 0 01.65.65v1.35" />
      <path d="M4.1 4.25l.65 8.5a1.2 1.2 0 001.2 1.1h4.1a1.2 1.2 0 001.2-1.1l.65-8.5" />
      <path d="M6.75 7v4.25M9.25 7v4.25" />
    </svg>
  );
}

export interface StarIconProps extends MonolineIconProps {
  readonly filled?: boolean | undefined;
}

export function StarIcon({ className, filled = false }: StarIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.25l1.78 3.6 3.97.58-2.87 2.8.68 3.96L8 11.32l-3.56 1.87.68-3.96-2.87-2.8 3.97-.58L8 2.25z" />
    </svg>
  );
}

export function EditPencilIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11.1 2.65a1.3 1.3 0 011.84 1.84L5.6 11.83l-2.6.67.67-2.6 7.43-7.25z" />
      <path d="M9.9 3.85l1.84 1.84" />
    </svg>
  );
}

export function HorizontalExpandIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.25 3.5v9M13.75 3.5v9" />
      <path d="M4.5 8h7" />
      <path d="M6.25 6.25L4.5 8l1.75 1.75M9.75 6.25L11.5 8l-1.75 1.75" />
    </svg>
  );
}

export function CopyIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
      <path d="M3.5 10.5H3a1.25 1.25 0 01-1.25-1.25V3A1.25 1.25 0 013 1.75h6.25A1.25 1.25 0 0110.5 3v.5" />
    </svg>
  );
}

export function GitBranchForkIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="11.5" cy="3.5" r="1.5" />
      <circle cx="4.5" cy="12.5" r="1.5" />
      <path d="M4.5 5v6" />
      <path d="M11.5 5v1.25A2.75 2.75 0 018.75 9H6.5A2 2 0 004.5 11" />
    </svg>
  );
}

export function BellIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.25 9.75V6.5a4.25 4.25 0 10-8.5 0v3.25l-1.25 1.75h11l-1.25-1.75z" />
      <path d="M6.5 12.75a1.5 1.5 0 003 0" />
    </svg>
  );
}

export function ArchiveBookIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.25 2.5h8.25a1.5 1.5 0 011.5 1.5v9.5H4.5a1.5 1.5 0 01-1.5-1.5V2.75a.25.25 0 01.25-.25z" />
      <path d="M3 11.25h10" />
      <path d="M5.75 5.5h4.5M5.75 8h3.25" />
    </svg>
  );
}

export function PlanCheckIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="2.5" width="10" height="11.25" rx="1.75" />
      <path d="M5.5 6l1.25 1.25L9 5M5.5 10.25h5M10.5 6.25h1" />
    </svg>
  );
}

export function DownloadFileIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 2.5v7.25M5.25 7.25L8 10l2.75-2.75" />
      <path d="M2.75 11.25v1.5a1 1 0 001 1h8.5a1 1 0 001-1v-1.5" />
    </svg>
  );
}

export function ExternalLinkIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9.5 2.75h3.75V6.5" />
      <path d="M7.5 8.5l5.75-5.75" />
      <path d="M12.5 9.25v3a1.25 1.25 0 01-1.25 1.25H3.75A1.25 1.25 0 012.5 12.25v-7.5A1.25 1.25 0 013.75 3.5h3" />
    </svg>
  );
}

export function BanSlashCircleIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="5.75" />
      <path d="M3.95 3.95l8.1 8.1" />
    </svg>
  );
}

export function ImageIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="1.75" />
      <circle cx="5.75" cy="6" r="1" />
      <path d="M2.75 11.25l3.25-3 2.5 2.25 2.25-2 2.5 2.5" />
    </svg>
  );
}

export function InboxIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 9.25l1.4-5.5A1.2 1.2 0 015.07 2.85h5.86a1.2 1.2 0 011.17.9l1.4 5.5" />
      <path d="M2.5 9.25v3a1.25 1.25 0 001.25 1.25h8.5a1.25 1.25 0 001.25-1.25v-3h-3.3a1.5 1.5 0 01-1.34.83H7.14a1.5 1.5 0 01-1.34-.83H2.5z" />
    </svg>
  );
}

/** Crisp 1.6-stroke folder + horizontal sliders icon for project-scoped settings. */
export function FolderSettingsIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.25 5.25A1.75 1.75 0 014 3.5h2.8l1.2 1.5H14A1.75 1.75 0 0115.75 6.75v6.5A1.75 1.75 0 0114 15H4a1.75 1.75 0 01-1.75-1.75v-8z" />
      <path d="M5.75 8.75h6.5M5.75 11.75h6.5" />
      <circle cx="8" cy="8.75" r="1" />
      <circle cx="10.75" cy="11.75" r="1" />
    </svg>
  );
}

/** Monoline person + minus glyph for removing a member from a team (distinct from panel close X). */
export function UserMinusIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="7.25" cy="6" r="2.6" />
      <path d="M2.5 14.5c0-2.35 2.13-4.1 4.75-4.1s4.75 1.75 4.75 4.1" />
      <line x1="12.5" y1="8.75" x2="16" y2="8.75" />
    </svg>
  );
}

/** Counter-clockwise undo arrow for instant member restoration. */
export function UndoRotateIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg
      className={iconClass(className)}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 7.25h6.75a4.25 4.25 0 110 8.5H6.5" />
      <path d="M6.25 4.5L3.5 7.25 6.25 10" />
    </svg>
  );
}
