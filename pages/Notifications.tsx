import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ChevronRight } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { AppNotification, NotificationType } from '../types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/app/PageHeader';
import { Segmented } from '@/components/app/Segmented';
import { EmptyState } from '@/components/app/states';
import { cn } from '@/lib/utils';

// ─── Dates and labels ────────────────────────────────────────────────────────

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const timeAgo = (iso: string): string => {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  const d = new Date(iso);
  const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {};
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...year });
};

const DAY_LABELS = ['Today', 'Yesterday', 'This week', 'This month', 'Earlier'] as const;

const dayLabel = (iso: string): (typeof DAY_LABELS)[number] => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  const diff = Math.floor((today.getTime() - d.getTime()) / 86400000);
  if (diff <= 7) return 'This week';
  if (diff <= 30) return 'This month';
  return 'Earlier';
};

const TYPE_LABEL: Record<NotificationType, string> = {
  achievement: 'Achievement',
  event: 'Event',
  milestone: 'Milestone',
  coaching: 'Coaching',
  announcement: 'Announcement',
  etl: 'Data update',
  system: 'System',
};

// ─── One notification ────────────────────────────────────────────────────────

const NotificationDialog: React.FC<{ notification: AppNotification; onClose: () => void; onAction: (url: string) => void; onCloseAutoFocus: (e: Event) => void }> = ({ notification, onClose, onAction, onCloseAutoFocus }) => (
  <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
      <DialogHeader>
        <DialogTitle className="wrap-break-word">{notification.title}</DialogTitle>
        <DialogDescription>{TYPE_LABEL[notification.type]} · {formatDateTime(notification.created_at)}</DialogDescription>
      </DialogHeader>
      <DialogBody><p className="leading-relaxed wrap-break-word">{notification.message}</p></DialogBody>
      {notification.action_url && notification.action_label && (
        <DialogFooter><Button onClick={() => onAction(notification.action_url!)}>{notification.action_label}</Button></DialogFooter>
      )}
    </DialogContent>
  </Dialog>
);

const NotificationRow: React.FC<{ notification: AppNotification; onOpen: (n: AppNotification, from: HTMLElement) => void }> = ({ notification, onOpen }) => {
  const unread = !notification.read_at;
  return (
    <li>
      <button
        type="button"
        onClick={e => onOpen(notification, e.currentTarget)}
        className="grid w-full grid-cols-[0.5rem_minmax(0,1fr)_auto] gap-x-3 px-4 py-3.5 text-left text-sm transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span aria-hidden className={cn('mt-1.5 size-2 rounded-full', unread && 'bg-info')} />
        <span className={cn('wrap-break-word', unread ? 'font-semibold' : 'font-medium text-muted-foreground')}>
          {unread && <span className="sr-only">Unread: </span>}{notification.title}
        </span>
        <span className="text-muted-foreground tabular-nums">{timeAgo(notification.created_at)}</span>
        {/* Shown in full: opening most notifications goes straight to another page. */}
        <span className="col-start-2 col-end-4 mt-0.5 wrap-break-word text-muted-foreground">{notification.message}</span>
        <span className="col-start-2 col-end-4 mt-1.5 flex flex-wrap items-center gap-x-1.5 text-muted-foreground">
          {TYPE_LABEL[notification.type]}
          {notification.action_label && (
            <>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center font-medium text-primary">{notification.action_label}<ChevronRight className="size-4" aria-hidden /></span>
            </>
          )}
        </span>
      </button>
    </li>
  );
};

// ─── Page ────────────────────────────────────────────────────────────────────

const Notifications: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { notifications, unreadCount, markRead, markAllRead, isLoading } = useNotifications();

  const [selected, setSelected] = useState<AppNotification | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  // Open the notification picked in the bell menu, once per visit. Reading others changes
  // `notifications`, which must not bring it back.
  const openedFor = useRef<string | null>(null);
  useEffect(() => {
    const openId = (location.state as { openId?: string } | null)?.openId;
    if (!openId || openedFor.current === location.key) return;
    const found = notifications.find(n => n.id === openId);
    if (found) {
      openedFor.current = location.key;
      setSelected(found);
    }
  }, [location.key, location.state, notifications]);

  // The dialog opens from state, so Radix doesn't know which row to give the focus back to.
  const openedFrom = useRef<HTMLElement | null>(null);
  const returnFocus = (e: Event) => { e.preventDefault(); openedFrom.current?.focus(); };

  const handleOpen = (n: AppNotification, from: HTMLElement) => {
    openedFrom.current = from;
    markRead(n.id);
    if (n.action_url) navigate(n.action_url);
    else setSelected(n);
  };

  const displayed = filter === 'unread' ? notifications.filter(n => !n.read_at) : notifications;
  const days = DAY_LABELS
    .map(label => ({ label, items: displayed.filter(n => dayLabel(n.created_at) === label) }))
    .filter(d => d.items.length > 0);

  return (
    <div className="flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title="Notifications"
        description={isLoading ? undefined : unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up"}
        actions={unreadCount > 0 && <Button variant="outline" onClick={markAllRead}><CheckCheck aria-hidden />Mark all as read</Button>}
      />

      <Segmented<'all' | 'unread'> label="Show notifications" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }]} />

      {isLoading ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Loading notifications</span>
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
        </div>
      ) : days.length === 0 ? (
        <Card>
          <EmptyState icon={Bell} title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}>
            {filter === 'unread' ? "You've read everything." : 'Important updates will show here.'}
          </EmptyState>
        </Card>
      ) : days.map(({ label, items }) => (
        <section key={label} aria-label={label} className="flex flex-col gap-2.5">
          <h2 className="text-base font-semibold">{label}</h2>
          <Card className="gap-0 py-0">
            <ul className="divide-y">{items.map(n => <NotificationRow key={n.id} notification={n} onOpen={handleOpen} />)}</ul>
          </Card>
        </section>
      ))}

      {selected && (
        <NotificationDialog notification={selected} onClose={() => setSelected(null)} onCloseAutoFocus={returnFocus} onAction={url => { setSelected(null); navigate(url); }} />
      )}
    </div>
  );
};

export default Notifications;
