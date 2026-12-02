import type { ReactElement } from 'react';
import type { ModelProviderFamilyTab } from '../../config/modelCatalog';
import {
  AntigravityBadgeIcon,
  ClaudeBadgeIcon,
  CodexBadgeIcon,
} from '../icons/MonolineIcons';

export function ProviderBadgeIcon({
  provider,
  className = 'w-3.5 h-3.5',
}: {
  readonly provider: ModelProviderFamilyTab;
  readonly className?: string;
}): ReactElement {
  if (provider === 'codex') {
    return <CodexBadgeIcon className={className} />;
  }
  if (provider === 'claude') {
    return <ClaudeBadgeIcon className={className} />;
  }
  return <AntigravityBadgeIcon className={className} />;
}
