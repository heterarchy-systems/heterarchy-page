import { useEffect } from 'react';
import type { RailDestination } from '../components/rail/LeftIconRail';
import { isMasterDetailView } from './navigationLayout';

export interface GlobalNavigationShortcutParams {
  readonly activeView: RailDestination;
  readonly hasSelectedProject: boolean;
  readonly onToggleCommandPalette: () => void;
  readonly onToggleSidebar: () => void;
  readonly onNavigate: (view: RailDestination) => void;
}

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

const DIGIT_PROJECT_VIEWS: Readonly<Record<string, RailDestination>> = {
  '1': 'home',
  '2': 'thread',
  '3': 'discussion',
  '4': 'executions',
  '5': 'scheduled',
  '6': 'organization',
  '7': 'project_settings',
};

/**
 * Registers global desktop navigation shortcuts:
 * - `⌘K` / `Ctrl+K`: toggle Quick Jump Command Palette
 * - `⌘B` / `Ctrl+B`: toggle contextual 2nd-column panel (Master–Detail modes only)
 * - `⌘0`: 1-click return to Start Screen (`ProjectGateView`)
 * - `⌘I` / `⌘N`: jump to Decision Inbox / Notifications Triage
 * - `⌘1`..`⌘6`: jump to workspace modes when a project is active
 */
export function useGlobalNavigationShortcuts(params: GlobalNavigationShortcutParams): void {
  const {
    activeView,
    hasSelectedProject,
    onToggleCommandPalette,
    onToggleSidebar,
    onNavigate,
  } = params;

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        onToggleCommandPalette();
        return;
      }
      if (key === 'b') {
        if (isMasterDetailView(activeView)) {
          event.preventDefault();
          onToggleSidebar();
        }
        return;
      }
      if (isTypingElement(event.target)) {
        return;
      }
      if (key === '0') {
        event.preventDefault();
        onNavigate('workspaces');
        return;
      }
      if (key === 'i') {
        event.preventDefault();
        onNavigate('inbox');
        return;
      }
      if (key === 'n') {
        event.preventDefault();
        onNavigate('notifications');
        return;
      }
      const digitView = DIGIT_PROJECT_VIEWS[key];
      if (digitView !== undefined && hasSelectedProject) {
        event.preventDefault();
        onNavigate(digitView);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeView, hasSelectedProject, onNavigate, onToggleCommandPalette, onToggleSidebar]);
}
