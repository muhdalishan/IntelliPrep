import { useEffect, useState } from "react";
import { apiFetch } from "./apiClient";

// The student's name, photo and weekly study goal live on the account. This browser keeps a copy
// so pages can show them instantly; `syncProfile` refreshes the copy from the server.

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  study_goal_days: number;
}

export const PROFILE_CHANGED = "profile-changed";

const remember = (profile: Profile) => {
  if (profile.full_name.trim()) localStorage.setItem("userName", profile.full_name.trim());
  if (profile.email) localStorage.setItem("userEmail", profile.email);
  if (profile.avatar_url) localStorage.setItem("profilePic", profile.avatar_url);
  else localStorage.removeItem("profilePic");
  localStorage.setItem("goal_days", String(profile.study_goal_days));
  window.dispatchEvent(new Event(PROFILE_CHANGED));
};

/** Refreshes this browser's copy of the profile. Quietly does nothing when the server is down. */
export const syncProfile = async () => {
  try {
    remember(await apiFetch<Profile>("/auth/me"));
  } catch {
    /* keep what this browser already has */
  }
};

export const updateProfile = async (changes: {
  full_name?: string;
  avatar_url?: string;
  remove_avatar?: boolean;
  study_goal_days?: number;
}) => {
  const profile = await apiFetch<Profile>("/auth/me", { method: "PATCH", body: JSON.stringify(changes) });
  remember(profile);
  return profile;
};

/** The cached name, photo and goal, re-read whenever the profile changes. */
export const useProfileCache = () => {
  const read = () => ({
    name: localStorage.getItem("userName") || "Student",
    photo: localStorage.getItem("profilePic") || "",
    goalDays: Number(localStorage.getItem("goal_days") || 5),
  });
  const [cache, setCache] = useState(read);
  useEffect(() => {
    const update = () => setCache(read());
    window.addEventListener(PROFILE_CHANGED, update);
    return () => window.removeEventListener(PROFILE_CHANGED, update);
  }, []);
  return cache;
};

/** Shrinks a chosen photo to a small square JPEG (about 20 KB) so it fits on the account. */
export const shrinkPhoto = (file: File, size = 256): Promise<string> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.width, image.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context) { URL.revokeObjectURL(url); reject(new Error("This browser can't resize photos.")); return; }
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't a photo we can read.")); };
    image.src = url;
  });
