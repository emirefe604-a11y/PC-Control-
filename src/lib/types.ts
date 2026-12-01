export interface Profile {
  id: string;
  username: string;
  avatar_url: string | null;
  created_at: string;
}

export interface Server {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
}

export interface Channel {
  id: string;
  server_id: string;
  name: string;
  created_at: string;
}

export interface Message {
  id: string;
  channel_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles?: Pick<Profile, 'username' | 'avatar_url'> | null;
  reactions?: Reaction[];
}

export interface Reaction {
  message_id: string;
  user_id: string;
  emoji: string;
  profiles?: Pick<Profile, 'username'> | null;
}
