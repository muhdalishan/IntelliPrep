import React from 'react';
import { useParams } from 'react-router-dom';
import { StudyGroups } from '../components/StudyGroups';

/** Study groups: the groups page, or one group's chat at /groups/:groupId. */
export const Groups: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  return <StudyGroups groupId={groupId} />;
};
