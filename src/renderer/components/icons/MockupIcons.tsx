import type { ReactElement } from 'react';

interface MockupIconProps {
  readonly className?: string | undefined;
}

export function LayoutMockupIcon({ className }: MockupIconProps): ReactElement {
  return (
    <svg
      className={className ?? 'size-4'}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2.5" width="12" height="11" rx="1.75" />
      <path d="M2 5.75h12" />
      <path d="M6.25 5.75v7.75" />
      <path d="M8.5 8.5h3.25M8.5 10.75h2.25" />
    </svg>
  );
}

export function ColumnsCompareIcon({ className }: MockupIconProps): ReactElement {
  return (
    <svg
      className={className ?? 'size-4'}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2" y="2.75" width="5" height="10.5" rx="1.25" />
      <rect x="9" y="2.75" width="5" height="10.5" rx="1.25" />
    </svg>
  );
}
