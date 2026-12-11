import React from "react";
import { Bot, User } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatMessage as ChatMessageType } from "@/contexts/AIAssistantContext";
import { useAIAssistant } from "@/contexts/AIAssistantContext";
import { AssistantAnswer } from "@/components/assistant/AssistantAnswer";

export function ChatMessage({ message }: { message: ChatMessageType }) {
  const { setOpen } = useAIAssistant();
  const isUser = message.role === "user";
  return (
    <div className={cn("flex gap-3 animate-fade-in", isUser ? "flex-row-reverse" : "flex-row")} data-testid={`assistant-${message.role}`}>
      <div className={cn("flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center", isUser ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
        {isUser ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
      </div>
      <div className={cn("min-w-0 max-w-[85%] rounded-2xl px-4 py-2.5", isUser ? "bg-primary text-primary-foreground rounded-br-md" : "bg-muted text-foreground rounded-bl-md")}>
        {isUser ? <p className="break-words text-sm leading-relaxed">{message.content}</p> : <AssistantAnswer content={message.content} links={message.links} onNavigate={() => setOpen(false)} />}
        <div className={cn("text-[10px] mt-1 opacity-60", isUser ? "text-right" : "text-left")}>
          {message.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}
        </div>
      </div>
    </div>
  );
}
