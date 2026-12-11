import { lazy, Suspense, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Search, Plus, Clock, User, FolderKanban, UserCheck, Menu } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/useUserRole';
import { useMobileApprovals } from '@/hooks/useMobileApprovals';
import { useNewApplicationsCount } from '@/hooks/usePhoneApplications';
import { useMyDay } from '@/hooks/useMyDay';
import { mobileDestinations } from '@/lib/mobileOperations';
import { badgeCount } from '@/lib/phoneApplications';
import { Button } from '@/components/ui/button';
import { PhoneMenuSheet } from './PhoneMenuSheet';
import { PhoneSearch } from './PhoneSearch';
import { cn } from '@/lib/utils';
const PhoneQuickActions = lazy(() => import('@/components/dashboard/PhoneQuickActions').then(m => ({ default: m.PhoneQuickActions })));

const HIDDEN = ['/auth', '/accept-invitation', '/approve', '/apply', '/work', '/onboard', '/contractor', '/join', '/portal', '/vendor', '/subcontractor', '/punch', '/timesheet-sign', '/catchup'];
const APPLICANTS = '/staffing/applications';
const items: Record<string, { label: string; Icon: typeof Home }> = {
  '/': { label: 'Home', Icon: Home }, search: { label: 'Search', Icon: Search }, add: { label: 'Add', Icon: Plus },
  '/projects': { label: 'Projects', Icon: FolderKanban }, [APPLICANTS]: { label: 'Applicants', Icon: UserCheck }, menu: { label: 'Menu', Icon: Menu },
  '/?mobile=hours': { label: 'Hours', Icon: Clock }, profile: { label: 'Profile', Icon: User },
};

export function BottomNav(_props: { onMoreClick?: () => void }) {
  const navigate = useNavigate(), location = useLocation(), mobile = useIsMobile(), { user } = useAuth(), { navRole: role, navKnown } = useUserRole();
  const manager = role === 'admin' || role === 'manager';
  const inbox = useMobileApprovals(mobile && manager), fresh = useNewApplicationsCount(mobile && manager), day = useMyDay(mobile && navKnown && !manager);
  const [add, setAdd] = useState(false), [search, setSearch] = useState(false), [menu, setMenu] = useState(false);
  if (!mobile || !user || !navKnown || HIDDEN.some(p => location.pathname.startsWith(p))) return null;
  const sites = (day.data?.sites || []).map(s => ({ label: s.name, path: '/?mobile=day' }));
  const isActive = (path: string) => path === '/' ? location.pathname === '/' && !location.search
    : path === '/projects' || path === APPLICANTS ? location.pathname.startsWith(path)
    : path === 'menu' ? menu
    : path === 'profile' ? location.search.includes('profile=1')
    : path === '/?mobile=hours' ? location.search.includes('mobile=hours') : location.pathname === path;
  const run = (path: string) => path === 'add' ? setAdd(true) : path === 'search' ? setSearch(true) : path === 'menu' ? setMenu(true) : path === 'profile' ? navigate('/?profile=1') : navigate(path);
  return <>
    <nav aria-label="Phone navigation" className="phone-surface phone-dock fixed bottom-4 left-3 right-3 z-50 rounded-full p-1.5 bg-card"><div className="flex h-14 items-center">
      {mobileDestinations(role).map(path => {
        const { label, Icon } = items[path]; const active = isActive(path);
        const badge = path === APPLICANTS ? badgeCount(fresh.data) : '';
        return <Button key={path} aria-label={badge ? `${label}, ${badge} new` : label} variant="ghost" aria-current={active && path !== 'menu' ? 'page' : undefined} className={cn('relative flex-1 h-12 px-0 flex-col gap-1 rounded-full min-w-0', active && 'bg-secondary')} onClick={() => run(path)}>
          <span className={cn('relative', path === 'add' && 'bg-primary text-primary-foreground rounded-full h-10 w-10 -mt-1 flex items-center justify-center')}><Icon className="h-5 w-5" />{badge && <span className="absolute -top-2 -right-3 min-w-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] leading-4">{badge}</span>}</span>
          {path !== 'add' && <span className="text-[10px] text-foreground">{label}</span>}
        </Button>;
      })}
    </div></nav>
    {add && <Suspense fallback={null}><PhoneQuickActions onClose={() => setAdd(false)} /></Suspense>}
    {manager && <PhoneMenuSheet open={menu} onOpenChange={setMenu} approvals={inbox.data?.count} onSearch={() => setSearch(true)} />}
    <PhoneSearch open={search} onOpenChange={setSearch} manager={manager} sites={sites} />
  </>;
}
