import React from 'react';
import { cn, Input } from '../../components/UIComponents';

export const count = (n: number) => n.toLocaleString('en');

/** US dollars: $0.42, $1.20, $1,204.50. One AI answer costs less than a cent, so those get more places: $0.0042. */
export const money = (usd: number) => {
  if (usd > 0 && usd < 0.0001) return 'under $0.0001';
  const places = usd > 0 && usd < 0.01 ? 4 : 2;
  return `$${usd.toLocaleString('en', { minimumFractionDigits: places, maximumFractionDigits: places })}`;
};

/** How an amount starts out in a DollarInput. */
export const asTyped = (usd: number) => usd.toFixed(2);

/** The most the server takes at once. */
export const MOST = 100;

/** What was typed in a DollarInput, or null if it isn't an amount the server takes. */
export const dollars = (text: string) => {
  const typed = text.trim();
  return /^(\d{1,3}(\.\d{0,2})?|\.\d{1,2})$/.test(typed) && Number(typed) <= MOST ? Number(typed) : null;
};

export const DollarInput: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { 'aria-label': string }> = ({ className, ...props }) => (
  <span className={cn('relative inline-block w-28', className)}>
    <span className="pointer-events-none absolute inset-y-0 left-4 z-10 flex items-center text-muted" aria-hidden="true">$</span>
    <Input inputMode="decimal" autoComplete="off" className="pl-8 pr-3 tabular-nums" {...props} />
  </span>
);

export const AMOUNT_HINT = `Enter an amount from $0 to $${MOST}, like 0.50`;
