
import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { Prospect, ProspectCreateBody, ProspectUpdateBody, User, UserRole, Event, CoachingSession, CoachingSessionCreateBody, CoachingSessionUpdateBody, Group, DashboardStats, GroupStats, SalesReport } from '../types';
import { apiCall, type ApiError } from '../services/apiClient';
import { toLocalISO } from '../utils/dateUtils';

interface DataContextType {
  prospects: Prospect[];
  users: User[]; // tenant user list — for mapping agent_id → group_id
  events: Event[];
  addProspect: (body: ProspectCreateBody) => Promise<Prospect>;
  updateProspect: (id: string, updates: ProspectUpdateBody) => Promise<Prospect>;
  getProspectsByScope: (user: User) => Prospect[];
  getGroupProspects: (groupId: string) => Prospect[];
  deleteProspect: (id: string) => Promise<void>;

  // Event Methods
  addEvent: (evt: Partial<Event>) => Promise<void>;
  updateEvent: (id: string, evt: Partial<Event>) => Promise<void>;
  deleteEvent: (id: string) => Promise<void>;
  getEventsForUser: (user: User) => Event[];
  refetchEvents: () => Promise<void>;

  // Stats
  dashboardStats: DashboardStats | null;
  groupStats: GroupStats[];
  refetchDashboardStats: () => Promise<void>;
  refetchGroupStats: () => Promise<void>;

  // Loading states
  isLoadingProspects: boolean;
  isLoadingEvents: boolean;
  isLoadingCoaching: boolean;
  isLoadingDashboardStats: boolean;

  // Error states
  eventsError: ApiError | null;
  coachingError: ApiError | null;
  prospectsError: ApiError | null;
  dashboardStatsError: ApiError | null;
  groupStatsError: ApiError | null;
  salesReportsError: ApiError | null;
  mySalesReportError: ApiError | null;
  refetchProspects: () => Promise<void>;

  // Coaching Methods
  coachingSessions: CoachingSession[];
  addCoachingSession: (session: CoachingSessionCreateBody) => Promise<void>;
  updateCoachingSession: (id: string, updates: CoachingSessionUpdateBody) => Promise<void>;
  joinCoachingSession: (sessionId: string) => Promise<void>;
  /** Marks everyone who never joined these ended sessions, then reloads the list once. */
  markNonAttendees: (sessionIds: string[]) => Promise<void>;
  refetchCoachingSessions: () => Promise<void>;

  // Sales Reports (ETL)
  salesReports: SalesReport[];
  isLoadingSalesReports: boolean;
  refetchSalesReports: (year?: number) => Promise<void>;
  mySalesReport: SalesReport | null;
  isLoadingMySalesReport: boolean;
  refetchMySalesReport: (year?: number) => Promise<void>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [users, setUsers] = useState<User[]>([]); // tenant users — used to map prospect.agent_id → group_id for scoping
  const [events, setEvents] = useState<Event[]>([]);
  const [coachingSessions, setCoachingSessions] = useState<CoachingSession[]>([]);
  const [isLoadingProspects, setIsLoadingProspects] = useState(false);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [isLoadingCoaching, setIsLoadingCoaching] = useState(false);
  const [eventsError, setEventsError] = useState<ApiError | null>(null);
  const [coachingError, setCoachingError] = useState<ApiError | null>(null);
  const [prospectsError, setProspectsError] = useState<ApiError | null>(null);
  const [dashboardStatsError, setDashboardStatsError] = useState<ApiError | null>(null);
  const [groupStatsError, setGroupStatsError] = useState<ApiError | null>(null);
  const [salesReportsError, setSalesReportsError] = useState<ApiError | null>(null);
  const [mySalesReportError, setMySalesReportError] = useState<ApiError | null>(null);
  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);
  const [groupStats, setGroupStats] = useState<GroupStats[]>([]);
  const [isLoadingDashboardStats, setIsLoadingDashboardStats] = useState(false);
  const [salesReports, setSalesReports] = useState<SalesReport[]>([]);
  const [isLoadingSalesReports, setIsLoadingSalesReports] = useState(false);
  const [mySalesReport, setMySalesReport] = useState<SalesReport | null>(null);
  const [isLoadingMySalesReport, setIsLoadingMySalesReport] = useState(false);

  const getCurrentUserId = (): string | null => {
    try {
      const stored = localStorage.getItem('authUser');
      if (stored) {
        const user = JSON.parse(stored);
        return user.id || user.uid || null;
      }
    } catch (e) { console.error('[DataContext] getCurrentUserId:', e); }
    return null;
  };

  // Identifies the newest prospects fetch, so a slower older one (or one from before
  // a logout) can't overwrite its result.
  const prospectsFetchRef = useRef(0);

  const fetchProspects = async () => {
    if (!localStorage.getItem('authToken')) return;

    const userId = getCurrentUserId();
    if (!userId) return;

    const fetchId = ++prospectsFetchRef.current;
    const isCurrent = () => fetchId === prospectsFetchRef.current;

    setIsLoadingProspects(true);
    setProspectsError(null);
    try {
      // Admins and master trainers get pages, so follow nextToken to the end. Other roles
      // get everything at once, with no nextToken. Keyed by id because a prospect updated
      // while we page can appear on two pages.
      const byId = new Map<string, Prospect>();
      let nextToken: string | undefined;
      do {
        const query = new URLSearchParams({ limit: '100' });
        if (nextToken) query.set('nextToken', nextToken);
        const res = await apiCall(`/prospects?${query}`);
        if (!isCurrent()) return;
        const page: Prospect[] = Array.isArray(res.data) ? res.data : [];
        page.forEach(p => byId.set(p.id, p));
        nextToken = res.nextToken;
      } while (nextToken);
      setProspects([...byId.values()]);
    } catch (e) {
      console.error('[DataContext] fetchProspects:', e);
      if (isCurrent()) setProspectsError(e as ApiError);
    } finally {
      if (isCurrent()) setIsLoadingProspects(false);
    }
  };

  // Tenant user list — needed to resolve each prospect's group via its agent_id,
  // since prospects carry no group_id. Tenant-scoped server-side, available to all roles.
  const fetchUsers = async () => {
    if (!localStorage.getItem('authToken')) return;
    try {
      const res = await apiCall('/users');
      setUsers(Array.isArray(res.data) ? res.data as User[] : []);
    } catch (e) { console.error('[DataContext] fetchUsers:', e); }
  };

  const fetchEvents = async () => {
    if (!localStorage.getItem('authToken')) {
      setEvents([]);
      return;
    }

    setEventsError(null);
    setIsLoadingEvents(true);
    try {
      const res = await apiCall('/events');
      const raw: unknown[] = Array.isArray(res.data) ? res.data : [];
      setEvents(raw as Event[]);
    } catch (e) {
      console.error('[DataContext] fetchEvents:', e);
      setEventsError(e as ApiError);
      setEvents([]);
    } finally {
      setIsLoadingEvents(false);
    }
  };

  const fetchCoachingSessions = async () => {
    if (!localStorage.getItem('authToken')) {
      setCoachingSessions([]);
      return;
    }

    setCoachingError(null);
    setIsLoadingCoaching(true);
    try {
      const res = await apiCall('/coaching-sessions');
      const raw: CoachingSession[] = Array.isArray(res.data) ? res.data : [];
      setCoachingSessions(raw);
    } catch (e) {
      console.error('[DataContext] fetchCoachingSessions:', e);
      setCoachingError(e as ApiError);
      setCoachingSessions([]);
    } finally {
      setIsLoadingCoaching(false);
    }
  };

  const fetchDashboardStats = async () => {
    if (!localStorage.getItem('authToken')) return;
    setIsLoadingDashboardStats(true);
    setDashboardStatsError(null);
    try {
      const res = await apiCall('/dashboard/stats');
      if (res?.data) setDashboardStats(res.data);
    } catch (e) {
      console.error('[DataContext] fetchDashboardStats:', e);
      setDashboardStatsError(e as ApiError);
    } finally {
      setIsLoadingDashboardStats(false);
    }
  };

  const fetchGroupStats = async () => {
    if (!localStorage.getItem('authToken')) return;
    setGroupStatsError(null);
    try {
      const res = await apiCall('/groups/stats');
      const raw = Array.isArray(res.data) ? res.data as GroupStats[] : [];
      setGroupStats(raw);
    } catch (e) {
      console.error('[DataContext] fetchGroupStats:', e);
      setGroupStatsError(e as ApiError);
    }
  };

  // Identify the newest request, so a slower answer for a year picked earlier is dropped.
  const salesReportsFetchRef = useRef(0);
  const mySalesReportFetchRef = useRef(0);

  const fetchSalesReports = async (year = new Date().getFullYear()) => {
    if (!localStorage.getItem('authToken')) { setSalesReports([]); return; }
    const fetchId = ++salesReportsFetchRef.current;
    const isCurrent = () => fetchId === salesReportsFetchRef.current;
    setIsLoadingSalesReports(true);
    setSalesReportsError(null);
    try {
      const res = await apiCall(`/sales-reports?year=${year}`);
      if (isCurrent()) setSalesReports(Array.isArray(res.data) ? res.data as SalesReport[] : []);
    } catch (e) {
      console.error('[DataContext] fetchSalesReports:', e);
      if (!isCurrent()) return;
      setSalesReportsError(e as ApiError);
      setSalesReports([]);
    } finally {
      if (isCurrent()) setIsLoadingSalesReports(false);
    }
  };

  const fetchMySalesReport = async (year = new Date().getFullYear()) => {
    if (!localStorage.getItem('authToken')) { setMySalesReport(null); return; }
    const fetchId = ++mySalesReportFetchRef.current;
    const isCurrent = () => fetchId === mySalesReportFetchRef.current;
    setIsLoadingMySalesReport(true);
    setMySalesReportError(null);
    try {
      const res = await apiCall(`/sales-reports/me?year=${year}`);
      if (isCurrent()) setMySalesReport((res.data as SalesReport) ?? null);
    } catch (e: any) {
      if (!isCurrent()) return;
      // 404 = "No sales report for this year" → render as empty, not an error
      if (e?.status === 404) setMySalesReport(null);
      else {
        console.error('[DataContext] fetchMySalesReport:', e);
        setMySalesReportError(e);
        setMySalesReport(null);
      }
    } finally {
      if (isCurrent()) setIsLoadingMySalesReport(false);
    }
  };

  // Track authentication state to trigger refetch on login
  const [authToken, setAuthToken] = useState<string | null>(localStorage.getItem('authToken'));
  const [userRole, setUserRole] = useState<string | null>(() => {
    try {
      const stored = localStorage.getItem('authUser');
      return stored ? JSON.parse(stored).role : null;
    } catch {
      return null;
    }
  });

  // Watch for auth token and user changes in localStorage
  useEffect(() => {
    const checkAuth = () => {
      const token = localStorage.getItem('authToken');
      if (token !== authToken) {
        setAuthToken(token);
      }

      try {
        const stored = localStorage.getItem('authUser');
        const role = stored ? JSON.parse(stored).role : null;
        if (role !== userRole) {
          setUserRole(role);
        }
      } catch (e) { console.error('[DataContext] checkAuth:', e); }
    };

    // Check periodically for same-tab auth changes (cross-tab handled by storage event)
    const interval = setInterval(checkAuth, 1000);

    // Also listen to storage events (for cross-tab sync)
    window.addEventListener('storage', checkAuth);

    return () => {
      clearInterval(interval);
      window.removeEventListener('storage', checkAuth);
    };
  }, [authToken, userRole]);

  // 1. Sync Prospects + tenant users when authenticated, clear on logout
  useEffect(() => {
    if (authToken) {
      fetchProspects();
      fetchUsers();
    } else {
      prospectsFetchRef.current++;
      setIsLoadingProspects(false);
      setProspects([]);
      setUsers([]);
    }
  }, [authToken]);

  // 2. Clear events on logout (fetch is triggered by the Calendar/Events page on mount)
  useEffect(() => {
    if (!authToken) setEvents([]);
  }, [authToken]);

  // 3. Clear coaching sessions on logout (fetch is triggered by Coaching page on mount)
  useEffect(() => {
    if (!authToken) setCoachingSessions([]);
  }, [authToken]);

  // 4. Clear stats on logout (fetch is triggered by Dashboard on mount)
  useEffect(() => {
    if (!authToken) {
      setDashboardStats(null);
      setGroupStats([]);
    }
  }, [authToken]);

  // 5. Clear sales reports on logout (fetch is triggered by SalesReport page on mount)
  useEffect(() => {
    if (!authToken) {
      setSalesReports([]);
      setMySalesReport(null);
    }
  }, [authToken]);

  // The API answers a save with the whole prospect, so the list is updated from that. A list that
  // was still loading may have been read before the save, so it is loaded again.
  const applySaved = (change: (list: Prospect[]) => Prospect[]) => {
    setProspects(change);
    if (isLoadingProspects) fetchProspects();
  };

  const addProspect = async (data: ProspectCreateBody): Promise<Prospect> => {
    const res = await apiCall('/prospects', { method: 'POST', data });
    const created: Prospect = res.data;
    applySaved(list => [created, ...list.filter(p => p.id !== created.id)]);
    return created;
  };

  /** Send one action and only the fields it changes. `utils/prospectFlow.ts` explains why and builds the body. */
  const updateProspect = async (id: string, updates: ProspectUpdateBody): Promise<Prospect> => {
    const res = await apiCall(`/prospects/${id}`, { method: 'PUT', data: updates });
    const updated: Prospect = res.data;
    applySaved(list => list.map(p => (p.id === id ? updated : p)));
    return updated;
  };

  const deleteProspect = async (id: string) => {
    await apiCall(`/prospects/${id}`, { method: 'DELETE' });
    applySaved(list => list.filter(p => p.id !== id));
  };

  // --- SCOPING HELPER ---
  // Prospects carry no group_id, so we resolve group membership through the
  // prospect's agent (agent_id → that user's group_id).
  const getGroupProspects = (groupId: string): Prospect[] => {
    const groupByAgent = new Map(users.map(u => [u.id, u.group_id]));
    return prospects.filter(p => groupByAgent.get(p.agent_id) === groupId);
  };

  // --- MAIN SCOPE FUNCTION ---
  const getProspectsByScope = (user: User): Prospect[] => {
    // 1. Management sees everything the server sends. It already limits a trainer to the groups they
    //    manage, and the signed-in user's record doesn't list those groups, so there is nothing to filter by here.
    if (user.role === UserRole.ADMIN || user.role === UserRole.MASTER_TRAINER || user.role === UserRole.TRAINER) {
      return prospects;
    }

    // 2. Group Leader & Agent (Own Only)
    return prospects.filter(p => p.agent_id === user.id);
  };

  // --- EVENTS ---
  const addEvent = async (evt: Partial<Event>) => {
    const date: string = (evt as any).date;
    const startTime: string = (evt as any).startTime;
    const endTime: string = (evt as any).endTime;
    const isAgent = (evt as any).isAgent as boolean | undefined;
    const payload: Record<string, unknown> = {
      title: evt.event_title || 'New Event',
      description: evt.description || '',
      startDate: toLocalISO(date, startTime),
    };
    if (endTime) payload.endDate = toLocalISO(date, endTime);
    if (evt.type) payload.type = evt.type;
    if (evt.meeting_link) payload.link = evt.meeting_link;
    if (evt.venue) payload.venue = evt.venue;
    if (evt.visibility) payload.visibility = evt.visibility;
    // Agents: omit groupIds/agentIds — server auto-assigns self
    if (!isAgent) {
      payload.groupIds = evt.groupIds || [];
      if (evt.agentIds?.length) payload.agentIds = evt.agentIds;
    }
    await apiCall('/events', { method: 'POST', data: payload });
    await fetchEvents();
  };

  const updateEvent = async (id: string, evt: Partial<Event>) => {
    const isAgent = (evt as any).isAgent as boolean | undefined;
    const payload: Record<string, unknown> = {};
    if (evt.event_title) payload.title = evt.event_title;
    const date: string = (evt as any).date;
    const startTime: string = (evt as any).startTime;
    const endTime: string = (evt as any).endTime;
    if (date && startTime) {
      payload.startDate = toLocalISO(date, startTime);
      if (endTime) payload.endDate = toLocalISO(date, endTime);
    }
    if (evt.description) payload.description = evt.description;
    if (evt.type) payload.type = evt.type;
    if (evt.meeting_link) payload.link = evt.meeting_link;
    if (evt.venue) payload.venue = evt.venue;
    if (evt.visibility) payload.visibility = evt.visibility;
    if (evt.status) payload.status = evt.status;
    // Agents: omit groupIds/agentIds — server auto-assigns self
    if (!isAgent) {
      if (evt.groupIds) payload.groupIds = evt.groupIds;
      if (evt.agentIds?.length) payload.agentIds = evt.agentIds;
    }
    await apiCall(`/events/${id}`, { method: 'PUT', data: payload });
    await fetchEvents();
  };

  const deleteEvent = async (id: string) => {
    await apiCall(`/events/${id}`, { method: 'DELETE' });
    await fetchEvents();
  };

  const getEventsForUser = (_user: User): Event[] => {
    // Backend RLS already scopes events to what the user is allowed to see.
    return events;
  };

  // --- COACHING SESSIONS ---
  const addCoachingSession = async (session: CoachingSessionCreateBody) => {
    await apiCall('/coaching-sessions', { method: 'POST', data: session });
    await fetchCoachingSessions();
  };

  const updateCoachingSession = async (id: string, updates: CoachingSessionUpdateBody) => {
    await apiCall(`/coaching-sessions/${id}`, { method: 'PUT', data: updates });
    await fetchCoachingSessions();
  };

  const joinCoachingSession = async (sessionId: string) => {
    await apiCall(`/coaching-sessions/${sessionId}/join`, { method: 'POST' });
    await fetchCoachingSessions();
  };

  const markNonAttendees = async (sessionIds: string[]) => {
    const marks = await Promise.allSettled(sessionIds.map(id => apiCall(`/coaching-sessions/${id}/mark-non-attendees`, { method: 'POST' })));
    marks.forEach(mark => { if (mark.status === 'rejected') console.error('[DataContext] markNonAttendees:', mark.reason); });
    if (marks.some(mark => mark.status === 'fulfilled')) await fetchCoachingSessions();
  };

  return (
    <DataContext.Provider value={{
      prospects, users, events,
      isLoadingProspects, isLoadingEvents, isLoadingCoaching,
      eventsError, coachingError, prospectsError, dashboardStatsError, groupStatsError, salesReportsError, mySalesReportError,
      refetchProspects: fetchProspects,
      addProspect, updateProspect, deleteProspect,
      getProspectsByScope, getGroupProspects,
      addEvent, updateEvent, deleteEvent, getEventsForUser, refetchEvents: fetchEvents,
      coachingSessions, addCoachingSession, updateCoachingSession,
      joinCoachingSession, markNonAttendees, refetchCoachingSessions: fetchCoachingSessions,
      dashboardStats, groupStats, isLoadingDashboardStats,
      refetchDashboardStats: fetchDashboardStats, refetchGroupStats: fetchGroupStats,
      salesReports, isLoadingSalesReports, refetchSalesReports: fetchSalesReports,
      mySalesReport, isLoadingMySalesReport, refetchMySalesReport: fetchMySalesReport
    }}>
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (context === undefined) throw new Error('useData must be used within DataProvider');
  return context;
};
