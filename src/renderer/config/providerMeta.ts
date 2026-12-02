import type { ModelProviderFamilyTab } from './modelCatalog';

export interface ProviderTabOption {
  readonly id: ModelProviderFamilyTab;
  readonly label: string;
}

export const ONBOARDING_PROVIDER_TABS: readonly ProviderTabOption[] = [
  { id: 'codex', label: 'Codex (OpenAI)' },
  { id: 'agy', label: 'Antigravity (AGY)' },
  { id: 'claude', label: 'Claude Code' },
];
