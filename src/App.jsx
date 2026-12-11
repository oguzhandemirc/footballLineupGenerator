import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AuthProvider, SessionScope, useAuth } from './api/AuthContext';
import { Spinner, ToastProvider } from './components/ui';
import { useHashRoute } from './hooks/useHashRoute';
import { AuthScreen } from './screens/AuthScreen';
import { GroupScreen } from './screens/GroupScreen';
import { HomeScreen } from './screens/HomeScreen';
import { InviteScreen } from './screens/InviteScreen';
import { PrivacyScreen } from './screens/PrivacyScreen';
import { TermsScreen } from './screens/TermsScreen';

function Routes() {
  const { loading, user } = useAuth();
  const route = useHashRoute();

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center text-lime-400">
        <Spinner size={40} />
      </div>
    );
  }

  let screen;
  let key;
  if (route.name === 'privacy') {
    // Mağazalar için oturumsuz açılır.
    screen = <PrivacyScreen />;
    key = 'privacy';
  } else if (route.name === 'terms') {
    screen = <TermsScreen />;
    key = 'terms';
  } else if (route.name === 'invite') {
    screen = user ? <InviteScreen code={route.code} /> : <AuthScreen inviteCode={route.code} />;
    key = `invite-${Boolean(user)}`;
  } else if (!user) {
    screen = <AuthScreen />;
    key = 'auth';
  } else if (route.name === 'group') {
    screen = <GroupScreen groupId={route.groupId} tab={route.tab} item={route.item} />;
    key = `group-${route.groupId}`;
  } else {
    screen = <HomeScreen />;
    key = 'home';
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={key}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.22 }}
      >
        {user ? <SessionScope>{screen}</SessionScope> : screen}
      </motion.div>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <Routes />
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
