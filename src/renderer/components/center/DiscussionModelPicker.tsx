import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useMemo, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EXECUTION_MODEL_FAMILIES,
  isExecutionModelModeAllowed,
} from '../../config/executionModelMode';
import type { ModelAvailability } from '../../config/modelAvailability';
import { useModelCatalog, type BenchmarkModelSpec } from '../../config/modelCatalog';
import {
  CheckIcon,
  ChevronDownIcon,
  ClaudeBadgeIcon,
  CodexBadgeIcon,
  GeminiBadgeIcon,
  ProfilesIcon,
} from '../icons/MonolineIcons';

/** `label` is a brand name; `null` marks the translated "other" bucket. */
const MODEL_GROUPS = {
  gpt: { label: 'GPT', Icon: CodexBadgeIcon },
  gemini: { label: 'Gemini', Icon: GeminiBadgeIcon },
  claude: { label: 'Claude', Icon: ClaudeBadgeIcon },
  other: { label: null, Icon: ProfilesIcon },
};

function modelGroup(modelId: string): keyof typeof MODEL_GROUPS {
  return (
    EXECUTION_MODEL_FAMILIES.find((family) => isExecutionModelModeAllowed(family, modelId)) ??
    'other'
  );
}

const MODEL_FAMILY_ORDER = [...EXECUTION_MODEL_FAMILIES, 'other' as const];

interface DiscussionModelPickerProps {
  readonly label: string;
  readonly model: BenchmarkModelSpec;
  readonly disabled: boolean;
  readonly availabilityMap?: ReadonlyMap<string, ModelAvailability> | undefined;
  readonly onChange: (model: BenchmarkModelSpec) => void;
}

function AvailabilityBadge({
  availability,
}: {
  readonly availability: ModelAvailability | undefined;
}): ReactElement | null {
  if (availability === undefined || availability.badgeLabel === null) {
    return null;
  }
  if (!availability.usable) {
    return (
      <span
        data-availability={availability.status}
        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--error)]/30 bg-[var(--error-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--error)] tabular-nums"
      >
        <span className="size-1.5 rounded-full bg-[var(--error)]" />
        <span>{availability.badgeLabel}</span>
      </span>
    );
  }
  if (availability.status === 'low') {
    return (
      <span
        data-availability="low"
        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--warning)] tabular-nums"
      >
        <span className="size-1.5 rounded-full bg-[var(--warning)]" />
        <span>{availability.badgeLabel}</span>
      </span>
    );
  }
  return (
    <span
      data-availability="available"
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--success)]/25 bg-[var(--success-soft)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--success)] tabular-nums"
    >
      <span className="size-1.5 rounded-full bg-[var(--success)]" />
      <span>{availability.badgeLabel}</span>
    </span>
  );
}

export function DiscussionModelPicker({
  label,
  model,
  disabled,
  availabilityMap,
  onChange,
}: DiscussionModelPickerProps): ReactElement {
  const { t } = useTranslation();
  const modelCatalog = useModelCatalog();
  const groupedModels = useMemo(
    () =>
      MODEL_FAMILY_ORDER.map((family) => ({
        ...MODEL_GROUPS[family],
        family,
        models: modelCatalog.models.filter((item) => modelGroup(item.id) === family),
      })),
    [modelCatalog.models],
  );
  const { Icon } = MODEL_GROUPS[modelGroup(model.id)];
  const currentAvailability = availabilityMap?.get(model.id);
  const currentBlocked = currentAvailability !== undefined && !currentAvailability.usable;

  const usableGroups = groupedModels.map((group) => ({
    ...group,
    label: group.label ?? t('discussionRoom.modelPicker.otherGroup'),
    models: group.models.filter((option) => availabilityMap?.get(option.id)?.usable !== false),
  })).filter((group) => group.models.length > 0);

  const unavailableModels = modelCatalog.models.filter(
    (option) => availabilityMap?.get(option.id)?.usable === false,
  );

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild disabled={disabled}>
        <button
          type="button"
          aria-label={t('discussionRoom.modelPicker.triggerLabel', { label, model: model.displayName })}
          data-model-usable={currentBlocked ? 'false' : 'true'}
          className={`flex min-h-9 w-full min-w-0 items-center gap-2 rounded-lg border bg-[var(--card)] px-2.5 text-left text-xs font-medium hover:bg-[var(--secondary)] focus-visible:outline-2 focus-visible:outline-[var(--link)] data-[state=open]:border-[var(--link)] disabled:opacity-60 ${
            currentBlocked ? 'border-[var(--error)]/60' : 'border-[var(--card-border)]'
          }`}
        >
          <Icon className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{model.displayName}</span>
          <AvailabilityBadge availability={currentAvailability} />
          <ChevronDownIcon className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] w-[max(var(--radix-dropdown-menu-trigger-width),17.5rem)] max-w-[var(--radix-dropdown-menu-content-available-width)] overflow-y-auto overscroll-contain rounded-xl border border-[var(--card-border)] bg-[var(--card)] p-1.5 text-[var(--foreground)] shadow-[var(--shadow-floating)]"
        >
          <DropdownMenu.RadioGroup
            value={model.id}
            onValueChange={(modelId) => {
              const next = modelCatalog.modelsById.get(modelId);
              if (next !== undefined && availabilityMap?.get(next.id)?.usable !== false) {
                onChange(next);
              }
            }}
          >
            {unavailableModels.length > 0 && usableGroups.length > 0 ? (
              <div className="px-2 pt-0.5 pb-1 text-[11px] font-semibold tracking-wide text-[var(--success)]">
                {t('discussionRoom.modelPicker.available')}
              </div>
            ) : null}

            {usableGroups.map(({ label: groupLabel, family, Icon: GroupIcon, models }) => (
              <DropdownMenu.Group
                key={family}
                aria-label={groupLabel}
                className="py-0.5 [&+&]:mt-1 [&+&]:border-t [&+&]:border-[var(--card-border)]"
              >
                <DropdownMenu.Label className="flex items-center gap-1.5 px-2 py-1 text-xs font-medium text-[var(--muted-foreground)]">
                  <GroupIcon className="size-3.5 shrink-0" /> {groupLabel}
                </DropdownMenu.Label>
                {models.map((option) => {
                  const optionAvailability = availabilityMap?.get(option.id);
                  return (
                    <DropdownMenu.RadioItem
                      key={option.id}
                      value={option.id}
                      textValue={option.displayName}
                      className="flex min-h-8 select-none items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs outline-none data-[highlighted]:bg-[var(--secondary)] data-[state=checked]:font-semibold"
                    >
                      <span className="min-w-0 truncate">{option.displayName}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <AvailabilityBadge availability={optionAvailability} />
                        <DropdownMenu.ItemIndicator>
                          <CheckIcon className="size-3.5 shrink-0 text-[var(--link)]" />
                        </DropdownMenu.ItemIndicator>
                      </span>
                    </DropdownMenu.RadioItem>
                  );
                })}
              </DropdownMenu.Group>
            ))}

            {unavailableModels.length > 0 ? (
              <DropdownMenu.Group
                aria-label={t('discussionRoom.modelPicker.unavailableGroup')}
                data-testid="discussion-model-picker-unavailable-group"
                className="mt-1.5 border-t border-[var(--card-border)] pt-1.5"
              >
                <DropdownMenu.Label className="px-2 py-1 text-[11px] font-semibold text-[var(--error)]">
                  {t('discussionRoom.modelPicker.unavailableHeading')}
                </DropdownMenu.Label>
                {unavailableModels.map((option) => {
                  const optionAvailability = availabilityMap?.get(option.id);
                  const { Icon: ItemIcon } = MODEL_GROUPS[modelGroup(option.id)];
                  return (
                    <DropdownMenu.RadioItem
                      key={option.id}
                      value={option.id}
                      disabled={true}
                      textValue={option.displayName}
                      title={optionAvailability?.reasonText ?? undefined}
                      className="flex min-h-8 cursor-not-allowed select-none items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs text-[var(--muted-foreground)] opacity-65 outline-none"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ItemIcon className="size-3.5 shrink-0 opacity-75" />
                        <span className="min-w-0 truncate">
                          <span className="block truncate">{option.displayName}</span>
                          {optionAvailability?.resetLabel !== null &&
                          optionAvailability?.resetLabel !== undefined ? (
                            <span className="block truncate text-[11px] text-[var(--muted-foreground)] tabular-nums">
                              {optionAvailability.resetLabel}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <AvailabilityBadge availability={optionAvailability} />
                    </DropdownMenu.RadioItem>
                  );
                })}
              </DropdownMenu.Group>
            ) : null}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
