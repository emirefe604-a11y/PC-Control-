import { useState } from 'react';
import { supabase } from '../lib/supabase';

interface Props {
  serverId: string;
  onClose: () => void;
  onCreated: () => void;
}

export default function CreateChannelModal({ serverId, onClose, onCreated }: Props) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 32);
    if (clean.length < 2) {
      setError('Kanal adı en az 2 karakter olmalı.');
      return;
    }
    setBusy(true);
    setError('');
    const { error: err } = await supabase
      .from('channels')
      .insert({ server_id: serverId, name: clean });
    setBusy(false);
    if (err) {
      setError(err.code === '23505' ? 'Bu adda bir kanal zaten var.' : err.message);
      return;
    }
    onCreated();
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Yeni metin kanalı</h2>
        {error && <div className="error-box">{error}</div>}
        <form onSubmit={create}>
          <div className="field">
            <label htmlFor="ch-name">Kanal adı</label>
            <input
              id="ch-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="örn. genel-sohbet"
              required
              autoFocus
              maxLength={32}
            />
          </div>
          <div className="row">
            <button type="button" className="btn alt" onClick={onClose}>
              İptal
            </button>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? 'Oluşturuluyor…' : 'Kanal Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
