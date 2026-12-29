import React from 'react';
import { cn } from '../UIComponents';

export const initials = (name: string) => name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase() || '?';
export const firstName = (name: string) => name.split(' ')[0];
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong');

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const dayLabel = (iso: string) => {
  const day = new Date(iso), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (day.toDateString() === today.toDateString()) return 'Today';
  if (day.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
};

/** A person or a group as a pale circle with initials. */
export const Avatar: React.FC<{ name: string; className?: string }> = ({ name, className }) => (
  <span aria-hidden="true" className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-full bg-done text-[15px] font-medium text-on', className)}>{initials(name)}</span>
);
