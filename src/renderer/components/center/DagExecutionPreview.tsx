import { useId, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

const EDGES = [
  { path: 'M112 48 H157 C188 48 192 24 223 24 H248', phase: 'branch' },
  { path: 'M112 48 H157 C188 48 192 72 223 72 H248', phase: 'branch' },
  { path: 'M292 24 H318 C349 24 353 48 384 48 H428', phase: 'join' },
  { path: 'M292 72 H318 C349 72 353 48 384 48 H428', phase: 'join' },
] as const;

const NODES = [
  { x: 90, y: 48, phase: 'plan', icon: 'M-7 -5 H7 M-7 0 H7 M-7 5 H2' },
  { x: 270, y: 24, phase: 'work', icon: 'M-4 -4 L-8 0 L-4 4 M4 -4 L8 0 L4 4' },
  { x: 270, y: 72, phase: 'work', icon: 'M-4 -4 L-8 0 L-4 4 M4 -4 L8 0 L4 4' },
  { x: 450, y: 48, phase: 'verify', icon: 'M-7 0 L-2 5 L7 -5' },
] as const;

export function DagExecutionPreview(): ReactElement {
  const { t } = useTranslation();
  const captionId = useId();

  return (
    <figure
      aria-labelledby={captionId}
      className="dag-execution-preview w-full rounded-xl border px-3 py-2.5"
    >
      <figcaption id={captionId} className="text-xs font-semibold text-[var(--link)]">
        {t('dag.preview.caption')}
      </figcaption>
      <div className="mx-auto w-full max-w-lg text-[var(--link)]">
        <svg
          viewBox="0 0 540 96"
          className="block h-auto w-full"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <g stroke="currentColor" strokeWidth="1.5" opacity="0.4">
            {EDGES.map(({ path }) => <path key={path} d={path} />)}
            <path d="M241 20 L247 24 L241 28 M241 68 L247 72 L241 76 M421 44 L427 48 L421 52" />
          </g>
          {EDGES.map(({ path, phase }) => (
            <path
              key={path}
              d={path}
              pathLength={1}
              stroke="currentColor"
              strokeWidth="2.75"
              className="dag-preview-signal"
              data-phase={phase}
            />
          ))}
          {NODES.map(({ x, y, phase, icon }) => (
            <g key={y + x} transform={`translate(${x} ${y})`} stroke="currentColor">
              <rect
                x="-22"
                y="-15"
                width="44"
                height="30"
                rx="8"
                className="dag-preview-node"
                data-phase={phase}
                strokeWidth="1.5"
              />
              <path d={icon} strokeWidth="1.5" />
            </g>
          ))}
        </svg>
        <ol className="grid grid-cols-3 text-center text-xs font-medium">
          <li>{t('dag.preview.plan')}</li>
          <li>{t('dag.preview.parallel')}</li>
          <li>{t('dag.preview.verify')}</li>
        </ol>
      </div>
    </figure>
  );
}
