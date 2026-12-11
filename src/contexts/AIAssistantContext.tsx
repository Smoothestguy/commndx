import React, { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { askStaff, type AssistantLink } from "@/lib/assistant";

// The staff assistant (admins and managers). It reads and explains; it never creates, changes or sends anything.
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  links?: AssistantLink[];
}

interface AIAssistantContextType {
  messages: ChatMessage[];
  isLoading: boolean;
  isOpen: boolean;
  sendMessage: (content: string) => Promise<void>;
  /** Starts a new conversation on screen. Past conversations stay in the 90-day log. */
  clearHistory: () => void;
  toggleOpen: () => void;
  setOpen: (open: boolean) => void;
}

const AIAssistantContext = createContext<AIAssistantContextType | undefined>(undefined);

export function AIAssistantProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();

  const sendMessage = useCallback(async (content: string) => {
    const text = content.trim();
    if (!text || isLoading) return;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", content: text, timestamp: new Date() }]);
    setIsLoading(true);
    const reply = await askStaff(text, chatId);
    if (reply.chat_id) setChatId(reply.chat_id);
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", content: reply.content, timestamp: new Date(), links: reply.links }]);
    setIsLoading(false);
    // "Take me to ..." opens the page; every other answer only offers links.
    const go = reply.actions?.find((a) => a.type === "navigate" && a.path);
    if (go) { navigate(go.path); setIsOpen(false); }
  }, [chatId, isLoading, navigate]);

  const clearHistory = useCallback(() => { setMessages([]); setChatId(null); }, []);
  const toggleOpen = useCallback(() => setIsOpen((prev) => !prev), []);

  return (
    <AIAssistantContext.Provider value={{ messages, isLoading, isOpen, sendMessage, clearHistory, toggleOpen, setOpen: setIsOpen }}>
      {children}
    </AIAssistantContext.Provider>
  );
}

export function useAIAssistant() {
  const context = useContext(AIAssistantContext);
  if (context === undefined) throw new Error("useAIAssistant must be used within an AIAssistantProvider");
  return context;
}
