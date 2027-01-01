import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { Auth } from './pages/Auth';
import { About, NotFound, Privacy, Terms } from './pages/InfoPages';

// The landing page loads first; each signed-in page (and Nova) loads when it's first opened.
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Exams = lazy(() => import('./pages/Exams').then(m => ({ default: m.Exams })));
const SubjectExams = lazy(() => import('./pages/SubjectExams').then(m => ({ default: m.SubjectExams })));
const SubjectWorkspace = lazy(() => import('./pages/SubjectWorkspace').then(m => ({ default: m.SubjectWorkspace })));
const Groups = lazy(() => import('./pages/Groups').then(m => ({ default: m.Groups })));
const Planner = lazy(() => import('./pages/Planner').then(m => ({ default: m.Planner })));
const Progress = lazy(() => import('./pages/Progress').then(m => ({ default: m.Progress })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const Admin = lazy(() => import('./pages/Admin').then(m => ({ default: m.Admin })));
const NovaAssistant = lazy(() => import('./components/NovaAssistant').then(m => ({ default: m.NovaAssistant })));
import { FeedbackHost } from './components/Feedback';
import { useAuth } from './services/authService';

// Once the first page has settled, fetch the others quietly, so opening one doesn't wait for its code.
const fetchPages = () => { import('./pages/Dashboard'); import('./pages/Exams'); import('./pages/SubjectExams'); import('./pages/SubjectWorkspace'); import('./pages/Planner'); import('./pages/Progress'); import('./pages/Groups'); import('./pages/Settings'); };

const PageFallback: React.FC = () => (
  <div className="flex min-h-dvh bg-ground" aria-busy="true" aria-label="Loading page">
    <div className="hidden w-[272px] shrink-0 bg-side lg:block" />
    <div className="min-w-0 flex-1 px-4 pt-6 lg:px-10 lg:pt-9">
      <div className="mx-auto max-w-[1640px] space-y-5 animate-pulse">
        <div className="h-10 w-56 rounded-full bg-field" />
        <div className="h-28 rounded-panel bg-panel" />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-44 rounded-panel bg-panel" />
          <div className="h-44 rounded-panel bg-panel" />
        </div>
      </div>
    </div>
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { ready, signedIn } = useAuth();
  useEffect(() => {
    if (!signedIn) return;
    const timer = window.setTimeout(fetchPages, 2500);
    return () => window.clearTimeout(timer);
  }, [signedIn]);
  if (!ready) return <PageFallback />;
  return signedIn ? <>{children}</> : <Navigate to="/" replace />;
};

// A fresh workspace per subject, so one subject's state never carries into another.
const SubjectRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <SubjectWorkspace key={id} />;
};

const SubjectExamsRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <SubjectExams key={id} />;
};

// The assistant belongs to the signed-in app, not the landing page.
const Assistants: React.FC = () => {
  const { pathname } = useLocation();
  const { signedIn: isAuth } = useAuth();
  const publicPages = ['/', '/about', '/privacy', '/terms'];
  if (!isAuth || publicPages.includes(pathname)) return null;
  // Group chats have their own message box; Nova stays out of the way there.
  if (pathname.startsWith('/groups')) return null;
  return <Suspense fallback={null}><NovaAssistant /></Suspense>;
};

const App: React.FC = () => {
  return (
    <BrowserRouter>
      {/* Nova opens beside the page and pushes it over. */}
      <div className="min-h-dvh lg:flex">
        <div className="min-w-0 flex-1">
        <Suspense fallback={<PageFallback />}>
        <Routes>
          <Route path="/" element={<Auth />} />
          <Route path="/dashboard" element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          } />
          <Route path="/exams" element={
            <ProtectedRoute>
              <Exams />
            </ProtectedRoute>
          } />
          <Route path="/subject/:id" element={
            <ProtectedRoute>
              <SubjectRoute />
            </ProtectedRoute>
          } />
          <Route path="/subject/:id/exams" element={
            <ProtectedRoute>
              <SubjectExamsRoute />
            </ProtectedRoute>
          } />
          <Route path="/groups" element={<ProtectedRoute><Groups /></ProtectedRoute>} />
          <Route path="/groups/:groupId" element={<ProtectedRoute><Groups /></ProtectedRoute>} />
          <Route path="/planner" element={<ProtectedRoute><Planner /></ProtectedRoute>} />
          <Route path="/progress" element={<ProtectedRoute><Progress /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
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
