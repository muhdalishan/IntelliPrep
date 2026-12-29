import React, { useState } from 'react';
import { Owl } from '../../components/Owl';
import { Input, Row } from '../../components/UIComponents';
import { FIELD_ROW, SettingsSection } from './SettingsSection';

export const NovaSection: React.FC = () => {
  const [name, setName] = useState(() => localStorage.getItem('nova_name') || 'Nova');
  const called = name.trim() || 'Nova';

  const saveName = () => {
    setName(called);
    localStorage.setItem('nova_name', called);
    // An open Nova reads its name again.
    window.dispatchEvent(new Event('nova-settings'));
  };

  return (
    <SettingsSection id="nova" note="Your study assistant" className="overflow-hidden p-0 lg:p-0">
      <div className="flex items-center gap-5 bg-tube px-5 py-6 text-white lg:gap-8 lg:p-8">
        <Owl pose="hello" className="h-[72px] shrink-0 lg:h-[104px]" />
        <p className="min-w-0 text-[34px] font-medium leading-[1.05] tracking-[-.02em] [overflow-wrap:anywhere] lg:text-[54px]">{called}</p>
      </div>
      <div className="px-5 py-2 lg:px-8 lg:py-3">
        <Row className={FIELD_ROW} title={<label htmlFor="settings-nova-name">Assistant name</label>} note="What your assistant is called">
          <Input id="settings-nova-name" value={name} maxLength={20} className="sm:w-52"
            onChange={e => setName(e.target.value.replace(/[^a-zA-Z ]/g, ''))}
            onBlur={saveName} onKeyDown={e => { if (e.key === 'Enter') saveName(); }} />
        </Row>
      </div>
    </SettingsSection>
  );
};
