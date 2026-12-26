import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { GatewayClient } from '../../src/renderer/api/gatewayClient';
import { TurnLimitsSettingsCard } from '../../src/renderer/components/settings/TurnLimitsSettingsCard';

afterEach(() => {
  cleanup();
});

const answer = (verdictTurnMinutes: number): Response =>
  Response.json({ verdictTurnMinutes, defaultVerdictTurnMinutes: 40, minMinutes: 10, maxMinutes: 100 });

it('stays locked until loaded, refuses a value outside the answered bounds, and sends one integer', async () => {
  const user = userEvent.setup();
  const puts: unknown[] = [];
  let finishLoad: (response: Response) => void = () => undefined;
  const client = new GatewayClient({
    baseUrl: 'https://gw.test',
    fetchImpl: (_input, init) => {
      if (init?.method !== 'PUT') {
        return new Promise((resolve) => {
          finishLoad = resolve;
        });
      }
      puts.push(init.body);
      return Promise.resolve(answer(100));
    },
  });
  render(<TurnLimitsSettingsCard client={client} />);
  const input = screen.getByTestId('turn-limits-minutes-input');
  const save = screen.getByTestId('save-turn-limits-btn');
  expect([input, save].every((control) => control.hasAttribute('disabled'))).toBe(true);

  await waitFor(() => {
    finishLoad(answer(50));
    expect(input.hasAttribute('disabled')).toBe(false);
  });

  for (const refused of ['101', '9', '50.5']) {
    await user.clear(input);
    await user.type(input, refused);
    await user.click(save);
    expect(screen.getByTestId('turn-limits-error').textContent).toContain('100');
  }
  expect(puts).toEqual([]);

  await user.clear(input);
  await user.type(input, '100');
  await user.click(save);
  await screen.findByRole('status');
  expect(puts).toEqual(['{"verdictTurnMinutes":100}']);
});

it('ignores the answer of a save sent through a client that was replaced', async () => {
  const user = userEvent.setup();
  let finishSave: (response: Response) => void = () => undefined;
  const oldClient = new GatewayClient({
    baseUrl: 'https://old.test',
    fetchImpl: (_input, init) =>
      init?.method === 'PUT'
        ? new Promise((resolve) => {
            finishSave = resolve;
          })
        : Promise.resolve(answer(30)),
  });
  const newClient = new GatewayClient({
    baseUrl: 'https://new.test',
    fetchImpl: () => Promise.resolve(answer(90)),
  });
  const { rerender } = render(<TurnLimitsSettingsCard client={oldClient} />);
  await screen.findByDisplayValue('30');
  await user.click(screen.getByTestId('save-turn-limits-btn'));

  rerender(<TurnLimitsSettingsCard client={newClient} />);
  await screen.findByDisplayValue('90');
  await act(async () => {
    finishSave(answer(30));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(screen.getByDisplayValue('90').hasAttribute('disabled')).toBe(false);
  expect(screen.queryByRole('status')).toBeNull();
});
