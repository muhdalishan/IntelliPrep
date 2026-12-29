import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { cn, Figures } from '../components/UIComponents';
import { Logo } from '../components/Logo';
import { Owl } from '../components/Owl';
import { useAuth } from '../services/authService';

const WIDTH = 'mx-auto w-full max-w-[1240px] px-5 lg:px-12';
const LINK = 'underline decoration-hollow underline-offset-4 hover:decoration-current';
const PILL = 'inline-flex h-12 items-center rounded-full px-5 font-medium transition-[background-color,opacity] duration-150';
const PAGES = [{ to: '/about', label: 'About' }, { to: '/privacy', label: 'Privacy' }, { to: '/terms', label: 'Terms' }];

const Frame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="ip-page flex min-h-dvh flex-col bg-ground">
    <header className={cn(WIDTH, 'flex h-20 shrink-0 items-center justify-between gap-4 lg:h-[104px]')}>
      <Link to="/" className="rounded-item" aria-label="IntelliPrep home"><Logo /></Link>
      <Link to="/" className="-mr-4 inline-flex h-12 items-center rounded-full px-4 font-medium hover:bg-field">Home</Link>
    </header>
    {children}
    <footer className={cn(WIDTH, 'pb-8 lg:pb-10')}>
      <nav aria-label="About IntelliPrep" className="-mx-3 flex flex-wrap">
        {PAGES.map(({ to, label }) => (
          <NavLink key={to} to={to} className={({ isActive }) => cn('inline-flex h-11 items-center rounded-full px-3', isActive ? 'font-medium' : 'text-muted hover:text-ink')}>{label}</NavLink>
        ))}
      </nav>
    </footer>
  </div>
);

const InfoPage: React.FC<{ title: string; intro: string; updated?: string; children: React.ReactNode }> = ({ title, intro, updated, children }) => (
  <Frame>
    <main className={cn(WIDTH, 'flex-1 pb-20 pt-8 lg:pb-28 lg:pt-12')}>
      <h1 className="text-[44px] leading-none tracking-[-.025em] lg:text-[72px]">{title}</h1>
      <p className="mt-6 max-w-[34em] text-[19px] leading-[1.45] lg:text-[21px]">{intro}</p>
      {updated && <p className="mt-3 text-muted">Last updated {updated}</p>}
      <div className="mt-14 space-y-12 lg:mt-20 lg:space-y-16">{children}</div>
    </main>
  </Frame>
);

/** A heading beside its text on computers, above it on phones. */
const Part: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12">
    <h2 className="max-w-[12em]">{title}</h2>
    <div className="max-w-[38em] space-y-4 text-[18px] leading-[1.6] [&_ul]:space-y-3">{children}</div>
  </section>
);

const Points: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ul className="list-disc pl-5 marker:text-hollow">{items.map((item, i) => <li key={i} className="pl-1">{item}</li>)}</ul>
);

const TEAM = [
  { name: 'Muhammad Murtaza Baber Bajwa', work: 'Retrieval, exam predictions, spaced repetition, study groups, architecture' },
  { name: 'Muhammad Alishan', work: 'AI content generation, adaptive exams, diagram understanding, workspace, reminders, accounts and dashboard' },
  { name: 'Bilal Shahid', work: 'Supervisor' },
];

export const About: React.FC = () => (
  <InfoPage title="About IntelliPrep" intro="IntelliPrep helps university students prepare for exams from their own material. Summaries, flashcards, quizzes and likely exam topics are all made from the notes and past papers a student uploads.">
    <Part title="Why we built it">
      <p>In a survey of 30 UCP students, most were putting in the hours without feeling sure they'd remember what they read.</p>
      <Figures className="!mt-6 text-[17px] leading-[1.45] lg:justify-start lg:gap-10 lg:[&_dt]:max-w-[11em]" items={[
        { value: '87%', label: 'spend three or more hours re-reading notes' },
        { value: '91%', label: 'wanted quizzes made from their own notes' },
      ]} />
    </Part>
    <Part title="The project">
      <p>IntelliPrep is a BS(CS) Final Year Project at the University of Central Punjab, group <span className="whitespace-nowrap">S26-CS-037</span>.</p>
    </Part>
    <Part title="Team">
      <dl className="-mt-4 lg:-mt-5">
        {TEAM.map(({ name, work }) => (
          <div key={name} className="border-t border-line py-4 first:border-0">
            <dt className="font-medium">{name}</dt>
            <dd className="text-[17px] text-muted">{work}</dd>
          </div>
        ))}
      </dl>
    </Part>
  </InfoPage>
);

export const Privacy: React.FC = () => (
  <InfoPage title="Privacy" updated="26 December 2026" intro="What IntelliPrep stores and why. It's written for a student pilot and will be reviewed before a public launch.">
    <Part title="What we store">
      <Points items={[
        'Your name, email and profile photo, so you can sign in and classmates in your groups can recognise you.',
        'The subjects, notes and files you upload, and what you make from them: summaries, flashcards, quizzes, plans and reminders.',
        'Your study activity, such as which days you studied, to show your streak and progress.',
      ]} />
    </Part>
    <Part title="How AI features use your notes">
      <p>When you ask for a summary, flashcards, a quiz, predictions or a tutor answer, the relevant text from your notes is sent to our AI provider (currently OpenAI) to produce the result. It is used only to answer that request.</p>
      <p>API keys stay on our server. Your browser never talks to the AI provider directly.</p>
    </Part>
    <Part title="Voice">
      <p>Nova's microphone is off until you tap it. What you say is recorded and sent to our server, which has our AI provider write it out as text. That text is then sent as your message. We don't keep the recording.</p>
    </Part>
    <Part title="Who can see your data">
      <p>Only you, unless you share a subject with a study group. Group members can then see that subject's documents, planner and board. Your flashcards, reminders and other subjects stay private.</p>
    </Part>
    <Part title="Your choices">
      <Points items={[
        <>Delete your account and everything in it from <Link to="/settings" className={LINK}>Settings</Link>.</>,
        'Clear everything saved in this browser from Settings.',
        "Exporting your data isn't available yet.",
      ]} />
    </Part>
    <Part title="Contact">
      <p>Questions about your data: contact the project team through the University of Central Punjab, Faculty of IT and Computer Science.</p>
    </Part>
  </InfoPage>
);

export const Terms: React.FC = () => (
  <InfoPage title="Terms of use" updated="3 November 2026" intro="IntelliPrep is a student project in a pilot stage. By using it you agree to the following.">
    <Part title="Use it for your own studies">
      <Points items={[
        "Upload only material you're allowed to use, such as your own notes and course material shared with you.",
        "Don't use IntelliPrep to cheat in assessments or to share material your university doesn't allow you to share.",
      ]} />
    </Part>
    <Part title="AI can be wrong">
      <p>Summaries, answers, flashcards, quizzes and exam predictions are generated by AI from your notes. They can contain mistakes, and predictions are estimates, not guarantees. Check important facts against your course material.</p>
    </Part>
    <Part title="Availability">
      <p>As a pilot, the service may change, be unavailable at times, or reset data. Keep your own copies of important files.</p>
    </Part>
    <Part title="Study groups">
      <p>Be respectful in group chats. Group leads can remove members.</p>
    </Part>
  </InfoPage>
);

export const NotFound: React.FC = () => {
  const { signedIn } = useAuth();
  return (
    <Frame>
      <main className={cn(WIDTH, 'flex flex-1 flex-col items-center justify-center pb-24 pt-8 text-center')}>
        <Owl pose="oops" className="mb-8 h-44 lg:h-56" />
        <h1 className="text-[40px] leading-none tracking-[-.025em] lg:text-[56px]">Page not found</h1>
        <p className="mt-4 text-[19px] text-muted">It doesn't exist or has moved</p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          {signedIn && <Link to="/dashboard" className={cn(PILL, 'bg-btn text-btntext hover:opacity-90')}>Go to your dashboard</Link>}
          <Link to="/" className={cn(PILL, signedIn ? 'bg-line hover:bg-field' : 'bg-btn text-btntext hover:opacity-90')}>Home page</Link>
        </div>
      </main>
    </Frame>
  );
};
