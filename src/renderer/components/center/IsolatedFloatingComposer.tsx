import {
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import {
  FloatingComposer,
  type FloatingComposerProps,
} from './FloatingComposer';
import type { ComposerSubmitMeta } from './composerDocumentAttachments';

export interface IsolatedComposerHandle {
  readonly getText: () => string;
  readonly setText: (nextText: string) => void;
}

export interface IsolatedFloatingComposerProps
  extends Omit<FloatingComposerProps, 'draftText' | 'onChangeDraftText' | 'onSubmitPrompt'> {
  readonly controllerRef?: Ref<IsolatedComposerHandle> | undefined;
  readonly onSubmitDraft: (draftText: string, meta?: ComposerSubmitMeta) => Promise<void>;
}

/** Isolates high-frequency prompt typing state from parent App re-renders. */
function IsolatedFloatingComposerImpl({
  controllerRef,
  onSubmitDraft,
  ...composerProps
}: IsolatedFloatingComposerProps): ReactElement {
  const [draftText, setDraftText] = useState('');
  const latestTextRef = useRef(draftText);

  useEffect(() => {
    latestTextRef.current = draftText;
  }, [draftText]);

  useImperativeHandle(
    controllerRef,
    () => ({
      getText: () => latestTextRef.current,
      setText: (nextText: string) => {
        setDraftText(nextText);
      },
    }),
    [],
  );

  const handleSubmitPrompt = useCallback(
    async (overridePromptText?: string, meta?: ComposerSubmitMeta): Promise<void> => {
      if (meta !== undefined) {
        await onSubmitDraft(overridePromptText ?? draftText, meta);
      } else {
        await onSubmitDraft(overridePromptText ?? draftText);
      }
    },
    [onSubmitDraft, draftText],
  );

  return (
    <FloatingComposer
      {...composerProps}
      draftText={draftText}
      onChangeDraftText={setDraftText}
      onSubmitPrompt={handleSubmitPrompt}
    />
  );
}

export const IsolatedFloatingComposer = memo(IsolatedFloatingComposerImpl);
