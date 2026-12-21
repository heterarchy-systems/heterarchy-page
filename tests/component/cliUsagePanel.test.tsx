import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CliQuotasResponse } from '../../src/renderer/api/types';
import { CliUsagePanel } from '../../src/renderer/components/common/CliUsagePanel';

afterEach(() => cleanup());

describe('CLI usage panel', () => {
  it('renders a provider-reported weekly window and keeps unknown observation time explicit', () => {
    const data: CliQuotasResponse = {
      codexState: 'available',
      primary: { usedPercent: 58, durationMinutes: 10_080, resetsAtSec: 1_796_155_740 },
      secondary: null,
      codexObservedAtMs: 123_000,
      codexAccountObservedAtMs: Date.now() - 30_000,
      codexRateLimit: null,
      codexErrorCode: null,
      codexIssue: null,
      antigravity: null,
      claude: null,
      observedAtMs: null,
    };

    render(<CliUsagePanel data={data} busy={false} error={null} onRefresh={() => undefined} />);

    expect(screen.getByText('7일')).toBeTruthy();
    expect(screen.getAllByRole('progressbar').map((bar) => bar.getAttribute('aria-valuenow')))
      .toEqual(['42', '42']);
    expect(screen.getAllByText('관측 시각 미보고')).toHaveLength(1);
    expect(screen.getByText('방금 확인')).toBeTruthy();
  });

  it('shows provider-local errors while retaining healthy provider usage', () => {
    const data: CliQuotasResponse = {
      codexState: 'unavailable',
      primary: null,
      secondary: null,
      codexObservedAtMs: null,
      codexRateLimit: null,
      codexErrorCode: null,
      codexIssue: 'invalid',
      antigravity: null,
      claude: {
        state: 'available',
        windows: [{ bucket: 'all_models', durationMinutes: 10_080, usedPercent: 62, resetsAtSec: null }],
        observedAtMs: 1_796_155_740_000,
        issue: null,
      },
      observedAtMs: 1_796_155_740_000,
    };

    render(<CliUsagePanel data={data} busy={false} error={null} onRefresh={() => undefined} />);

    expect(screen.getByText('잘못된 제공자 응답')).toBeTruthy();
    expect(screen.getAllByRole('progressbar').map((bar) => bar.getAttribute('aria-valuenow')))
      .toEqual(['38', '38']);
  });

  it('does not use the passive Codex run time as numeric window freshness when account time is null', () => {
    const now = Date.now();
    const data: CliQuotasResponse = {
      codexState: 'available',
      primary: { usedPercent: 25, durationMinutes: 10_080, resetsAtSec: null },
      secondary: null,
      codexObservedAtMs: now - 30_000,
      codexAccountObservedAtMs: null,
      codexRateLimit: null,
      codexErrorCode: null,
      codexIssue: null,
      antigravity: null,
      claude: null,
      observedAtMs: now,
    };

    render(<CliUsagePanel data={data} busy={false} error={null} onRefresh={() => undefined} />);

    expect(screen.getAllByText('관측 시각 미보고')).toHaveLength(1);
    expect(screen.getByText('방금 확인')).toBeTruthy();
  });
});
