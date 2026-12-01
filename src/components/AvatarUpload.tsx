import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

interface Props {
  profile: Profile;
  onUpdate: (p: Profile) => void;
}

export default function AvatarUpload({ profile, onUpdate }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(''), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const upload = async (file: File) => {
    setError('');
    if (!file.type.startsWith('image/')) {
      setError('Lütfen bir resim dosyası seçin.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Dosya 2 MB altında olmalı.');
      return;
    }
    setBusy(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
      const path = `${profile.id}/avatar.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from('avatars').getPublicUrl(path);
      const { data: updated, error: dbErr } = await supabase
        .from('profiles')
        .update({ avatar_url: data.publicUrl })
        .eq('id', profile.id)
        .select()
        .maybeSingle();
      if (dbErr) throw dbErr;
      if (updated) onUpdate(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yükleme başarısız');
    } finally {
      setBusy(false);
    }
  };

  const initial = profile.username?.charAt(0).toUpperCase() || '?';

  return (
    <button
      type="button"
      className="avatar"
      title={busy ? 'Yükleniyor…' : 'Profil fotoğrafını değiştir'}
      onClick={() => !busy && fileRef.current?.click()}
      style={{ cursor: busy ? 'wait' : 'pointer' }}
    >
      {profile.avatar_url ? (
        <img src={profile.avatar_url} alt={profile.username} />
      ) : (
        initial
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = '';
        }}
      />
    </button>
  );
}
