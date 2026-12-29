import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart2, ChartPie, BookOpen, CalendarDays, ChevronsUpDown, FileText, Gift, GraduationCap, HelpCircle,
  IdCard, Layers, LayoutDashboard, LogOut, Menu, Star, TrendingUp, Trophy, Upload, UserCog, UserCircle, Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, useSidebar,
} from '@/components/ui/sidebar';
import { PersonAvatar } from '@/components/app/PersonAvatar';
import { useAuth } from '../context/AuthContext';
import { User, UserRole } from '../types';
import { useScrollRestoration } from '../hooks/useScrollRestoration';
import NotificationBell from './NotificationBell';
import WelcomeModal from './WelcomeModal';
import WhatsNewModal from './WhatsNewModal';

interface NavItem { to: string; label: string; short?: string; icon: LucideIcon }
interface NavSection { label?: string; items: NavItem[] }

const NAV = {
  dashboard: { to: '/dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  prospects: { to: '/prospects', label: 'Prospects', icon: Users },
  calendar: { to: '/events', label: 'Calendar', icon: CalendarDays },
  coaching: { to: '/coaching', label: 'Coaching', icon: GraduationCap },
  leaderboard: { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  points: { to: '/points', label: 'My Points', icon: Star },
  salesReport: { to: '/sales-report', label: 'Sales Report', icon: BarChart2 },
  group: { to: '/group', label: 'Group Progress', short: 'Group', icon: TrendingUp },
  groupSales: { to: '/group-sales-report', label: 'Group Sales Report', icon: BarChart2 },
  reports: { to: '/reports', label: 'Performance Reports', icon: ChartPie },
  users: { to: '/users', label: 'User Management', icon: UserCog },
  groups: { to: '/admin-groups', label: 'Group Management', icon: Layers },
  rewards: { to: '/admin-rewards', label: 'Rewards Config', icon: Gift },
  codes: { to: '/admin-agent-codes', label: 'Agent Codes', icon: IdCard },
  import: { to: '/import', label: 'Import Data', icon: Upload },
  tutorials: { to: '/tutorials', label: 'Tutorials', icon: BookOpen },
  support: { to: '/support', label: 'Support', icon: HelpCircle },
} satisfies Record<string, NavItem>;

function sectionsFor(role: UserRole | undefined): NavSection[] {
  const hasOwnSales = role === UserRole.AGENT || role === UserRole.GROUP_LEADER;
  const isAdmin = role === UserRole.ADMIN;
  const isManagement = role !== undefined && role !== UserRole.AGENT;
  return [
    {
      items: [
        NAV.dashboard,
        ...(hasOwnSales || isAdmin ? [NAV.prospects] : []),
        NAV.calendar,
        NAV.coaching,
        NAV.leaderboard,
        // Trainers, master trainers and admins have no production of their own.
        ...(hasOwnSales ? [NAV.points, NAV.salesReport] : []),
      ],
    },
    ...(isManagement ? [{ label: 'Group', items: [NAV.group, NAV.groupSales, ...(hasOwnSales ? [] : [NAV.reports])] }] : []),
    ...(isAdmin ? [{ label: 'Admin', items: [NAV.users, NAV.groups, NAV.rewards, NAV.codes, NAV.import] }] : []),
    { label: 'Help', items: [NAV.tutorials, NAV.support] },
  ];
}

/** The four pages a role opens most. Everything else is behind Menu. */
function tabsFor(role: UserRole | undefined): NavItem[] {
  return role === UserRole.TRAINER || role === UserRole.MASTER_TRAINER
    ? [NAV.dashboard, NAV.calendar, NAV.coaching, NAV.group]
    : [NAV.dashboard, NAV.prospects, NAV.calendar, NAV.coaching];
}

const roleLabel = (user: User | null) => user?.role.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()) ?? '';

const AppSidebar: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { setOpenMobile, isMobile } = useSidebar();

  return (
    <Sidebar>
      <SidebarHeader className="h-16 flex-row items-center justify-between px-4">
        <Link to="/dashboard" className="rounded-md outline-offset-4">
          <img src="/vistaq-logo.png" alt="VistaQ" className="h-8 w-auto" />
        </Link>
        {!isMobile && <NotificationBell className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-white aria-expanded:bg-sidebar-accent aria-expanded:text-white" />}
      </SidebarHeader>

      <SidebarContent className="gap-0 px-1">
        <nav aria-label="Main">
          {sectionsFor(currentUser?.role).map((section, i) => (
            <SidebarGroup key={section.label ?? i}>
              {section.label && <SidebarGroupLabel>{section.label}</SidebarGroupLabel>}
              <SidebarGroupContent>
                <SidebarMenu>
                  {section.items.map(({ to, label, icon: Icon }) => (
                    <SidebarMenuItem key={to}>
                      <SidebarMenuButton asChild isActive={isAt(pathname, to)} className="h-9 gap-3 px-3 pointer-coarse:h-11">
                        <Link to={to} aria-current={isAt(pathname, to) ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                          <Icon aria-hidden /> <span>{label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="gap-3">
              <PersonAvatar name={currentUser?.name} className="*:bg-sidebar-accent *:text-white" />
              <span className="min-w-0 flex-1 text-left">
                <span className="block truncate text-sm font-medium text-white">{currentUser?.name}</span>
                <span className="block truncate text-xs">{roleLabel(currentUser)}</span>
              </span>
              <ChevronsUpDown className="size-4" aria-hidden />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
            <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{currentUser?.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { setOpenMobile(false); navigate('/profile'); }}><UserCircle aria-hidden /> Profile settings</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate('/privacy-policy')}><FileText aria-hidden /> Privacy policy</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => logout()}><LogOut aria-hidden /> Sign out</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Version 3.0</DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
    </Sidebar>
  );
};

/** Phones and tablets: thumb-reach tabs for the everyday pages, with the rest behind Menu. */
const BottomTabs: React.FC = () => {
  const { currentUser } = useAuth();
  const { pathname } = useLocation();
  const { openMobile, setOpenMobile } = useSidebar();
  const tabs = tabsFor(currentUser?.role);
  const inTabs = tabs.some(t => isAt(pathname, t.to));
  const tabClass = (active: boolean) => cn(
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium outline-none focus-visible:bg-secondary',
    active ? 'text-primary' : 'text-muted-foreground',
  );

  return (
    <nav aria-label="Quick access" className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-card pb-[env(safe-area-inset-bottom)] xl:hidden">
      {tabs.map(({ to, label, short, icon: Icon }) => (
        <Link key={to} to={to} aria-current={isAt(pathname, to) ? 'page' : undefined} className={tabClass(isAt(pathname, to))}>
          <Icon className="size-5" strokeWidth={isAt(pathname, to) ? 2.25 : 1.75} aria-hidden /> {short ?? label}
        </Link>
      ))}
      <button type="button" aria-haspopup="dialog" aria-expanded={openMobile} onClick={() => setOpenMobile(true)} className={tabClass(!inTabs)}>
        <Menu className="size-5" strokeWidth={inTabs ? 1.75 : 2.25} aria-hidden /> Menu
      </button>
    </nav>
  );
};

/** A page below another one, such as a single prospect, keeps the parent marked in the menu. */
function isAt(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useScrollRestoration();

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-sidebar px-4 xl:hidden">
          <Link to="/dashboard" className="flex h-11 items-center rounded-md"><img src="/vistaq-logo.png" alt="VistaQ" className="h-7 w-auto" /></Link>
          <NotificationBell className="-mr-2 text-white hover:bg-sidebar-accent hover:text-white aria-expanded:bg-sidebar-accent aria-expanded:text-white" />
        </header>
        <div className="mx-auto w-full max-w-7xl flex-1 px-4 pt-6 pb-24 sm:px-6 xl:px-8 xl:pt-8 xl:pb-12">
          {children}
        </div>
      </SidebarInset>
      <BottomTabs />

      {/* Shows once per version, and holds back the daily briefing until it is closed. */}
      <WhatsNewModal />
      <WelcomeModal />
    </SidebarProvider>
  );
};

export default Layout;
