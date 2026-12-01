import { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function Auth() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username } },
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bir hata oluştu');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <h1>{mode === 'signin' ? 'RigNabız Sohbet' : 'Hesap Oluştur'}</h1>
        <p className="sub">
          {mode === 'signin'
            ? 'Sohbete katılmak için giriş yapın.'
            : 'Kullanıcı adı, e-posta ve şifre belirleyin.'}
        </p>
        {error && <div className="error-box">{error}</div>}
        <form onSubmit={submit}>
          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="username">Kullanıcı adı</label>
              <input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="örn. ahmet"
                required
                minLength={2}
                maxLength={24}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">E-posta</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ornek@mail.com"
              required
              autoComplete="email"
            />
          </div>
          <div className="field">
            <label htmlFor="password">Şifre</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="En az 6 karakter"
              required
              minLength={6}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </div>
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Lütfen bekleyin…' : mode === 'signin' ? 'Giriş Yap' : 'Kayıt Ol'}
          </button>
        </form>
        <button
          className="btn alt"
          style={{ marginTop: 10 }}
          onClick={() => {
            setMode(mode === 'signin' ? 'signup' : 'signin');
            setError('');
          }}
        >
          {mode === 'signin' ? 'Hesabım yok, kayıt ol' : 'Zaten hesabım var, giriş yap'}
        </button>
      </div>
    </div>
  );
}
