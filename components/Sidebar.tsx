"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AgentIcon,
  AlertIcon,
  DashboardIcon,
  HostIcon,
  IncidentIcon,
  ReportIcon,
  ShieldIcon,
  TriageIcon,
} from "./icons";

const NAV_ITEMS = [
  { href: "/", label: "ダッシュボード", Icon: DashboardIcon },
  { href: "/incidents", label: "インシデント", Icon: IncidentIcon },
  { href: "/alerts", label: "アラート", Icon: AlertIcon },
  { href: "/hosts", label: "ホスト", Icon: HostIcon },
  { href: "/vulnerabilities", label: "脆弱性", Icon: ShieldIcon },
  { href: "/triage", label: "一次切り分け", Icon: TriageIcon },
  { href: "/agents", label: "エージェント", Icon: AgentIcon },
  { href: "/reports", label: "レポート", Icon: ReportIcon },
];

export function Sidebar() {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  return (
    <aside className="w-56 shrink-0 border-r border-border bg-panel flex flex-col">
      <div className="px-4 py-5 border-b border-border">
        <div className="text-sm font-semibold tracking-wide">ログ監視AI</div>
        <div className="text-xs text-muted mt-0.5">マルチエージェント運用監視</div>
      </div>
      <nav className="flex-1 py-3">
        {NAV_ITEMS.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground/85 hover:bg-foreground/5 hover:text-foreground transition-colors"
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      <div className="px-4 py-3 border-t border-border text-[11px] text-muted leading-relaxed">
        gemma-3-4b (8081)
        <br />
        bge-m3 (8082)
      </div>
    </aside>
  );
}
