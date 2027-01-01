import React, { useState } from 'react';
import { Button, Card, cn } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import { shrinkPhoto, updateProfile, useProfileCache } from '../../services/profileService';
import { problem } from '../settings/SettingsSection';

/** Who the student is: their photo, name and email. */
export const PhotoCard: React.FC<{ email: string }> = ({ email }) => {
  const { name, photo } = useProfileCache();
  const [busy, setBusy] = useState(false);

  const save = async (change: () => Promise<Parameters<typeof updateProfile>[0]>, done: string) => {
    setBusy(true);
    try {
      await updateProfile(await change());
      notify(done, 'success');
    } catch (error) {
      notify(problem(error, "Couldn't change your photo"), 'error');
    } finally {
      setBusy(false);
    }
  };

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void save(async () => ({ avatar_url: await shrinkPhoto(file) }), 'Photo saved');
  };

  return (
    <Card className="flex flex-wrap items-center gap-x-5 gap-y-4">
      <span aria-hidden="true" className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-full bg-ink/10 text-[30px] font-medium">
        {photo ? <img src={photo} alt="" className="h-full w-full object-cover" /> : name.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <h2 className="[overflow-wrap:anywhere]">{name}</h2>
        {email && <p className="text-muted [overflow-wrap:anywhere]">{email}</p>}
      </div>
      <div className="flex items-center gap-1 max-sm:w-full max-sm:flex-row-reverse max-sm:justify-end">
        {photo && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void save(async () => ({ remove_avatar: true }), 'Photo removed')}>Remove</Button>}
        <label className={cn('flex h-[var(--control)] cursor-pointer items-center rounded-full bg-wash px-4 font-medium transition-colors hover:bg-field has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-hereink', busy && 'pointer-events-none opacity-50')}>
          {photo ? 'Change photo' : 'Add a photo'}
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={pick} aria-label={photo ? 'Change photo' : 'Add a photo'} />
        </label>
      </div>
    </Card>
  );
};
