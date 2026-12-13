import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { Auth } from './pages/Auth';
import { About, NotFound, Privacy, Terms } from './pages/InfoPages';

// The landing page loads first; each signed-in page (and Nova) loads when it's first opened.
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const SubjectWorkspace = lazy(() => import('./pages/SubjectWorkspace').then(m => ({ default: m.SubjectWorkspace })));
const Groups = lazy(() => import('./pages/Groups').then(m => ({ default: m.Groups })));
const Planner = lazy(() => import('./pages/Planner').then(m => ({ default: m.Planner })));
const Progress = lazy(() => import('./pages/Progress').then(m => ({ default: m.Progress })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const NovaAssistant = lazy(() => import('./components/NovaAssistant').then(m => ({ default: m.NovaAssistant })));
import { FeedbackHost } from './components/Feedback';
import { useAuth } from './services/authService';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { ready, signedIn } = useAuth();
  if (!ready) return <div className="min-h-screen bg-[#fafbff] dark:bg-slate-950" aria-busy="true" />;
  return signedIn ? <>{children}</> : <Navigate to="/" replace />;
};

// A fresh workspace per subject, so one subject's state never carries into another.
const SubjectRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <SubjectWorkspace key={id} />;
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

// Each page fades in when you move between pages (not between tabs of the same page).
const PageTransition: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  return <div key={pathname} className="ip-page">{children}</div>;
};

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <div className="antialiased text-gray-900 dark:text-gray-100 min-h-screen">
        <PageTransition>
        <Suspense fallback={<div className="min-h-screen bg-gray-100/70 dark:bg-gray-950" aria-busy="true" />}>
        <Routes>
          <Route path="/" element={<Auth />} />
          <Route path="/dashboard" element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          } />
          <Route path="/subject/:id" element={
            <ProtectedRoute>
              <SubjectRoute />
            </ProtectedRoute>
          } />
          <Route path="/groups" element={<ProtectedRoute><Groups /></ProtectedRoute>} />
          <Route path="/groups/:groupId" element={<ProtectedRoute><Groups /></ProtectedRoute>} />
          <Route path="/planner" element={<ProtectedRoute><Planner /></ProtectedRoute>} />
          <Route path="/progress" element={<ProtectedRoute><Progress /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          <Route path="/about" element={<About />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </PageTransition>
        <Assistants />
        <FeedbackHost />
      </div>
    </BrowserRouter>
  );
};

export default App;