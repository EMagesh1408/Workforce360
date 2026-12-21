import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import type { Me } from './api';
import Layout from './components/Layout';
import Login from './pages/Login';
import ChangePassword from './pages/ChangePassword';
import { Splash } from './components/Splash';

// The dashboard (admin/head/employee views, dial, register) and secondary
// pages load on demand, so the sign-in page — everyone's first paint —
// doesn't carry them. The service worker caches the chunk after first use.
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Leaves = lazy(() => import('./pages/Leaves'));
const People = lazy(() => import('./pages/People'));
const Instructions = lazy(() => import('./pages/Instructions'));
const Reports = lazy(() => import('./pages/Reports'));
const Teams = lazy(() => import('./pages/Teams'));
const TeamDetail = lazy(() => import('./pages/TeamDetail'));

function Gate({ roles, children }: { roles?: Me['role'][]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (roles && user && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

const pageFallback = (
  <div role="status" aria-label="Loading page">
    <div className="skeleton mb-4 h-24" />
    <div className="skeleton h-72" />
  </div>
);

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (user.mustChangePassword) return <ChangePassword forced />;
  return (
    <Suspense fallback={pageFallback}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="leaves" element={<Leaves />} />
          <Route path="teams" element={<Gate roles={['admin']}><Teams /></Gate>} />
          <Route path="teams/:id" element={<Gate roles={['admin']}><TeamDetail /></Gate>} />
          <Route path="people" element={<Gate roles={['admin', 'team_head']}><People /></Gate>} />
          <Route path="instructions" element={<Instructions />} />
          <Route path="reports" element={<Gate roles={['admin', 'team_head']}><Reports /></Gate>} />
          <Route path="password" element={<ChangePassword />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
