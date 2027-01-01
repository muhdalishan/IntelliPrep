import React from 'react';
import { MakeRequest, useMaker } from '../../components/study/useMaker';
import { AddNote } from './Composer';
import { Choice, Material } from './useMaterial';

/** The pop-up for making something from this subject's notes or a topic. */
export const useNotesMaker = (material: Material, { onMake, ...options }: {
  title: string;
  note: string;
  action: (request: MakeRequest) => string;
  settings?: React.ReactNode;
  onMake: (from: Choice, name: string) => Promise<boolean>;
}) => useMaker({
  ...options,
  named: true,
  notes: material.choices.map(c => ({ id: c.name, name: c.name })),
  extra: add => <AddNote material={material} onAdded={add} />,
  onMake: ({ notes, name, topic }) => onMake({ picked: notes, topic }, name),
});
