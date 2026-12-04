import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import QuizLibrary from './pages/quiz/QuizLibrary';
import QuizEditor from './pages/quiz/QuizEditor';
import HostGame from './pages/quiz/HostGame';
import PlayGame from './pages/quiz/PlayGame';
import GameResults from './pages/quiz/GameResults';
import TikTokCompetition from './pages/tiktok/TikTokCompetition';
import PublicReport from './pages/tiktok/PublicReport';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';

// Сайтта екі бөлім қалды: «Шоқжұлдыз» (тірі викторина) және медианың
// TikTok жарысы. Медиа өз бетіне, қалғандардың бәрі Шоқжұлдызға.
function HomeRedirect() {
  let role;
  try { role = JSON.parse(localStorage.getItem('user') || '{}').role; } catch { role = null; }
  const home = role === 'media' ? '/tiktok' : '/quizzes';
  return <Navigate to={home} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />

        {/* ⚡ Шоқжұлдыз, тірі викторина: құру, жүргізу, нәтиже. Ойыншыға
            аккаунт керек емес — /play PIN арқылы ашық. */}
        <Route path="/play" element={<PlayGame />} />

        {/* 🔗 TikTok жарысының ашық есебі (жюри мен бөлімдерге, құпия сілтеме арқылы) */}
        <Route path="/r/:token" element={<PublicReport />} />
        <Route path="/quizzes" element={<ProtectedRoute><QuizLibrary /></ProtectedRoute>} />
        <Route path="/quizzes/:id" element={<ProtectedRoute><QuizEditor /></ProtectedRoute>} />
        <Route path="/host/:id" element={<ProtectedRoute><HostGame /></ProtectedRoute>} />
        <Route path="/games/:id/results" element={<ProtectedRoute><GameResults /></ProtectedRoute>} />

        {/* 🎬 TikTok жарысы: бөлімдер рейтингі, жюри, анализ (тек media) */}
        <Route path="/tiktok" element={<ProtectedRoute><TikTokCompetition /></ProtectedRoute>} />

        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </AuthProvider>
  );
}