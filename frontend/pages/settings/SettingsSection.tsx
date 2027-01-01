import React from 'react';
import { Card, cn } from '../../components/UIComponents';

export const problem = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** A short group of settings: a quiet name over one panel of rows. */
export const SettingsGroup: React.FC<{ id: string; title: string; children: React.ReactNode }> = ({ id, title, children }) => (
  <section id={id} aria-labelledby={`${id}-title`} className="mt-5 scroll-mt-6 first-of-type:mt-0">
    <h2 id={`${id}-title`} className="mb-1.5 px-5 text-[15px] font-normal tracking-normal text-muted">{title}</h2>
    <Card className="divide-y divide-line py-1 lg:px-5 lg:py-1">{children}</Card>
  </section>
);

/** One setting: its name on the left, its control on the right. `field` ties the name to an input. */
export const SettingRow: React.FC<{ id?: string; title: string; note?: string; field?: string; children?: React.ReactNode }> = ({ id, title, note, field, children }) => (
  <div id={id} className="flex min-h-12 scroll-mt-6 flex-wrap items-center justify-between gap-x-5 gap-y-2 py-1">
    <div className="min-w-0 flex-1 basis-28 leading-snug">
      {field ? <label htmlFor={field}>{title}</label> : <p>{title}</p>}
      {note && <p className="mt-0.5 text-[15px] text-muted">{note}</p>}
    </div>
    {children && <div className="flex min-w-0 max-w-full items-center gap-2">{children}</div>}
  </div>
);
