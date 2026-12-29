import React, { useEffect, useState } from 'react';
import { cn } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import { updateProfile, useProfileCache } from '../../services/profileService';
import { problem, SettingsSection } from './SettingsSection';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'} a week`;

export const GoalSection: React.FC = () => {
  const saved = useProfileCache().goalDays;
  const [goal, setGoal] = useState(saved);
  useEffect(() => { setGoal(saved); }, [saved]);

  const save = async (n: number) => {
    setGoal(n);
    try {
      await updateProfile({ study_goal_days: n });
    } catch (error) {
      setGoal(saved);
      notify(problem(error, "Couldn't save your goal"), 'error');
    }
  };

  return (
    <SettingsSection id="goal" note="Shown in each subject next to the days you actually studied">
      <h3 aria-live="polite">{days(goal)}</h3>
      <div role="group" aria-label="Days a week I want to study" className="mt-5 flex justify-between rounded-full bg-tube p-2 lg:p-3">
        {[1, 2, 3, 4, 5, 6, 7].map(n => (
          <button key={n} type="button" aria-label={days(n)} aria-pressed={n === goal} onClick={() => save(n)}
            className={cn('grid h-10 w-10 place-items-center rounded-full text-[18px] font-medium transition-[background-color,color,box-shadow] duration-200 sm:h-14 sm:w-14 sm:text-[22px] lg:h-[72px] lg:w-[72px] lg:text-[26px]',
              n === goal ? 'bg-here text-on' : n < goal ? 'bg-done text-on hover:bg-white' : 'text-soft shadow-[inset_0_0_0_3px_rgb(var(--hollow))] hover:text-white hover:shadow-[inset_0_0_0_3px_rgb(var(--done))] lg:shadow-[inset_0_0_0_4px_rgb(var(--hollow))] lg:hover:shadow-[inset_0_0_0_4px_rgb(var(--done))]')}>
            {n}
          </button>
        ))}
      </div>
    </SettingsSection>
  );
};
