import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LanguageSettingsCard } from '../../src/renderer/components/center/LanguageSettingsCard';
import { setFontScale } from '../../src/renderer/config/uiFontScale';
import { LeftIconRail } from '../../src/renderer/components/rail/LeftIconRail';
import { i18n } from '../../src/renderer/i18n';
import { en } from '../../src/renderer/i18n/resources/en';
import { ko } from '../../src/renderer/i18n/resources/ko';

function flatten(tree: object, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const key of Object.keys(tree)) {
    const value: unknown = Reflect.get(tree, key);
    const path = prefix.length > 0 ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out.set(path, value);
    } else if (typeof value === 'object' && value !== null) {
      for (const [nested, text] of flatten(value, path)) out.set(nested, text);
    }
  }
  return out;
}

function placeholders(text: string): readonly string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1] ?? '').sort();
}

afterEach(async () => {
  cleanup();
  setFontScale(100);
  window.localStorage.clear();
  await i18n.changeLanguage('ko');
});

describe('UI language and font scale boundaries', () => {
  it('keeps identical key sets and interpolation placeholders across ko and en', () => {
    const english = flatten(en);
    const korean = flatten(ko);
    expect([...korean.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of english) {
      expect(placeholders(korean.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('switches rendered labels, persists the choice, and updates <html lang>', async () => {
    const user = userEvent.setup();
    render(
      <>
        <LeftIconRail
          activeView="thread"
          projectName="test-project"
          sidebarOpen
          gatewayHealth="online"
          quotaUsage={{ data: null, busy: false, error: null, refresh: vi.fn() }}
          onSelectView={vi.fn()}
          onOpenHealthPanel={vi.fn()}
        />
        <LanguageSettingsCard />
      </>,
    );
    expect(within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('button', { name: '스케줄' })).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'English' }));
    expect(within(screen.getByRole('navigation', { name: 'Primary navigation' })).getByRole('button', { name: 'Schedules' })).toBeTruthy();
    expect(window.localStorage.getItem('heterarchy.ui.locale')).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('clamps and snaps a stored scale to the supported 5% grid on load', async () => {
    const cases = [
      { stored: 'not-a-number', cssVar: '14.25px', afterStepDown: '95' },
      { stored: '1000', cssVar: '18.52px', afterStepDown: '125' },
      { stored: '103', cssVar: '14.96px', afterStepDown: '100' },
    ] as const;
    for (const { stored, cssVar, afterStepDown } of cases) {
      window.localStorage.setItem('heterarchy.ui.fontScale', stored);
      vi.resetModules();
      const fresh = await import('../../src/renderer/config/uiFontScale');
      expect(document.documentElement.style.getPropertyValue('--ui-font-size'), stored).toBe(cssVar);
      fresh.stepFontScale(-1);
      expect(window.localStorage.getItem('heterarchy.ui.fontScale'), stored).toBe(afterStepDown);
    }
  });
});
