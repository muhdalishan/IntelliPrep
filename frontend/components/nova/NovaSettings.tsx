import React from 'react';
import type { Nova } from '../../hooks/useNova';
import { Button, Field, Input, Row, Switch } from '../UIComponents';

export const NovaSettings: React.FC<{ nova: Nova; wide: boolean; setWide: (wide: boolean) => void }> = ({ nova, wide, setWide }) => {
  const { name, setName } = nova;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
      <Field label="Assistant name" hint="Up to 20 letters">
        <Input value={name} onChange={e => setName(e.target.value.replace(/[^a-zA-Z ]/g, '').slice(0, 20))} onBlur={() => !name.trim() && setName('Nova')} />
      </Field>
      <div className="mt-5 border-t border-line max-lg:hidden">
        <Row title="Wider panel"><Switch label="Wider panel" checked={wide} onChange={setWide} /></Row>
      </div>
      <Button variant="secondary" className="mt-4 w-full" onClick={() => nova.setShowSettings(false)}>Done</Button>
    </div>
  );
};
