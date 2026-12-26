export interface MonolineIconProps {
  readonly className?: string | undefined;
}

export interface OrchestrationModeIconProps extends MonolineIconProps {
  readonly active?: boolean | undefined;
  readonly burstKey?: number | undefined;
}

export interface StarIconProps extends MonolineIconProps {
  readonly filled?: boolean | undefined;
}

const DEFAULT_ICON_CLASS = 'w-4 h-4 shrink-0';

export function iconClass(className: string | undefined): string {
  return className ?? DEFAULT_ICON_CLASS;
}
