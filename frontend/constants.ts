import { Subject } from './types';

export const MOCK_SUBJECTS: Subject[] = [
  {
    id: '1',
    name: 'Advanced Mathematics',
    teacher: 'Dr. A. Smith',
    attendance: 85,
    credits: 4,
    progress: 65,
    color: 'bg-blue-500',
    nextClass: 'Mon 10:00 AM'
  },
  {
    id: '2',
    name: 'Computer Science 101',
    teacher: 'Prof. J. Doe',
    attendance: 92,
    credits: 3,
    progress: 40,
    color: 'bg-indigo-500',
    nextClass: 'Tue 02:00 PM'
  },
  {
    id: '3',
    name: 'Physics II',
    teacher: 'Dr. R. Feynman',
    attendance: 78,
    credits: 4,
    progress: 25,
    color: 'bg-purple-500',
    nextClass: 'Wed 11:00 AM'
  },
  {
    id: '4',
    name: 'Modern History',
    teacher: 'Ms. L. Croft',
    attendance: 95,
    credits: 2,
    progress: 80,
    color: 'bg-pink-500',
    nextClass: 'Thu 09:00 AM'
  }
];
