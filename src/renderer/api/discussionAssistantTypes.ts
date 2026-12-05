export type DiscussionSeatProvider = 'codex' | 'agy' | 'claude';
export type DiscussionContextPreset = 'standard' | 'deep';
export type DiscussionCoreParticipantRole = 'a' | 'moderator' | 'b';
export type DiscussionExtraDebaterRole = 'c' | 'd' | 'e';
export type DiscussionDebaterRole = 'a' | 'b' | 'c' | 'd' | 'e';
export type DiscussionHarnessRole = 'a' | 'moderator' | 'b' | 'c' | 'd' | 'e';
export type DiscussionRole = DiscussionHarnessRole | 'human';
export type DiscussionRound1Mode = 'parallel' | 'sequential';

export interface DiscussionRequestedPersonas {
  readonly a?: string | null | undefined;
  readonly moderator?: string | null | undefined;
  readonly b?: string | null | undefined;
  readonly c?: string | null | undefined;
  readonly d?: string | null | undefined;
  readonly e?: string | null | undefined;
  readonly triadPersonaId?: string | null | undefined;
}

export interface DiscussionAppliedPersona {
  readonly personaId: string;
  readonly displayName: string;
  readonly instructions: string;
}

export interface DiscussionAppliedPersonas {
  readonly a: DiscussionAppliedPersona | null;
  readonly moderator: DiscussionAppliedPersona | null;
  readonly b: DiscussionAppliedPersona | null;
  readonly c?: DiscussionAppliedPersona | null | undefined;
  readonly d?: DiscussionAppliedPersona | null | undefined;
  readonly e?: DiscussionAppliedPersona | null | undefined;
}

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
  readonly c?: DiscussionSeatSpec | null | undefined;
  readonly d?: DiscussionSeatSpec | null | undefined;
  readonly e?: DiscussionSeatSpec | null | undefined;
}
