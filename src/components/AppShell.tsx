"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ClipboardCheck,
  FileClock,
  Gauge,
  History,
  PlugZap,
  Settings,
  ShieldCheck
} from "lucide-react";
import type { ReactNode } from "react";

const navItems = [
  { href: "/", label: "Command", icon: Gauge },
  { href: "/tasks", label: "Tasks", icon: ClipboardCheck },
  { href: "/reports", label: "Reports", icon: FileClock },
  { href: "/approvals", label: "Approvals", icon: ShieldCheck },
  { href: "/integrations", label: "Integrations", icon: PlugZap },
  { href: "/audit", label: "Audit", icon: History },
  { href: "/settings", label: "Settings", icon: Settings }
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main navigation">
        <Link className="brand" href="/">
          <span className="brand-mark">P</span>
          <span>
            <strong>PharmDIQ</strong>
            <small>Executive Task Intelligence</small>
          </span>
        </Link>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link className={active ? "nav-item active" : "nav-item"} href={item.href} key={item.href}>
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <Activity size={16} aria-hidden="true" />
          <span>Human approval enforced</span>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div>
            <p className="eyebrow">Founder Command Center</p>
            <h1>PharmDIQ</h1>
          </div>
          <div className="topbar-meta">
            <span>8:00 AM report ready</span>
            <span>America/Chicago</span>
          </div>
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}
