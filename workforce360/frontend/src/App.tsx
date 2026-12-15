import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import type { Me } from './api';
import Layout from './components/Layout';
import Login from './pages/Login';
import ChangePassword from './pages/ChangePassword';
import Dashboard from './pages/Dashboard';
import Attendance from './pages/Attendance';
import Leaves from './pages/Leaves';
import People from './pages/People';
import Instructions from './pages/Instructions';
import Reports from './pages/Reports';
import Teams from './pages/Teams';
import TeamDetail from './pages/TeamDetail';
import { Splash } from './components/Splash';

function Gate({ roles, children }: { roles?: Me['role'][]; children: React.ReactNode }) {
  const { user } = useAuth();
  if (roles && user && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (user.mustChangePassword) return <ChangePassword forced />;
  return (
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
  );
}
