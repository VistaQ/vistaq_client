import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CalendarPlus, Check, ExternalLink, Link as LinkIcon } from 'lucide-react';
import { toast } from 'sonner';
import { API_BASE_URL, serverError, type ApiError } from '../services/apiClient';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { LoadError } from '@/components/app/states';

interface PublicEvent {
    id: string;
    event_title: string;
    description?: string;
    start_date: string;
    end_date?: string;
    type?: string;
    venue?: string;
    meeting_link?: string;
    created_by_name?: string;
    status?: string;
}

const formatICSDate = (iso: string) => iso.replace(/[-:.]/g, '').slice(0, 15) + 'Z';

const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });

/** The frame around every state of the page. Visitors usually have no account. */
const Page: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="flex min-h-dvh flex-col">
        <header className="bg-sidebar pt-[env(safe-area-inset-top)]">
            <div className="mx-auto flex h-14 w-full max-w-lg items-center justify-between px-4">
                <Link to="/login" className="rounded-md outline-offset-4"><img src="/vistaq-logo.png" alt="VistaQ" className="h-7 w-auto" /></Link>
                <Button asChild variant="ghost" size="sm" className="-mr-3 text-white hover:bg-sidebar-accent hover:text-white"><Link to="/login">Sign in</Link></Button>
            </div>
        </header>
        <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-6 pb-12 sm:pt-12">{children}</main>
    </div>
);

const EventPublicPage: React.FC = () => {
    const { eventId } = useParams<{ eventId: string }>();
    const [event, setEvent] = useState<PublicEvent | null>(null);
    // "missing" is the server saying there is no such public event. "failed" is not getting an answer at all.
    const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
    const [error, setError] = useState<ApiError | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!eventId) { setStatus('missing'); return; }
        let current = true;
        setStatus('loading');
        fetch(`${API_BASE_URL}/events/${eventId}/public`, { cache: 'no-store' })
            .then(async r => {
                if (r.status >= 500) throw serverError(r);
                if (r.status === 429) throw new Error('Unavailable');
                const found: PublicEvent | null = r.ok ? (await r.json()).data : null;
                if (!current) return;
                setEvent(found);
                setStatus(found ? 'ready' : 'missing');
            })
            .catch(e => { if (current) { setError(e); setStatus('failed'); } });
        return () => { current = false; };
    }, [eventId, attempt]);

    if (status === 'loading') {
        return (
            <Page>
                <Card aria-busy="true" className="[--card-spacing:--spacing(5)]">
                    <CardContent className="flex flex-col gap-5">
                        <span role="status" className="sr-only">Loading event</span>
                        <Skeleton className="h-8 w-3/4" />
                        <Skeleton className="h-28 w-full" />
                        <Skeleton className="h-11 w-full" />
                    </CardContent>
                </Card>
            </Page>
        );
    }

    if (status === 'failed') {
        return <Page><LoadError title="This event didn't load" error={error} onRetry={() => setAttempt(n => n + 1)} /></Page>;
    }

    if (status === 'missing' || !event) {
        return (
            <Page>
                <h1 className="text-2xl font-semibold tracking-tight">Event not found</h1>
                <p className="mt-2 text-sm text-muted-foreground">This event link may be invalid, expired, or the event has been cancelled.</p>
                <Button asChild className="mt-6"><Link to="/login">Go to VistaQ</Link></Button>
            </Page>
        );
    }

    const startDate = new Date(event.start_date);
    const endDate = event.end_date ? new Date(event.end_date) : null;
    const validDate = !isNaN(startDate.getTime());

    const dateStr = validDate
        ? startDate.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '')
        : 'Date not set';

    const timeStr = validDate ? clock(startDate) : '';
    const endTimeStr = endDate && !isNaN(endDate.getTime()) ? clock(endDate) : '';

    const timeDisplay = timeStr && endTimeStr
        ? `${timeStr} – ${endTimeStr}`
        : timeStr;

    const isOnline = event.type === 'Online';

    // Calendar URLs
    const startISO = event.start_date;
    const endISO = event.end_date || event.start_date;

    const googleUrl = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
        + `&text=${encodeURIComponent(event.event_title)}`
        + `&dates=${formatICSDate(startISO)}/${formatICSDate(endISO)}`
        + `&details=${encodeURIComponent(event.description || '')}`
        + `&location=${encodeURIComponent(event.venue || event.meeting_link || '')}`;

    const outlookUrl = 'https://outlook.live.com/calendar/0/deeplink/compose'
        + `?subject=${encodeURIComponent(event.event_title)}`
        + `&startdt=${startISO}&enddt=${endISO}`
        + `&body=${encodeURIComponent(event.description || '')}`
        + `&location=${encodeURIComponent(event.venue || '')}`;

    const downloadICS = () => {
        const ics = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//VistaQ//EN',
            'BEGIN:VEVENT',
            `SUMMARY:${event.event_title}`,
            `DTSTART:${formatICSDate(startISO)}`,
            `DTEND:${formatICSDate(endISO)}`,
            `DESCRIPTION:${(event.description || '').replace(/\n/g, '\\n')}`,
            `LOCATION:${event.venue || event.meeting_link || ''}`,
            'END:VEVENT', 'END:VCALENDAR',
        ].join('\r\n');
        const blob = new Blob([ics], { type: 'text/calendar' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${event.event_title.replace(/\s+/g, '_')}.ics`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        } catch {
            toast.error("The link wasn't copied", { description: "Copy it from your browser's address bar instead." });
        }
    };

    return (
        <Page>
            <Card className="[--card-spacing:--spacing(5)]">
                <CardContent className="flex flex-col gap-5">
                    <div className="flex flex-col items-start gap-2">
                        <h1 className="text-2xl leading-tight font-semibold tracking-tight wrap-break-word">{event.event_title}</h1>
                        {event.status && event.status !== 'upcoming' && (
                            <Badge variant={event.status === 'completed' ? 'success' : 'destructive'}>{event.status.charAt(0).toUpperCase() + event.status.slice(1)}</Badge>
                        )}
                    </div>

                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3 text-base">
                        <dt className="text-muted-foreground">When</dt>
                        <dd>
                            <span className="font-medium">{dateStr}</span>
                            {timeDisplay && <span className="block tabular-nums">{timeDisplay}</span>}
                        </dd>
                        {(event.venue || isOnline) && (
                            <>
                                <dt className="text-muted-foreground">Where</dt>
                                <dd>
                                    {!event.venue ? 'Online' : /^https?:\/\//i.test(event.venue)
                                        ? <a href={event.venue} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-4 break-all">{event.venue}</a>
                                        : <span className="wrap-break-word">{event.venue}</span>}
                                </dd>
                            </>
                        )}
                    </dl>

                    {event.meeting_link && (
                        <Button asChild size="lg" className="w-full">
                            <a href={event.meeting_link} target="_blank" rel="noopener noreferrer">Join online meeting <ExternalLink aria-hidden /></a>
                        </Button>
                    )}

                    {(event.description || event.created_by_name) && (
                        <div className="flex flex-col gap-3 border-t pt-5">
                            {event.description && <p className="leading-relaxed whitespace-pre-line wrap-break-word">{event.description}</p>}
                            {event.created_by_name && <p className="text-muted-foreground wrap-break-word">Organised by {event.created_by_name}</p>}
                        </div>
                    )}

                    <div className="grid gap-2 border-t pt-5 sm:grid-cols-2">
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline"><CalendarPlus aria-hidden /> Add to calendar</Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuItem asChild><a href={googleUrl} target="_blank" rel="noopener noreferrer">Google Calendar</a></DropdownMenuItem>
                                <DropdownMenuItem onSelect={downloadICS}>Apple or Outlook (.ics)</DropdownMenuItem>
                                <DropdownMenuItem asChild><a href={outlookUrl} target="_blank" rel="noopener noreferrer">Outlook on the web</a></DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <Button variant="outline" onClick={copyLink}>
                            {copied ? <Check aria-hidden /> : <LinkIcon aria-hidden />}
                            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <p className="mt-6 text-center text-sm text-muted-foreground">
                Powered by <Link to="/login" className="font-medium text-foreground underline underline-offset-4">VistaQ</Link>
            </p>
        </Page>
    );
};

export default EventPublicPage;
