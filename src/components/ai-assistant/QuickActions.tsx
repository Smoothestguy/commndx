import React from "react";
import { Button } from "@/components/ui/button";
import { 
  FileText, 
  Search, 
  TrendingUp, 
  Users, 
  Package,
  Receipt
} from "lucide-react";

interface QuickActionsProps {
  onAction: (message: string) => void;
}

const quickActions = [
  { icon: Search, label: "Find a person", message: "Find a person. I will give you the name." },
  { icon: Users, label: "Onboarding problems", message: "Who had onboarding problems in the last 7 days, and what should staff do for each?" },
  { icon: TrendingUp, label: "Watch log", message: "What did the watcher flag in the last 3 days?" },
  { icon: Receipt, label: "Hours this week", message: "Who has the most hours this week? Flag anyone over 84." },
  { icon: Package, label: "Site today", message: "Show today's roster status for a site. I will give you the site name." },
  { icon: FileText, label: "Postings", message: "List open job postings with their application counts." },
];

export function QuickActions({ onAction }: QuickActionsProps) {
  return (
    <div className="p-4 space-y-3">
      <p className="text-sm text-muted-foreground">Try asking:</p>
      <div className="grid grid-cols-2 gap-2">
        {quickActions.map((action, index) => (
          <Button
            key={index}
            variant="outline"
            size="sm"
            className="h-auto py-3 px-3 flex flex-col items-center gap-1.5 text-xs"
            onClick={() => onAction(action.message)}
          >
            <action.icon className="h-4 w-4" />
            <span>{action.label}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
