export type DiscussionSeatProvider = 'codex' | 'agy' | 'claude';
export type DiscussionContextPreset = 'standard' | 'deep';

export interface DiscussionSystemHarness {
  readonly participantPreamble: string;
  readonly untrustedTurnsGuard: string;
  readonly citationHarness: string;
  readonly injectedSteeringPrefix: string;
  readonly debaterConstitution?: string | undefined;
  readonly moderatorConstitution?: string | undefined;
  readonly assistantConstitution?: string | undefined;
}

export interface DiscussionSeatAssistantSpec {
  readonly id: string;
  readonly label: string | null;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly attachedSkills?: readonly string[] | undefined;
}

export interface DiscussionSeatSpec {
  readonly id: string;
  readonly label: string | null;
  readonly provider: DiscussionSeatProvider;
  readonly modelId: string;
  readonly effect: string;
  readonly attachedSkills?: readonly string[] | undefined;
  readonly assistantCount?: number | undefined;
  readonly assistant?: DiscussionSeatAssistantSpec | null | undefined;
}

export interface DiscussionModelsSpec {
  readonly a: DiscussionSeatSpec;
  readonly moderator: DiscussionSeatSpec;
  readonly b: DiscussionSeatSpec;
}
