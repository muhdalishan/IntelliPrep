import React, { useEffect } from 'react';
import { AppShell } from '../components/AppShell';
import { Card, ProgressBar } from '../components/UIComponents';
import { useAIAllowance } from '../hooks/useAIAllowance';
import { useAllSubjects } from '../hooks/useAllSubjects';
import { syncProfile, useProfileCache } from '../services/profileService';
import { studyDaysThisWeek } from '../services/studyStore';
import { Details } from './profile/Details';
import { PhotoCard } from './profile/PhotoCard';
import { AccountSection } from './settings/AccountSection';

/** What is left of today's AI allowance. */
const Usage: React.FC = () => {
  const allowance = useAIAllowance();
  const note = !allowance ? 'Checking' : allowance.paused ? 'AI is paused. Contact your IntelliPrep admin' : allowance.percent === 0 ? 'Used up. It resets at midnight' : 'Quizzes, summaries, exams and Ollie share it. It resets at midnight';
  return (
    <Card>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2>AI left today</h2>
        <span className="text-[22px] font-medium tabular-nums">{allowance && !allowance.paused ? `${allowance.percent}%` : ''}</span>
      </div>
      <ProgressBar value={allowance && !allowance.paused ? allowance.percent : 0} label="AI left today" />
      <p className="mt-3 text-[15px] text-muted">{note}</p>
    </Card>
  );
};

const Fact: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <Card>
    <p className="text-[15px] text-muted">{label}</p>
    <p className="mt-1 text-[22px] font-medium tabular-nums">{value}</p>
  </Card>
);

/** The student: who they are, what AI they have left, their week and their account. */
export const Profile: React.FC = () => {
  const { goalDays } = useProfileCache();
  const { subjects, ready } = useAllSubjects();
  useEffect(() => { void syncProfile(); }, []);
  return (
    <AppShell title="Profile" bodyClassName="mx-auto max-w-[640px]">
      <div className="mb-5 grid grid-cols-[minmax(0,1fr)] gap-4">
        <PhotoCard email={localStorage.getItem('userEmail') || ''} />
        <Usage />
        <div className="grid grid-cols-2 gap-4">
          <Fact label="Studied this week" value={`${studyDaysThisWeek()} of ${goalDays} days`} />
          <Fact label="Subjects" value={ready ? String(subjects.length) : ''} />
        </div>
      </div>
      <Details />
      <AccountSection />
    </AppShell>
  );
};
