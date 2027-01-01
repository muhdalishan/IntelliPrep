import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { Auth } from './pages/Auth';
import { About, NotFound, Privacy, Terms } from './pages/InfoPages';

// The landing page loads first; each signed-in page (and Ollie) loads when it's first opened.
const AppFrame = lazy(() => import('./components/AppShell').then(m => ({ default: m.AppFrame })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const SubjectWorkspace = lazy(() => import('./pages/SubjectWorkspace').then(m => ({ default: m.SubjectWorkspace })));
const Groups = lazy(() => import('./pages/Groups').then(m => ({ default: m.Groups })));
const Planner = lazy(() => import('./pages/Planner').then(m => ({ default: m.Planner })));
const Progress = lazy(() => import('./pages/Progress').then(m => ({ default: m.Progress })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const Profile = lazy(() => import('./pages/Profile').then(m => ({ default: m.Profile })));
const Admin = lazy(() => import('./pages/Admin').then(m => ({ default: m.Admin })));
const NovaAssistant = lazy(() => import('./components/NovaAssistant').then(m => ({ default: m.NovaAssistant })));
import { FeedbackHost } from './components/Feedback';
import { useAuth } from './services/authService';
import { useBlocked } from './services/blocked';
import { Blocked } from './pages/Blocked';

// Once the first page has settled, fetch the others quietly, so opening one doesn't wait for its code.
const fetchPages = () => { import('./pages/Dashboard'); import('./pages/SubjectWorkspace'); import('./pages/Planner'); import('./pages/Progress'); import('./pages/Groups'); import('./pages/Settings'); };

/** The page while its code loads, beside the sidebar that is already there. */
const PageLoading: React.FC = () => (
  <div className="min-w-0 flex-1 px-4 pt-6 lg:px-10 lg:pt-9" aria-busy="true" aria-label="Loading page">
    <div className="mx-auto max-w-[1640px] space-y-5 animate-pulse">
      <div className="h-10 w-56 rounded-full bg-field" />
      <div className="h-28 rounded-panel bg-panel" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-44 rounded-panel bg-panel" />
        <div className="h-44 rounded-panel bg-panel" />
      </div>
    </div>
  </div>
);

const PageFallback: React.FC = () => (
  <div className="flex min-h-dvh bg-ground">
    <div className="hidden w-[272px] shrink-0 bg-side lg:block" />
    <PageLoading />
  </div>
);

/** Everything behind sign-in, in one frame that stays while the pages in it change. */
const SignedIn: React.FC = () => {
  const { ready, signedIn } = useAuth();
  useEffect(() => {
    if (!signedIn) return;
    const timer = window.setTimeout(fetchPages, 2500);
    return () => window.clearTimeout(timer);
  }, [signedIn]);
  if (!ready) return <PageFallback />;
  return signedIn ? <AppFrame><Suspense fallback={<PageLoading />}><Outlet /></Suspense></AppFrame> : <Navigate to="/" replace />;
};

// A fresh workspace per subject, so one subject's state never carries into another.
const SubjectRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <SubjectWorkspace key={id} />;
};

// A subject's exams are a section of the subject; this address is kept for links made earlier.
const SubjectExamsRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const tab = new URLSearchParams(useLocation().search).get('tab');
  return <Navigate to={`/subject/${id}?tab=${tab === 'papers' ? 'papers' : tab === 'predictions' ? 'guess-engine' : 'exam'}`} replace />;
};

// The assistant belongs to the signed-in app, not the landing page.
const Assistants: React.FC = () => {
  const { pathname } = useLocation();
  const { signedIn: isAuth } = useAuth();
  const publicPages = ['/', '/about', '/privacy', '/terms'];
  if (!isAuth || publicPages.includes(pathname)) return null;
  // Group chats have their own message box; Ollie stays out of the way there.
  if (pathname.startsWith('/groups')) return null;
  return <Suspense fallback={null}><NovaAssistant /></Suspense>;
};

const App: React.FC = () => {
  const blocked = useBlocked();
  if (blocked !== null) return <Blocked reason={blocked} />;
  return (
    <BrowserRouter>
      {/* Ollie opens beside the page and pushes it over. */}
      <div className="min-h-dvh lg:flex">
        <div className="min-w-0 flex-1">
        <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Auth />} />
          <Route element={<SignedIn />}>
            <Route path="/dashboard" element={<Dashboard />} />
            {/* The page is gone; old links and bookmarks go home. */}
            <Route path="/exams" element={<Navigate to="/dashboard" replace />} />
            <Route path="/subject/:id" element={<SubjectRoute />} />
            <Route path="/subject/:id/exams" element={<SubjectExamsRoute />} />
            <Route path="/groups" element={<Groups />} />
            <Route path="/groups/:groupId" element={<Groups />} />
            <Route path="/planner" element={<Planner />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/admin" element={<Admin />} />
          </Route>
          <Route path="/about" element={<About />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </div>
        <Assistants />
        <FeedbackHost />
      </div>
    </BrowserRouter>
  );
};

export default App;
