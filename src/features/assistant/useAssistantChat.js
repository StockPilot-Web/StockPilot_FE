import { useCallback, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiChatWithAssistant, apiDeleteAssistantConversation } from '../../services/analyticsService';
import { assistantKeys, useAssistantHistory, useAssistantScope } from './queries';

// Legacy turns saved before conversationId existed share one fallback bucket.
export const CURRENT_SESSION_ID = 'legacy';

const errorMessage = (err, fallback) =>
  err?.response?.data?.error?.message || err?.message || fallback;

function createConversationId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `conv-${crypto.randomUUID()}`;
  }
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatConversationTitle(firstQuestion, fallbackTitle) {
  const clean = (firstQuestion || '').trim();
  if (!clean) return fallbackTitle;
  return clean.length > 32 ? `${clean.slice(0, 32)}…` : clean;
}

/**
 * Mỗi đoạn hội thoại được định danh và lưu bền vững qua `conversationId` trong bảng `ai_interactions`.
 * Các tin nhắn cũ chưa có `conversationId` (NULL) vẫn được giữ gọn trong nhóm `'legacy'`.
 */
export function useAssistantChat({ isEn }) {
  const queryClient = useQueryClient();
  const { userId, storeId } = useAssistantScope();
  const historyKey = assistantKeys.history(userId, storeId);
  const history = useAssistantHistory();

  const [localSessions, setLocalSessions] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [deletingSessionId, setDeletingSessionId] = useState(null);
  const defaultDraftIdRef = useRef(createConversationId());
  const tempSeq = useRef(0);

  const serverSessions = useMemo(() => {
    const turns = history.data ?? [];
    const groups = new Map();

    for (const turn of turns) {
      const convId = turn.conversationId || CURRENT_SESSION_ID;
      let group = groups.get(convId);
      if (!group) {
        group = {
          id: convId,
          turns: [],
          lastActivityAt: turn.createdAt,
        };
        groups.set(convId, group);
      }
      group.turns.push(turn);
      group.lastActivityAt = turn.createdAt;
    }

    return Array.from(groups.values())
      .map((g) => ({
        id: g.id,
        title: g.id === CURRENT_SESSION_ID
          ? (isEn ? 'Latest Conversation' : 'Hội thoại gần nhất')
          : formatConversationTitle(g.turns[0]?.question, isEn ? 'New Chat Session' : 'Phiên trò chuyện mới'),
        turns: g.turns,
        persisted: true,
        lastActivityAt: g.lastActivityAt,
      }))
      .sort((a, b) => new Date(b.lastActivityAt || 0).getTime() - new Date(a.lastActivityAt || 0).getTime());
  }, [history.data, isEn]);

  const serverSessionIds = useMemo(() => new Set(serverSessions.map((s) => s.id)), [serverSessions]);

  const mutation = useMutation({
    mutationFn: ({ text, conversationId }) => apiChatWithAssistant(text, null, conversationId),
    onMutate: async ({ text, sessionId, conversationId, turnId }) => {
      await queryClient.cancelQueries({ queryKey: historyKey });
      const turn = {
        id: turnId,
        conversationId: conversationId ?? null,
        question: text,
        answer: null,
        actionLinks: [],
        createdAt: new Date().toISOString(),
        status: 'pending',
      };

      if (serverSessionIds.has(sessionId)) {
        queryClient.setQueryData(historyKey, (old) => [...(old ?? []).filter((t) => t.id !== turnId), turn]);
        return;
      }

      setLocalSessions((prev) => {
        const exists = prev.some((s) => s.id === sessionId);
        const title = formatConversationTitle(text, isEn ? 'New Chat Session' : 'Phiên trò chuyện mới');
        if (!exists) {
          return [{ id: sessionId, title, untitled: false, createdAt: turn.createdAt, turns: [turn] }, ...prev];
        }
        return prev.map((s) => {
          if (s.id !== sessionId) return s;
          return {
            ...s,
            untitled: false,
            title: s.untitled ? title : s.title,
            turns: [...s.turns.filter((t) => t.id !== turnId), turn],
          };
        });
      });
    },
    onSuccess: (res, { text, sessionId, conversationId, turnId }) => {
      const resolvedConvId = sessionId === CURRENT_SESSION_ID ? null : (res?.conversationId ?? conversationId ?? sessionId);
      const doneTurn = {
        id: res?.id && res.id !== 'staff-guard' ? `h-${res.id}` : turnId,
        conversationId: resolvedConvId,
        question: text,
        answer: res?.answer || (isEn ? 'No answer was returned. Please try again.' : 'Chưa nhận được câu trả lời. Vui lòng thử lại.'),
        source: res?.source,
        fallbackReason: res?.fallbackReason,
        actionLinks: res?.actionLinks || [],
        createdAt: res?.createdAt || new Date().toISOString(),
        status: 'done',
      };

      // Promote the turn into the server history cache so switching pages or F5 keeps the same conversation.
      queryClient.setQueryData(historyKey, (old) => [
        ...(old ?? []).filter((t) => t.id !== turnId && t.id !== doneTurn.id),
        doneTurn,
      ]);

      setLocalSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (sessionId === defaultDraftIdRef.current) {
        defaultDraftIdRef.current = createConversationId();
      }
      setActiveId((prev) => (prev == null || prev === sessionId ? sessionId : prev));
    },
    onError: (err, { sessionId, turnId }) => {
      const error = errorMessage(err, isEn ? 'Network error' : 'Lỗi mạng');
      if (serverSessionIds.has(sessionId)) {
        queryClient.setQueryData(historyKey, (old) =>
          (old ?? []).map((t) => (t.id === turnId ? { ...t, status: 'failed', error } : t))
        );
        return;
      }
      setLocalSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, turns: s.turns.map((t) => (t.id === turnId ? { ...t, status: 'failed', error } : t)) } : s))
      );
    },
  });

  const sessions = useMemo(() => {
    const locals = localSessions
      .filter((s) => !serverSessionIds.has(s.id))
      .map((s) => (s.untitled ? { ...s, title: isEn ? 'New Chat Session' : 'Phiên trò chuyện mới' } : s));
    const merged = [...locals, ...serverSessions];

    if (merged.length === 0) {
      return [{
        id: defaultDraftIdRef.current,
        title: isEn ? 'New Chat Session' : 'Phiên trò chuyện mới',
        turns: [],
        persisted: false,
        untitled: true,
      }];
    }
    return merged;
  }, [localSessions, serverSessions, serverSessionIds, isEn]);

  const activeSession = sessions.find((s) => s.id === activeId) ?? sessions[0];
  const isHistoryLoading = history.isPending && activeId == null && localSessions.length === 0;

  const send = useCallback((text, retryTurnId) => {
    const trimmed = text.trim();
    if (!trimmed || mutation.isPending || isHistoryLoading) return false;
    tempSeq.current += 1;
    const sessionId = activeSession.id;
    const conversationId = sessionId === CURRENT_SESSION_ID ? null : sessionId;
    mutation.mutate({
      text: trimmed,
      sessionId,
      conversationId,
      turnId: retryTurnId ?? `tmp-${Date.now()}-${tempSeq.current}`,
    });
    return true;
  }, [mutation, activeSession.id, isHistoryLoading]);

  const newChat = useCallback(() => {
    // Reuse an existing empty draft at the top instead of stacking blank untitled tabs.
    const existingEmptyDraft = localSessions.find((s) => s.untitled && s.turns.length === 0);
    if (existingEmptyDraft) {
      setActiveId(existingEmptyDraft.id);
      return;
    }
    const id = createConversationId();
    setLocalSessions((prev) => [{ id, title: '', untitled: true, createdAt: new Date().toISOString(), turns: [] }, ...prev]);
    setActiveId(id);
  }, [localSessions]);

  const deleteChat = useCallback(async (sessionId) => {
    if (!sessionId || deletingSessionId) return;
    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return;

    if (!target.persisted) {
      setLocalSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setActiveId((prev) => (prev === sessionId ? null : prev));
      return;
    }

    setDeletingSessionId(sessionId);
    try {
      await queryClient.cancelQueries({ queryKey: historyKey });
      await apiDeleteAssistantConversation(sessionId);
      const convKey = sessionId === CURRENT_SESSION_ID ? null : sessionId;
      queryClient.setQueryData(historyKey, (old) =>
        (old ?? []).filter((t) => (t.conversationId ?? null) !== convKey)
      );
      setActiveId((prev) => (prev === sessionId ? null : prev));
    } catch (err) {
      console.warn('[Assistant] Failed to archive conversation:', err);
    } finally {
      setDeletingSessionId(null);
    }
  }, [deletingSessionId, sessions, queryClient, historyKey]);

  return {
    sessions,
    activeSession,
    setActiveId,
    send,
    newChat,
    deleteChat,
    isDeletingSessionId: deletingSessionId,
    isSending: mutation.isPending,
    sendingSessionId: mutation.isPending ? mutation.variables?.sessionId : null,
    isHistoryLoading,
    isHistoryFetching: history.isFetching,
    historyError: history.isError ? errorMessage(history.error, isEn ? 'Could not load chat history' : 'Không tải được lịch sử chat') : null,
    refetchHistory: history.refetch,
  };
}
