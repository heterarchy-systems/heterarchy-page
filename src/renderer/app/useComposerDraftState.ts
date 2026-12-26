import { useCallback, useEffect, useRef, useState } from 'react';
import {
  loadPersistedApprovalMode,
  nextCycledApprovalMode,
  savePersistedApprovalMode,
} from '../api/approvalModeStorage';
import type {
  ComposerAgentSlotSpec,
  ComposerDagAuthority,
  ComposerDagTarget,
} from '../api/runComposerDag';
import type { ComposerExecutionMode } from '../components/center/FloatingComposer';
import type { IsolatedComposerHandle } from '../components/center/IsolatedFloatingComposer';
import type { ApprovalMode } from '../components/types/uiModels';
import type { ExecutionModelMode } from '../config/executionModelMode';
import {
  DEFAULT_COMPOSER_SELECTION,
  type ComposerSelectionState,
} from './appContracts';

export function useComposerDraftState() {
  const composerBridgeRef = useRef<IsolatedComposerHandle | null>(null);
  const [equippedSkillIds, setEquippedSkillIds] = useState<readonly string[]>([]);
  const [worktreeIsolated, setWorktreeIsolated] = useState(true);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(loadPersistedApprovalMode);
  useEffect(() => {
    savePersistedApprovalMode(approvalMode);
  }, [approvalMode]);

  const [executionMode, setExecutionMode] = useState<ComposerExecutionMode>('chat');
  const [dagAgentCount, setDagAgentCount] = useState<number>(3);
  const [excludedModelIds, setExcludedModelIds] = useState<readonly string[]>([]);
  const [dagModelMode, setDagModelMode] = useState<ExecutionModelMode>('mixed');
  const [dagExcludedModelIds, setDagExcludedModelIds] = useState<readonly string[]>([]);
  const [selectedDagTeamId, setSelectedDagTeamId] = useState<string | null>(null);
  const [dagAgentSlots, setDagAgentSlots] = useState<readonly ComposerAgentSlotSpec[]>([]);
  const [dagAuthority, setDagAuthority] = useState<ComposerDagAuthority>({
    writerLeaseId: '',
    expectedLeaseRevision: '',
    participantId: '',
  });
  const [dagTarget, setDagTarget] = useState<ComposerDagTarget>({
    goalId: '',
    nodeId: '',
    declaredWriteManifestBlake3Hex: '',
  });
  const [composerSelection, setComposerSelection] = useState<ComposerSelectionState>(
    DEFAULT_COMPOSER_SELECTION,
  );

  const handleToggleEquipSkill = useCallback((skillId: string): void => {
    setEquippedSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId],
    );
  }, []);
  const handleAttachSkillStable = useCallback((skillId: string): void => {
    setEquippedSkillIds((prev) => (prev.includes(skillId) ? prev : [...prev, skillId]));
  }, []);
  const handleRemoveSkillStable = useCallback((skillId: string): void => {
    setEquippedSkillIds((prev) => prev.filter((id) => id !== skillId));
  }, []);
  const handleCycleApprovalModeStable = useCallback((): void => {
    setApprovalMode(nextCycledApprovalMode);
  }, []);
  const handleDelegateFullAccessStable = useCallback((): void => {
    setApprovalMode('full_access');
  }, []);
  const handlePickStarterPrompt = useCallback((prompt: string): void => {
    composerBridgeRef.current?.setText(prompt);
  }, []);

  return {
    composerBridgeRef,
    equippedSkillIds, setEquippedSkillIds,
    worktreeIsolated, setWorktreeIsolated,
    approvalMode, setApprovalMode,
    executionMode, setExecutionMode,
    dagAgentCount, setDagAgentCount,
    excludedModelIds, setExcludedModelIds,
    dagModelMode, setDagModelMode,
    dagExcludedModelIds, setDagExcludedModelIds,
    selectedDagTeamId, setSelectedDagTeamId,
    dagAgentSlots, setDagAgentSlots,
    dagAuthority, setDagAuthority,
    dagTarget, setDagTarget,
    composerSelection, setComposerSelection,
    handleToggleEquipSkill, handleAttachSkillStable, handleRemoveSkillStable,
    handleCycleApprovalModeStable, handleDelegateFullAccessStable,
    handlePickStarterPrompt,
  };
}

export type ComposerDraftState = ReturnType<typeof useComposerDraftState>;
