import { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL, DEV_STUDENT_KEY } from '../services/apiClient';
import { accessToken } from '../services/authService';

// One live connection per open group: instant chat updates, who's online, who's typing, and
// the meeting (who's in the call, plus the connection setup between participants' browsers).

export interface CallParticipant {
  connection: string;
  user_id: string;
  name: string;
  mic: boolean;
  cam: boolean;
  screen: boolean;
  hand: boolean;
}

export interface CallState {
  active: boolean;
  started_by: string | null;
  participants: CallParticipant[];
}

export type LiveEvent = { type: string; [key: string]: unknown };
type Listener = (event: LiveEvent) => void;

const socketUrl = (groupId: string) => {
  const base = new URL(API_URL, window.location.href);
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${base.toString().replace(/\/$/, '')}/groups/${groupId}/live`;
};

const TYPING_MS = 4000;

export const useGroupLive = (groupId: string | null | undefined) => {
  const [connected, setConnected] = useState(false);
  const [connection, setConnection] = useState<string | null>(null);
  const [online, setOnline] = useState<string[]>([]);
  const [typing, setTyping] = useState<Record<string, { name: string; at: number }>>({});
  const [call, setCall] = useState<CallState>({ active: false, started_by: null, participants: [] });
  const socket = useRef<WebSocket | null>(null);
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    if (!groupId) return;
    let closed = false;
    let retry = 0;
    let timer: number | undefined;

    const connect = async () => {
      const token = await accessToken();
      if (closed) return;
      const ws = new WebSocket(socketUrl(groupId));
      socket.current = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token, dev_user: localStorage.getItem(DEV_STUDENT_KEY) }));
      };
      ws.onmessage = message => {
        let event: LiveEvent;
        try { event = JSON.parse(message.data); } catch { return; }
        if (event.type === 'welcome') { setConnected(true); setConnection(event.connection as string); retry = 0; }
        if (event.type === 'presence') setOnline(event.online as string[]);
        if (event.type === 'call') setCall(event as unknown as CallState);
        if (event.type === 'typing') {
          setTyping(current => ({ ...current, [event.user_id as string]: { name: event.name as string, at: Date.now() } }));
        }
        if (event.type === 'new_messages') {
          // Whoever sent it has stopped typing.
          setTyping({});
        }
        listeners.current.forEach(listener => listener(event));
      };
      ws.onclose = closeEvent => {
        setConnected(false);
        setOnline([]);
        if (socket.current === ws) socket.current = null;
        if (closed || closeEvent.code === 4401) return;
        // Try again with a growing pause (1s, 2s, 4s … up to 20s).
        timer = window.setTimeout(connect, Math.min(20000, 1000 * 2 ** retry++));
      };
    };
    connect();

    return () => {
      closed = true;
      window.clearTimeout(timer);
      socket.current?.close();
      socket.current = null;
      setConnected(false);
      setConnection(null);
      setOnline([]);
      setTyping({});
      setCall({ active: false, started_by: null, participants: [] });
    };
  }, [groupId]);

  // Typing notes fade after a few seconds without a new one.
  useEffect(() => {
    if (!Object.keys(typing).length) return;
    const timer = window.setInterval(() => {
      setTyping(current => {
        const fresh = Object.fromEntries(Object.entries(current).filter(([, t]) => Date.now() - (t as { at: number }).at < TYPING_MS));
        return Object.keys(fresh).length === Object.keys(current).length ? current : fresh;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [typing]);

  const send = useCallback((event: LiveEvent) => {
    const ws = socket.current;
    if (ws && ws.readyState === WebSocket.OPEN) { ws.send(JSON.stringify(event)); return true; }
    return false;
  }, []);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => { listeners.current.delete(listener); };
  }, []);

  return { connected, connection, online, typing, call, send, subscribe };
};

export type GroupLive = ReturnType<typeof useGroupLive>;
