import React, { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button, Input } from '../../components/UIComponents';
import { notify } from '../../components/Feedback';
import { shrinkPhoto, updateProfile, useProfileCache } from '../../services/profileService';
import { problem, SettingsSection } from './SettingsSection';

export const ProfileSection: React.FC<{ email: string }> = ({ email }) => {
  const account = useProfileCache();
  const [name, setName] = useState(() => localStorage.getItem('userName') || '');
  const [photo, setPhoto] = useState(account.photo);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Name and photo come from the account, so another device's changes show up here.
  useEffect(() => { setName(localStorage.getItem('userName') || ''); }, [account.name]);
  useEffect(() => { setPhoto(account.photo); }, [account.photo]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        full_name: name.trim() || 'Student',
        ...(photo ? { avatar_url: photo } : account.photo ? { remove_avatar: true } : {}),
      });
      setSaved(true);
      notify('Profile saved', 'success');
      window.setTimeout(() => setSaved(false), 2000);
    } catch (error) {
      notify(problem(error, "Couldn't save your profile"), 'error');
    } finally {
      setSaving(false);
    }
  };

  const pickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
    } catch (error) {
      notify(problem(error, "Couldn't use that photo"), 'error');
    }
    input.value = '';
  };

  return (
    <SettingsSection id="profile" note="How you appear to your study groups">
      <form onSubmit={save} className="flex flex-col gap-6 sm:flex-row sm:items-center sm:gap-8">
        <label className="group relative h-[136px] w-[136px] shrink-0 cursor-pointer rounded-full has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-[3px] has-[:focus-visible]:outline-here">
          <span className="grid h-full w-full place-items-center overflow-hidden rounded-full bg-done text-[68px] font-medium leading-none text-on">
            {photo ? <img src={photo} alt="Your profile photo" className="h-full w-full object-cover" /> : (name.trim() || 'S').charAt(0).toUpperCase()}
          </span>
          <span className="absolute -bottom-1 -right-1 grid h-[52px] w-[52px] place-items-center rounded-full border-[5px] border-panel bg-tube text-white">
            <Camera className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} aria-label="Change profile photo" />
        </label>
        <div className="min-w-0 flex-1">
          <label htmlFor="settings-name" className="mb-2 block font-medium">Name</label>
          <div className="flex flex-wrap gap-2">
            <Input id="settings-name" value={name} onChange={e => setName(e.target.value)} maxLength={60} autoComplete="name" className="flex-1 basis-52 sm:max-w-[320px]" />
            <Button type="submit" isLoading={saving} className="max-sm:order-last max-sm:w-full">{saved ? 'Saved' : 'Save profile'}</Button>
            <p className="flex min-h-10 min-w-0 basis-full items-center pl-5 text-muted [overflow-wrap:anywhere]">{email || 'No email set'}</p>
          </div>
          {photo && <Button variant="ghost" size="sm" className="ml-1 max-sm:mt-2" onClick={() => setPhoto('')}>Remove photo</Button>}
        </div>
      </form>
    </SettingsSection>
  );
};
