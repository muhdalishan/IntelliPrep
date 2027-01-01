import React from 'react';
import { Link } from 'react-router-dom';
import { Button, cn } from '../../components/UIComponents';
import { Logo } from '../../components/Logo';
import { Owl } from '../../components/Owl';
import { ExampleTube } from './ExampleTube';
import { TryQuestion } from './TryQuestion';

type OnAccount = (view: 'login' | 'signup') => void;

const STEPS = [
  { title: 'Add your subjects', text: 'One space per course, with its exam date' },
  { title: 'Upload your notes', text: 'Lecture PDFs, slides, photos, recordings or text' },
  { title: 'Do the next topic', text: 'Read it, practise it, and move on' },
];

const FEATURES = [
  { title: 'Summaries', text: 'Long lectures cut down to short, structured notes' },
  { title: 'Practice quizzes', text: 'With explanations, and a list of what you got wrong' },
  { title: 'Flashcards', text: 'Mark what you know and come back to the rest' },
  { title: 'Exam predictions', text: 'The topics most likely to come up, from past papers' },
  { title: 'Ollie, your study assistant', text: 'Type a question, or say it, and get it explained step by step' },
  { title: 'Study groups', text: 'Share subjects with classmates, plan together and chat' },
];

const SECTION = 'scroll-mt-20 pt-20 lg:pt-28';
const HEADING = 'mb-6 text-[26px] lg:mb-8 lg:text-[32px]';
const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

export const Landing: React.FC<{ signedIn: boolean; onAccount: OnAccount }> = ({ signedIn, onAccount }) => (
  <div className="ip-page min-h-dvh bg-ground">
    <header className="sticky top-0 z-40 bg-ground">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-4 px-5 lg:h-20 lg:px-12">
        <button type="button" className="rounded-item" aria-label="IntelliPrep, back to top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><Logo /></button>
        <div className="-mr-4 flex items-center sm:mr-0 sm:gap-2">
          <Button variant="ghost" className="text-ink" onClick={() => onAccount('login')}>{signedIn ? 'Dashboard' : 'Log in'}</Button>
          {!signedIn && <Button variant="secondary" className="hidden sm:inline-flex" onClick={() => onAccount('signup')}>Sign up</Button>}
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-[1240px] px-5 lg:px-12">
      <Hero onAccount={onAccount} />
      <HowItWorks />
      <section className={SECTION}><TryQuestion /></section>
      <Features />
      <section className={cn(SECTION, 'pb-20 lg:pb-28')}>
        <h2 className={HEADING}>Start with the exam that worries you most</h2>
        <Button size="lg" onClick={() => onAccount('signup')}>Create a free account</Button>
      </section>
    </main>
    <Footer />
  </div>
);

const Hero: React.FC<{ onAccount: OnAccount }> = ({ onAccount }) => (
  <section className="pt-6 lg:pt-4">
    <div className="lg:flex lg:items-end lg:justify-between lg:gap-10">
      <div className="lg:pb-16">
        <h1 className="max-w-[8.5em] text-[38px] leading-[1.02] tracking-[-.025em] lg:text-[60px]">One topic after another, then the exam</h1>
        <p className="mt-5 max-w-[26em] text-[18px] text-muted">Upload your notes. IntelliPrep lines up the topics and tells you which one to do next.</p>
        <div className="mt-7 flex flex-col items-start gap-2 sm:flex-row">
          <Button size="lg" onClick={() => onAccount('signup')}>Start with your notes</Button>
          <Button size="lg" variant="ghost" className="-ml-6 sm:ml-0" onClick={() => goTo('how-it-works')}>See how it works</Button>
        </div>
      </div>
      {/* Its feet rest on the line below, which runs 14px under this block, and fall between two dots. */}
      <Owl pose="hello" className="-mt-12 ml-auto mr-[53px] block h-[112px] translate-y-[15px] lg:mr-[132px] lg:mt-0 lg:h-[280px]" />
    </div>
    <ExampleTube />
  </section>
);

const HowItWorks: React.FC = () => (
  <section id="how-it-works" className={SECTION}>
    <h2 className={HEADING}>How it works</h2>
    <ol className="grid lg:grid-cols-3">
      {STEPS.map(({ title, text }, i) => (
        <li key={title} className="group relative pb-7 pl-8 last:pb-0 lg:pb-0 lg:pl-0 lg:pr-8 lg:pt-8">
          <span aria-hidden="true" className="absolute bottom-[-3px] left-[5px] top-[22px] w-0.5 bg-hollow/40 group-last:hidden lg:bottom-auto lg:left-[17px] lg:right-[3px] lg:top-[5px] lg:h-0.5 lg:w-auto" />
          <span aria-hidden="true" className={cn('absolute rounded-full', i === 0 ? 'left-0 top-1.5 h-3 w-3 bg-here lg:top-0' : 'left-px top-[7px] h-2.5 w-2.5 shadow-[inset_0_0_0_1.5px_rgb(var(--hollow))] lg:left-0 lg:top-px')} />
          <h3 className="text-[18px] leading-6">{title}</h3>
          <p className="mt-1 max-w-[24em] text-muted">{text}</p>
        </li>
      ))}
    </ol>
  </section>
);

const Features: React.FC = () => (
  <section id="features" className={SECTION}>
    <h2 className={HEADING}>What you can do with your notes</h2>
    <dl className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 lg:gap-y-10">
      {FEATURES.map(({ title, text }) => (
        <div key={title}>
          <dt className="text-[18px] font-medium leading-6">{title}</dt>
          <dd className="mt-1 max-w-[24em] text-muted">{text}</dd>
        </div>
      ))}
    </dl>
  </section>
);

const FOOT_LINK = 'inline-flex h-11 items-center rounded-item hover:underline underline-offset-4';

const Footer: React.FC = () => (
  <footer className="bg-side text-white">
    <div className="mx-auto max-w-[1240px] px-5 pb-10 pt-12 lg:px-12 lg:pt-16">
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
