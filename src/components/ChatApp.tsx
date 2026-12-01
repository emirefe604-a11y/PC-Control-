import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { Channel, Message, Profile, Reaction, Server } from '../lib/types';
import AvatarUpload from './AvatarUpload';
import CreateChannelModal from './CreateChannelModal';
import EmojiPicker from './EmojiPicker';

interface Props {
  profile: Profile;
  userId: string;
  onSignOut: () => void;
}

export default function ChatApp({ profile, userId, onSignOut }: Props) {
  const [servers, setServers] = useState<Server[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeServer, setActiveServer] = useState<Server | null>(null);
  const [activeChannel, setActiveChannel] = useState<Channel | null>(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [showChannelModal, setShowChannelModal] = useState(false);
  const [showServerModal, setShowServerModal] = useState(false);
  const [newServerName, setNewServerName] = useState('');
  const [serverError, setServerError] = useState('');
  const [reactionFor, setReactionFor] = useState<string | null>(null);
  const [currentProfile, setCurrentProfile] = useState(profile);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadServers = useCallback(async () => {
    const { data, error } = await supabase
      .from('servers')
      .select('*')
      .order('created_at');
    if (!error && data) setServers(data);
    setLoading(false);
  }, []);

  const loadChannels = useCallback(async (serverId: string) => {
    const { data, error } = await supabase
      .from('channels')
      .select('*')
      .eq('server_id', serverId)
      .order('created_at');
    if (!error && data) setChannels(data);
  }, []);

  const loadMessages = useCallback(async (channelId: string) => {
    const { data, error } = await supabase
      .from('messages')
      .select(
        '*, profiles(username, avatar_url), reactions(message_id, user_id, emoji, profiles(username))'
      )
      .eq('channel_id', channelId)
      .order('created_at');
    if (!error && data) setMessages(data as Message[]);
  }, []);

  useEffect(() => {
    loadServers();
    const ch = supabase
      .channel('servers-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'servers' }, () => {
        loadServers();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadServers]);

  useEffect(() => {
    if (!activeServer) return;
    loadChannels(activeServer.id);
    const ch = supabase
      .channel(`channels-${activeServer.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'channels', filter: `server_id=eq.${activeServer.id}` },
        () => loadChannels(activeServer.id)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [activeServer, loadChannels]);

  useEffect(() => {
    if (!activeChannel) return;
    loadMessages(activeChannel.id);
    const ch = supabase
      .channel(`messages-${activeChannel.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `channel_id=eq.${activeChannel.id}` },
        () => loadMessages(activeChannel.id)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reactions' },
        () => loadMessages(activeChannel.id)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [activeChannel, loadMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const createServer = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newServerName.trim();
    if (name.length < 2) {
      setServerError('Sunucu adı en az 2 karakter olmalı.');
      return;
    }
    const { data, error } = await supabase
      .from('servers')
      .insert({ name })
      .select()
      .maybeSingle();
    if (error || !data) {
      setServerError(error?.message || 'Sunucu oluşturulamadı.');
      return;
    }
    setShowServerModal(false);
    setNewServerName('');
    setServerError('');
    await loadServers();
    setActiveServer(data);
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !activeChannel || sending) return;
    setSending(true);
    const { error } = await supabase
      .from('messages')
      .insert({ channel_id: activeChannel.id, content });
    setSending(false);
    if (!error) setDraft('');
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    const { data: existing } = await supabase
      .from('reactions')
      .select('message_id')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .eq('emoji', emoji)
      .maybeSingle();
    if (existing) {
      await supabase
        .from('reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', userId)
        .eq('emoji', emoji);
    } else {
      await supabase.from('reactions').insert({ message_id: messageId, emoji });
    }
    if (activeChannel) loadMessages(activeChannel.id);
  };

  const reactionSummary = (msgs: Reaction[] | undefined) => {
    const groups = new Map<string, { count: number; mine: boolean; users: string[] }>();
    for (const r of msgs || []) {
      const g = groups.get(r.emoji) || { count: 0, mine: false, users: [] };
      g.count += 1;
      if (r.user_id === userId) g.mine = true;
      if (r.profiles?.username) g.users.push(r.profiles.username);
      groups.set(r.emoji, g);
    }
    return groups;
  };

  const pickServer = (s: Server) => {
    setActiveServer(s);
    setActiveChannel(null);
    setChannels([]);
    setMessages([]);
  };

  const grouped = new Map<string, Message[]>();
  for (const m of messages) {
    const day = new Date(m.created_at).toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const arr = grouped.get(day) || [];
    arr.push(m);
    grouped.set(day, arr);
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="sidebar-header">
          <span>Sunucular</span>
          <button className="icon-btn" title="Yeni sunucu" onClick={() => setShowServerModal(true)}>
            +
          </button>
        </div>
        <ul className="server-list">
          {loading && <li className="loader">Yükleniyor…</li>}
          {servers.map((s) => (
            <li key={s.id}>
              <button
                className={`server-item${activeServer?.id === s.id ? ' active' : ''}`}
                onClick={() => pickServer(s)}
              >
                {s.name}
              </button>
            </li>
          ))}
        </ul>
        {activeServer && (
          <>
            <div className="section-label">
              Metin Kanalları
              <button
                className="icon-btn"
                title="Kanal ekle"
                style={{ float: 'right', marginTop: -4 }}
                onClick={() => setShowChannelModal(true)}
              >
                +
              </button>
            </div>
            <ul className="channel-list">
              {channels.map((c) => (
                <li key={c.id}>
                  <button
                    className={`channel-item${activeChannel?.id === c.id ? ' active' : ''}`}
                    onClick={() => setActiveChannel(c)}
                  >
                    <span className="hash">#</span> {c.name}
                  </button>
                </li>
              ))}
              {channels.length === 0 && (
                <li className="loader">Henüz kanal yok. + ile ekleyin.</li>
              )}
            </ul>
          </>
        )}
        <div className="sidebar-footer">
          <AvatarUpload profile={currentProfile} onUpdate={setCurrentProfile} />
          <div className="who">
            <div className="name">{currentProfile.username}</div>
            <div className="actions">
              <button className="link-btn" onClick={onSignOut}>
                Çıkış
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="chat">
        {activeChannel ? (
          <>
            <div className="chat-header">
              <span className="hash">#</span> {activeChannel.name}
              <span className="desc">— {activeServer?.name}</span>
            </div>
            <div className="messages" ref={scrollRef}>
              {messages.length === 0 && (
                <div className="empty-state">
                  <h2>#{activeChannel.name} kanalına hoş geldiniz</h2>
                  <span>İlk mesajı siz yazın.</span>
                </div>
              )}
              {[...grouped.entries()].map(([day, msgs]) => (
                <div key={day}>
                  <div className="day-divider">{day}</div>
                  {msgs.map((m) => {
                    const groups = reactionSummary(m.reactions);
                    return (
                      <div key={m.id} className="msg">
                        <div className="avatar">
                          {m.profiles?.avatar_url ? (
                            <img src={m.profiles.avatar_url} alt={m.profiles.username} />
                          ) : (
                            m.profiles?.username?.charAt(0).toUpperCase() || '?'
                          )}
                        </div>
                        <div className="body">
                          <div className="meta">
                            <span className="author">{m.profiles?.username || 'Bilinmeyen'}</span>
                            <span className="time">
                              {new Date(m.created_at).toLocaleTimeString('tr-TR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <div className="content">{m.content}</div>
                          {(m.reactions?.length || reactionFor === m.id) && (
                            <div className="reactions-row">
                              {[...groups.entries()].map(([emoji, g]) => (
                                <button
                                  key={emoji}
                                  className={`reaction-chip${g.mine ? ' mine' : ''}`}
                                  title={g.users.join(', ')}
                                  onClick={() => toggleReaction(m.id, emoji)}
                                >
                                  {emoji} <span className="count">{g.count}</span>
                                </button>
                              ))}
                              <button
                                className="add-reaction"
                                title="Tepki ekle"
                                style={{ opacity: 1 }}
                                onClick={() =>
                                  setReactionFor(reactionFor === m.id ? null : m.id)
                                }
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                        {reactionFor === m.id && (
                          <EmojiPicker onPick={(emoji: string) => {
                            setReactionFor(null);
                            toggleReaction(m.id, emoji);
                          }} />
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <form className="composer" onSubmit={sendMessage}>
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`#${activeChannel.name} kanalına mesaj yaz…`}
                maxLength={2000}
              />
              <EmojiPicker onPick={(e: string) => setDraft((d) => d + e)} />
              <button type="submit" disabled={!draft.trim() || sending}>
                Gönder
              </button>
            </form>
          </>
        ) : (
          <div className="empty-state">
            <h2>{activeServer ? 'Bir kanal seçin' : 'Bir sunucu seçin veya oluşturun'}</h2>
            <span>
              {activeServer
                ? 'Soldaki listeden bir metin kanalı seçin veya + ile yeni kanal ekleyin.'
                : 'Soldaki + düğmesiyle yeni bir sunucu oluşturabilirsiniz.'}
            </span>
          </div>
        )}
      </main>

      {showChannelModal && activeServer && (
        <CreateChannelModal
          serverId={activeServer.id}
          onClose={() => setShowChannelModal(false)}
          onCreated={() => loadChannels(activeServer.id)}
        />
      )}

      {showServerModal && (
        <div className="modal-backdrop" onClick={() => setShowServerModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Yeni sunucu</h2>
            {serverError && <div className="error-box">{serverError}</div>}
            <form onSubmit={createServer}>
              <div className="field">
                <label htmlFor="srv-name">Sunucu adı</label>
                <input
                  id="srv-name"
                  value={newServerName}
                  onChange={(e) => setNewServerName(e.target.value)}
                  placeholder="örn. Yazılım Ekibi"
                  required
                  autoFocus
                  maxLength={48}
                />
              </div>
              <div className="row">
                <button type="button" className="btn alt" onClick={() => setShowServerModal(false)}>
                  İptal
                </button>
                <button type="submit" className="btn">
                  Oluştur
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

