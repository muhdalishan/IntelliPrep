import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button, cn, Figures } from '../../components/UIComponents';
import { Logo } from '../../components/Logo';
import { Owl } from '../../components/Owl';
import { ExampleTube } from './ExampleTube';
import { TryQuestion } from './TryQuestion';

type OnAccount = (view: 'login' | 'signup') => void;

const STEPS = [
  { title: 'Add your subjects', text: 'One space per course, with its exam date and class times.' },
  { title: 'Upload your notes', text: 'Lecture PDFs, slides, recordings or text. Everything is made from these.' },
  { title: 'Do the next topic', text: 'Read it, practise it, and move on. IntelliPrep keeps track of what you still get wrong.' },
];

const FEATURES = [
  { title: 'Summaries', text: 'Long lectures cut down to short, structured notes, using only what you uploaded.' },
  { title: 'Practice quizzes', text: 'Multiple-choice questions with explanations, and a list of what you got wrong.' },
  { title: 'Flashcards', text: 'Flip them, mark what you know, and come back to the rest.' },
  { title: 'Exam predictions', text: 'The topics most likely to come up, each with sample questions and an answer outline.' },
  { title: 'Nova, your study assistant', text: 'Type a question, or say it. Nova explains step by step, quizzes you, and saves reminders and tasks.' },
  { title: 'Study groups', text: 'Invite classmates with a code, share subjects, plan together and chat.' },
];

const TODAY = [
  { value: 12, label: 'days to the exam' },
  { value: 18, label: 'flashcards due today' },
  { value: '4/5', label: 'in the last quiz' },
  { value: 4, label: 'days in a row' },
];

const SECTION = 'scroll-mt-28 pt-24 lg:pt-36';
const HEADING = 'text-[32px] leading-[1.08] tracking-[-.02em] lg:text-[46px]';
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

export const Landing: React.FC<{ signedIn: boolean; onAccount: OnAccount }> = ({ signedIn, onAccount }) => (
  <div className="ip-page min-h-dvh bg-ground">
    <header className="sticky top-0 z-40 bg-ground">
      <div className="mx-auto flex h-20 max-w-[1536px] items-center justify-between gap-4 px-5 lg:h-[104px] lg:px-12">
        <button type="button" className="rounded-item" aria-label="IntelliPrep, back to top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Logo /></button>
        <div className="-mr-4 flex items-center sm:mr-0 sm:gap-2">
          <Button variant="ghost" className="text-ink" onClick={() => onAccount('login')}>{signedIn ? 'Dashboard' : 'Log in'}</Button>
          {!signedIn && <Button variant="secondary" className="hidden bg-line sm:inline-flex" onClick={() => onAccount('signup')}>Sign up</Button>}
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-[1536px] px-5 lg:px-12">
      <Hero onAccount={onAccount} />
      <HowItWorks />
      <section className={SECTION}><TryQuestion /></section>
      <Features onAccount={onAccount} />
      <section className={SECTION}>
        <h2 className={HEADING}>Every day starts with where you stand</h2>
        <p className="mb-8 mt-3 text-[19px] text-muted lg:mb-10">Data Structures, in the same example</p>
        <Figures items={TODAY} />
      </section>
      <section className={cn(SECTION, 'pb-24 lg:pb-36')}>
        <h2 className="max-w-[12em] text-[40px] leading-none tracking-[-.025em] lg:text-[64px]">Start with the exam that worries you most</h2>
        <div className="mt-8 flex flex-wrap gap-2">
          <Button size="lg" onClick={() => onAccount('signup')}>Create a free account</Button>
          <Button size="lg" variant="secondary" className="bg-line" onClick={() => onAccount('login')}>Log in</Button>
        </div>
      </section>
    </main>
    <Footer />
  </div>
);

const Hero: React.FC<{ onAccount: OnAccount }> = ({ onAccount }) => (
  <section className="pt-6 lg:pt-4">
    <div className="lg:flex lg:items-end lg:justify-between lg:gap-10">
      <div className="lg:pb-14">
        <h1 className="max-w-[8.5em] text-[44px] leading-none tracking-[-.025em] lg:text-[clamp(56px,5.4vw,80px)]">One topic after another, then the exam</h1>
        <p className="mt-6 max-w-[25em] text-[19px] text-muted lg:text-[21px]">Upload your notes. IntelliPrep lines up the topics and tells you which one to do next.</p>
        <div className="mt-7 flex flex-col items-start gap-2 sm:flex-row">
          <Button size="lg" onClick={() => onAccount('signup')}>Start with your notes</Button>
          <Button size="lg" variant="ghost" className="-ml-7 sm:ml-0" onClick={() => goTo('how-it-works')}>See how it works</Button>
        </div>
      </div>
      {/* Stands on the tube below, clear of its bend. */}
      <Owl pose="hello" className="translate-y-[1%] -mt-14 ml-auto mr-8 block h-[128px] lg:mr-28 lg:mt-0 lg:h-[clamp(300px,27vw,380px)]" />
    </div>
    <ExampleTube />
  </section>
);

const HowItWorks: React.FC = () => (
  <section id="how-it-works" className={SECTION}>
    <h2 className={cn(HEADING, 'mb-8 lg:mb-12')}>How it works</h2>
    <ol className="relative grid gap-8 lg:grid-cols-3 lg:gap-10">
      <li aria-hidden="true" className="absolute inset-y-2.5 left-0 w-[84px] rounded-full bg-tube lg:inset-x-0 lg:bottom-auto lg:top-0 lg:h-[104px] lg:w-auto" />
      {STEPS.map(({ title, text }, i) => (
        <li key={title} className="relative flex min-h-[104px] items-center gap-6 pl-2.5 lg:block lg:pl-0">
          <span aria-hidden="true" className={cn('grid h-16 w-16 shrink-0 place-items-center rounded-full text-[26px] font-medium lg:ml-3 lg:mt-3 lg:h-20 lg:w-20 lg:text-[32px]', i === 0 ? 'bg-here text-on' : 'text-white shadow-[inset_0_0_0_3px_rgb(var(--hollow))]')}>{i + 1}</span>
          <div className="lg:mt-9 lg:pl-3">
            <h3 className="text-[22px] lg:text-[25px]">{title}</h3>
            <p className="mt-1.5 max-w-[22em] text-muted lg:text-[19px]">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  </section>
);

const Features: React.FC<{ onAccount: OnAccount }> = ({ onAccount }) => (
  <section id="features" className={SECTION}>
    <h2 className={cn(HEADING, 'mb-4 lg:mb-8')}>What you can do with your notes</h2>
    <ul>
      {FEATURES.map(({ title, text }) => (
        <li key={title} className="border-t border-line first:border-0">
          <button type="button" onClick={() => onAccount('signup')} className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1.5 rounded-item py-6 text-left lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)_auto] lg:py-7">
            <span className="text-[22px] font-medium leading-[1.2] lg:text-[28px] lg:tracking-[-.01em]">{title}</span>
            <span className="col-start-1 text-muted lg:col-start-2 lg:max-w-[34em] lg:text-[19px]">{text}</span>
            <span className="col-start-2 row-span-2 row-start-1 flex items-center gap-2 whitespace-nowrap font-medium lg:col-start-3 lg:row-span-1">
              <span className="sr-only lg:not-sr-only">Try it</span>
              <ArrowRight className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-1" strokeWidth={1.75} aria-hidden="true" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  </section>
);

const FOOT_LINK = 'inline-flex h-11 items-center rounded-item hover:underline underline-offset-4';

const Footer: React.FC = () => (
  <footer className="bg-side text-white">
    <div className="mx-auto max-w-[1536px] px-5 pb-10 pt-12 lg:px-12 lg:pt-16">
      <div className="flex flex-col justify-between gap-8 lg:flex-row">
        <div>
          <Logo />
          <p className="mt-5 max-w-[26em] text-soft">Exam preparation from your own notes. A BS(CS) Final Year Project at the University of Central Punjab.</p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 content-start gap-x-10 sm:flex sm:gap-x-9">
          <a href="#features" className={FOOT_LINK}>Features</a>
          <a href="#how-it-works" className={FOOT_LINK}>How it works</a>
          <Link to="/about" className={FOOT_LINK}>About the project</Link>
          <Link to="/privacy" className={FOOT_LINK}>Privacy</Link>
          <Link to="/terms" className={FOOT_LINK}>Terms</Link>
        </nav>
      </div>
      <p className="mt-10 text-[15px] text-soft">© 2026 IntelliPrep. Your notes stay private to you unless you share a subject with a group.</p>
    </div>
  </footer>
);
