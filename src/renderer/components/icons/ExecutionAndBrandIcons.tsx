import { useId, type ReactElement } from 'react';
import {
  iconClass,
  type MonolineIconProps,
  type OrchestrationModeIconProps,
} from './iconTypes';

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

export function GitBranchForkIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="4.5" cy="3.5" r="1.5" />
      <circle cx="11.5" cy="3.5" r="1.5" />
      <circle cx="4.5" cy="12.5" r="1.5" />
      <path d="M4.5 5v6" />
      <path d="M11.5 5v1.25A2.75 2.75 0 018.75 9H6.5A2 2 0 004.5 11" />
    </svg>
  );
}

/** Monoline spark icon denoting automatic role-characteristic model matching. */
export function AutoSparkIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 2.2 9.45 6.05 13.3 7.5 9.45 8.95 8 12.8 6.55 8.95 2.7 7.5 6.55 6.05 8 2.2Z" />
      <path d="M12.5 2.3v2M11.5 3.3h2" />
    </svg>
  );
}

export function PlayIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 3.5l7.5 4.5L5 12.5V3.5z" />
    </svg>
  );
}

export function PauseIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <path d="M5.5 3.75v8.5M10.5 3.75v8.5" />
    </svg>
  );
}

export function StopSquareIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.75" fill="currentColor" fillOpacity="0.18" />
    </svg>
  );
}

export function RefreshIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13.25 8a5.25 5.25 0 11-1.4-3.57" />
      <path d="M13.5 2.75v2.75h-2.75" />
    </svg>
  );
}

export function CodexBadgeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="9 2.2 14.8 5.6 14.8 12.4 9 15.8 3.2 12.4 3.2 5.6" />
      <path d="M6.8 7.5L8.6 9l-1.8 1.5M9.6 10.5h1.8" />
    </svg>
  );
}

export function ClaudeBadgeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" aria-hidden="true">
      <path d="M9 9 3 5.6M9 9 5.5 15.1M9 9 15.7 8.3M9 9 7.8 2.2M9 9l4.2 5.7M9 9l3.6-5.5M9 9 2.3 11" />
    </svg>
  );
}

export function GeminiBadgeIcon({ className }: MonolineIconProps): ReactElement {
  return (
    <svg className={iconClass(className)} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinejoin="round" aria-hidden="true">
      <path d="M9 2.2C9.65 6.1 11.9 8.35 15.8 9 11.9 9.65 9.65 11.9 9 15.8 8.35 11.9 6.1 9.65 2.2 9 6.1 8.35 8.35 6.1 9 2.2Z" />
    </svg>
  );
}

export function AntigravityBadgeIcon({ className }: MonolineIconProps): ReactElement {
  const assetId = useId();
  const markPath =
    'M85.973 89.344c5.25 3.937 13.125 1.312 5.907-5.906-21.657-21-17.063-78.75-43.97-78.75-26.905 0-22.312 57.75-43.968 78.75-7.875 7.874.656 9.843 5.906 5.906C30.192 75.563 28.88 51.28 47.911 51.28c19.031 0 17.719 24.282 38.062 38.063Z';
  return (
    <svg className={iconClass(className)} viewBox="0 0 96 96" fill="none" aria-hidden="true">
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
