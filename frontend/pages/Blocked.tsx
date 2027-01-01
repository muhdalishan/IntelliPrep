import React from 'react';
import { Button, Card, EmptyState } from '../components/UIComponents';
import { signOut } from '../services/authService';

/** All a blocked student sees. */
export const Blocked: React.FC<{ reason: string }> = ({ reason }) => (
  <main className="grid min-h-dvh place-items-center bg-ground p-4">
    <Card className="w-full max-w-lg">
      <EmptyState pose="asleep" title="Your account is blocked"
        note={<>{reason && <span className="mb-2 block text-ink [overflow-wrap:anywhere]">{reason}</span>}Your notes and progress are safe. Contact your IntelliPrep admin if you think this is a mistake.</>}
        action={<><Button variant="ghost" onClick={() => void signOut()}>Sign out</Button><Button onClick={() => window.location.reload()}>Check again</Button></>} />
    </Card>
  </main>
);
