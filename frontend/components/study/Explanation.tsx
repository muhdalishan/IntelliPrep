import React from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { Badge } from '../UIComponents';
import type { DiagramExplanation } from '../../services/multimodalService';

export interface SavedExplanation extends DiagramExplanation {
  id: string;
  thumbnail: string;
  question?: string;
  date: string;
}

const Formula: React.FC<{ latex: string }> = ({ latex }) => {
  // KaTeX escapes the input itself; a formula it can't parse is shown as plain text instead.
  const html = katex.renderToString(latex, { displayMode: true, throwOnError: false, output: 'html' });
  return <div className="overflow-x-auto overflow-y-hidden text-[19px]" dangerouslySetInnerHTML={{ __html: html }} />;
};

/** Steps in reading order. */
const Steps: React.FC<{ steps: string[] }> = ({ steps }) => (
  <ol className="grid gap-4">
    {steps.map((step, i) => (
      <li key={i} className="flex gap-3">
        <span aria-hidden="true" className="w-5 shrink-0 tabular-nums text-muted">{i + 1}</span>
        <p className="min-w-0 max-w-[40em] [overflow-wrap:anywhere]">{step}</p>
      </li>
    ))}
  </ol>
);

/** A photo of a diagram or equation, explained. */
export const Explanation: React.FC<{ item: SavedExplanation }> = ({ item }) => {
  const steps = item.steps ?? [];
  const equations = item.equations ?? [];
  const keyTerms = item.key_terms ?? [];
  return (
    <article className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <img src={item.thumbnail} alt={`Photo: ${item.title}`} className="h-36 w-full shrink-0 rounded-card object-cover sm:w-36" />
        <div className="min-w-0">
          <h2 className="[overflow-wrap:anywhere]">{item.title}</h2>
          <p className="mt-2 max-w-[38em]">{item.summary}</p>
          {item.question && <p className="mt-2 text-muted">You asked: {item.question}</p>}
        </div>
      </div>

      {steps.length > 0 && <Steps steps={steps} />}

      {equations.length > 0 && (
        <section>
          <h3 className="mb-3">Equations</h3>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {equations.map((eq, i) => (
              <li key={i} className="rounded-card bg-wash px-5 py-3 text-center">
                <Formula latex={eq.latex} />
                <p className="mb-1 text-muted">{eq.meaning}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {keyTerms.length > 0 && (
        <section>
          <h3 className="mb-3">Key terms</h3>
          <div className="flex flex-wrap gap-2">{keyTerms.map(term => <Badge key={term} className="h-auto min-h-7 whitespace-normal py-1 text-ink">{term}</Badge>)}</div>
        </section>
      )}
    </article>
  );
};
