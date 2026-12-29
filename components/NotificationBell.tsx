import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { EmptyState } from '@/components/app/states';
import { useNotifications } from '../context/NotificationContext';
import { AppNotification } from '../types';

// ─── helpers ─────────────────────────────────────────────────────────────────

const timeAgo = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short' });
};

/** The bell and its preview of the five newest notifications. `className` styles the button for its background. */
const NotificationBell: React.FC<{ className?: string }> = ({ className }) => {
  const navigate = useNavigate();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const preview = notifications.slice(0, 5);

  const handleNotificationClick = (n: AppNotification) => {
    markRead(n.id);
    setOpen(false);
    if (n.action_url) navigate(n.action_url);
    else navigate('/notifications', { state: { openId: n.id } });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn('relative', className)}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        >
          <Bell className="size-5" aria-hidden />
          {unreadCount > 0 && (
            <span aria-hidden className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[0.625rem] leading-none font-semibold text-white tabular-nums">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-[min(24rem,calc(100vw-1.5rem))] gap-0 p-0">
        <div className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            Notifications {unreadCount > 0 && <Badge variant="secondary">{unreadCount} new</Badge>}
          </h2>
          {unreadCount > 0 && <Button variant="ghost" size="sm" className="-mr-2" onClick={markAllRead}>Mark all read</Button>}
        </div>
        {preview.length === 0 ? (
          <EmptyState icon={Bell} title="You're all caught up" className="py-8" />
        ) : (
          <ul className="max-h-[min(26rem,60dvh)] divide-y overflow-y-auto">
            {preview.map(n => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => handleNotificationClick(n)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                >
                  <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-info')} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className={cn('text-sm', n.read_at ? 'text-muted-foreground' : 'font-medium')}>{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.created_at)}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{n.message}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t p-2">
          <Button variant="ghost" className="w-full" onClick={() => { setOpen(false); navigate('/notifications'); }}>View all notifications</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default NotificationBell;
