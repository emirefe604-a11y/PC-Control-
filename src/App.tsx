import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import type { Profile } from './lib/types';
import Auth from './components/Auth';
import ChatApp from './components/ChatApp';

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        setUserId(session.user.id);
        const { data } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle();
        if (data) setProfile(data);
      }
      setLoading(false);
    };
    load();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        (async () => {
          if (session?.user) {
            setUserId(session.user.id);
            const { data } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .maybeSingle();
            if (data) setProfile(data);
          } else {
            setProfile(null);
            setUserId(null);
          }
        })();
      }
    );
    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  if (loading) {
    return <div className="auth-wrap"><div className="loader">Yükleniyor…</div></div>;
  }

  if (!profile || !userId) {
    return <Auth />;
  }

  return <ChatApp profile={profile} userId={userId} onSignOut={signOut} />;
}
