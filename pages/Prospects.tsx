import React, { useState, useSyncExternalStore } from 'react';
import { ChevronRight, Download, LayoutGrid, LayoutList, Plus, SearchX, Users } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { UserRole, Prospect, ProspectStage } from '../types';
import { apiCall } from '../services/apiClient';
import { formatNumber, formatRM } from '../utils/format';
import { exportProspectsToExcel } from '../utils/exportUtils';
import ProspectCard from '../components/ProspectCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/app/PageHeader';
import { PersonAvatar } from '@/components/app/PersonAvatar';
import { SearchInput } from '@/components/app/SearchInput';
import { Segmented } from '@/components/app/Segmented';
import { EmptyState, LoadError } from '@/components/app/states';

type ProspectStatus =
  | 'new_prospect'
  | 'appt_not_scheduled'
  | 'appt_scheduled'
  | 'appt_completed'
  | 'declined'
  | 'kiv'
  | 'successful'
  | 'non_successful';
type StageFilter = 'all' | ProspectStatus;

const STATUS: Record<ProspectStatus, { label: string; variant: 'success' | 'destructive' | 'warning' | 'info' | 'secondary' }> = {
  new_prospect:       { label: 'New prospect', variant: 'info' },
  appt_not_scheduled: { label: 'Not scheduled', variant: 'secondary' },
  appt_scheduled:     { label: 'Scheduled', variant: 'secondary' },
  appt_completed:     { label: 'Appointment completed', variant: 'secondary' },
  declined:           { label: 'Declined', variant: 'destructive' },
  kiv:                { label: 'KIV', variant: 'warning' },
  successful:         { label: 'Successful', variant: 'success' },
  non_successful:     { label: 'Non-successful', variant: 'destructive' },
};

/** A sales outcome outranks the appointment, and the appointment outranks the stage. */
const getProspectStatus = (p: Prospect): ProspectStatus => {
  const { current_stage, appointment_status, sales_outcome } = p;
  if (sales_outcome === 'successful')   return 'successful';
  if (sales_outcome === 'unsuccessful') return 'non_successful';
  if (sales_outcome === 'kiv')          return 'kiv';
  if (appointment_status === 'done')    return 'appt_completed';
  if (appointment_status === 'declined') return 'declined';
  if (appointment_status === 'scheduled' || appointment_status === 'rescheduled') return 'appt_scheduled';
  if (appointment_status === 'kiv')     return 'kiv';
  if (appointment_status === 'not_done' || current_stage === ProspectStage.APPOINTMENT) return 'appt_not_scheduled';
  return 'new_prospect';
};

const StageBadge: React.FC<{ prospect: Prospect }> = ({ prospect }) => {
  const status = getProspectStatus(prospect);
  const rescheduled = status === 'appt_scheduled' && prospect.appointment_status === 'rescheduled';
  return <Badge variant={STATUS[status].variant}>{rescheduled ? 'Rescheduled' : STATUS[status].label}</Badge>;
};

const formatDate = (val?: string | null) => {
  if (!val) return 'N/A';
  const d = new Date(val);
  return isNaN(d.getTime()) ? 'N/A' : d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
};

const getProspectACE = (p: Prospect) => (p.products_sold || []).reduce((sum, prod) => sum + (prod.amount || 0), 0);

/** What was sold and for how much. Only closed sales have one. */
const Sale: React.FC<{ prospect: Prospect }> = ({ prospect }) => {
  const ace = getProspectACE(prospect);
  const products = (prospect.products_sold || []).map(prod => prod.productName).filter(Boolean).join(', ');
  return (
    <>
      <span className="font-medium whitespace-nowrap tabular-nums">{formatRM(ace, Number.isInteger(ace) ? 0 : 2)}</span>
      {products && <span className="text-muted-foreground"> {products}</span>}
    </>
  );
};

// Below `md` the table becomes a list. Decided in script, so each prospect is on the page once.
const onResize = (notify: () => void) => {
  window.addEventListener('resize', notify);
  return () => window.removeEventListener('resize', notify);
};
const useIsPhone = () => useSyncExternalStore(onResize, () => window.innerWidth < 768);

const Prospects: React.FC = () => {
  const { currentUser } = useAuth();
  const { getProspectsByScope, isLoadingProspects, prospectsError, refetchProspects } = useData();
  const isPhone = useIsPhone();
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [viewMode, setViewMode] = useState<'list' | 'card'>('list');

  // State for managing the modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProspect, setSelectedProspect] = useState<Prospect | Partial<Prospect> | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const prospects = currentUser ? getProspectsByScope(currentUser) : [];

  const filteredProspects = prospects
    .filter(p => {
      if (stageFilter !== 'all' && getProspectStatus(p) !== stageFilter) return false;
      if (searchTerm) {
        return (
          (p.prospect_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          (p.prospect_phone || '').includes(searchTerm)
        );
      }
      return true;
    })
    .sort((a, b) => {
      const da = new Date(a.updated_at).getTime();
      const db = new Date(b.updated_at).getTime();
      if (isNaN(db) && isNaN(da)) return 0;
      if (isNaN(db)) return -1;
      if (isNaN(da)) return 1;
      return db - da; // most recent first
    });

  const countOf = (status: ProspectStatus) => prospects.filter(p => getProspectStatus(p) === status).length;
  const stages: { value: StageFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: prospects.length },
    ...(Object.keys(STATUS) as ProspectStatus[]).map(value => ({ value, label: STATUS[value].label, count: countOf(value) })),
  ];

  const handleCreateNew = () => {
    if (!currentUser) return;
    // Open modal with a skeleton prospect object
    setFetchError(null);
    setSelectedProspect({
      agent_id: currentUser.id,
      prospect_name: '',
      current_stage: ProspectStage.PROSPECT
    });
    setIsModalOpen(true);
  };

  const handleViewProspect = async (prospect: Prospect) => {
    if (openingId) return;
    setOpeningId(prospect.id);
    setFetchError(null);
    try {
      const res = await apiCall(`/prospects/${prospect.id}`);
      const raw = res.data || prospect;
      const normalized: Prospect = {
        ...raw,
        products_sold: (raw.products_sold || []).map((p: any, i: number) => ({
          ...p,
          id: p.id || `prod_${raw.id || 'unknown'}_${i}`,
        })),
      };
      setSelectedProspect(normalized);
      setIsModalOpen(true);
    } catch (e: any) {
      console.error('[Prospects] handleViewProspect failed:', e);
      setFetchError(e?.message || 'Failed to load prospect details.');
      setSelectedProspect(prospect);
      setIsModalOpen(true);
    } finally {
      setOpeningId(null);
    }
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedProspect(null);
  };

  const handleExportExcel = () => {
    exportProspectsToExcel(filteredProspects);
  };

  // Agents and group leaders add and edit their own. Everyone else opens a prospect to view it.
  const canAddProspect = currentUser?.role === UserRole.AGENT || currentUser?.role === UserRole.GROUP_LEADER;
  const isAdmin = currentUser?.role === UserRole.ADMIN;
  const isViewOnly = currentUser?.role === UserRole.MASTER_TRAINER || currentUser?.role === UserRole.TRAINER;
  const actionFor = (p: Prospect) => (!isViewOnly && p.agent_id === currentUser?.id ? 'Edit' : 'View');

  const closed = prospects.filter(p => p.sales_outcome === 'successful');
  const totalACE = closed.reduce((sum, p) => sum + getProspectACE(p), 0);
  const viewingClosed = stageFilter === 'successful';

  const hasData = prospects.length > 0;
  const isFiltered = stageFilter !== 'all' || searchTerm !== '';

  const openButton = (p: Prospect) => (
    <Button variant="ghost" size="sm" className="text-primary hover:text-primary" onClick={() => handleViewProspect(p)}>
      {openingId === p.id && <Spinner />}
      {actionFor(p)}
    </Button>
  );

  const phoneList = (
    <Card className="gap-0 py-0">
      <ul className="divide-y">
        {filteredProspects.map(p => (
          <li key={p.id} className="relative flex items-center gap-3 py-3 pr-3 pl-4 active:bg-muted">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                {/* The whole row opens the prospect. */}
                <button type="button" onClick={() => handleViewProspect(p)} className="min-w-0 rounded-sm text-left text-base leading-snug font-medium break-words outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset">
                  <span className="sr-only">{actionFor(p)} </span>{p.prospect_name}
                </button>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums"><span className="sr-only">Last updated </span>{formatDate(p.updated_at)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <StageBadge prospect={p} />
                <span className="text-sm text-muted-foreground tabular-nums">{p.prospect_phone}</span>
              </div>
              {p.sales_outcome === 'successful' && <p className="mt-1.5 text-sm break-words"><Sale prospect={p} /></p>}
            </div>
            {openingId === p.id ? <Spinner className="shrink-0 text-muted-foreground" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
          </li>
        ))}
      </ul>
    </Card>
  );

  const table = (
    <Card className="py-1">
      <CardContent className="px-2">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-muted-foreground">Name</TableHead>
              <TableHead className="text-muted-foreground">Phone</TableHead>
              <TableHead className="text-muted-foreground">Stage</TableHead>
              <TableHead className="text-muted-foreground">ACE and product</TableHead>
              <TableHead className="text-muted-foreground">Last updated</TableHead>
              <TableHead><span className="sr-only">Action</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredProspects.map(p => (
              <TableRow key={p.id}>
                <TableCell className="whitespace-normal">
                  <div className="flex items-center gap-3">
                    <PersonAvatar name={p.prospect_name} className="max-lg:hidden" />
                    <span className="min-w-0 font-medium break-words">{p.prospect_name}</span>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground tabular-nums">{p.prospect_phone}</TableCell>
                <TableCell><StageBadge prospect={p} /></TableCell>
                <TableCell className="max-w-64 whitespace-normal">
                  {p.sales_outcome === 'successful' ? <Sale prospect={p} /> : <span className="text-muted-foreground">–</span>}
                </TableCell>
                <TableCell className="text-muted-foreground tabular-nums">{formatDate(p.updated_at)}</TableCell>
                <TableCell className="text-right">{openButton(p)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );

  const cards = (
    <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
      {filteredProspects.map(p => (
        <li key={p.id}>
          <Card className="h-full gap-3">
            <CardContent className="flex flex-1 flex-col items-start gap-2">
              <div className="w-full">
                <h2 className="font-medium break-words">{p.prospect_name}</h2>
                <p className="text-muted-foreground tabular-nums">{p.prospect_phone}</p>
              </div>
              <StageBadge prospect={p} />
              {p.sales_outcome === 'successful' && <p className="break-words"><Sale prospect={p} /></p>}
            </CardContent>
            <CardContent className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground tabular-nums"><span className="sr-only">Last updated </span>{formatDate(p.updated_at)}</span>
              <span className="-mr-2">{openButton(p)}</span>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <PageHeader
          title="Prospects"
          actions={
            <>
              {(isAdmin || canAddProspect) && (
                <Button variant="outline" onClick={handleExportExcel} disabled={!hasData}>
                  <Download aria-hidden /><span className="max-sm:sr-only">Export Excel</span>
                </Button>
              )}
              {canAddProspect && <Button onClick={handleCreateNew}><Plus aria-hidden />Add prospect</Button>}
            </>
          }
        />
        {closed.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            <p>
              <span className="font-medium text-foreground tabular-nums">{formatNumber(closed.length)}</span> closed {closed.length === 1 ? 'sale' : 'sales'},{' '}
              <span className="font-medium text-foreground tabular-nums">{formatRM(totalACE)}</span> ACE
            </p>
            <Button variant="link" size="sm" className="px-0" onClick={() => setStageFilter(viewingClosed ? 'all' : 'successful')}>
              {viewingClosed ? 'Show all prospects' : 'View closed sales'}
            </Button>
          </div>
        )}
      </div>

      {prospectsError && (
        <LoadError title={hasData ? "The latest prospects didn't load" : "Your prospects didn't load"} onRetry={refetchProspects}>
          {hasData ? 'This list may be out of date.' : undefined}
        </LoadError>
      )}

      {hasData ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <SearchInput label="Search prospects by name or phone" placeholder={isPhone ? 'Search' : 'Search name or phone'} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="min-w-0 flex-1 md:max-w-sm" />
            {isPhone ? (
              <NativeSelect aria-label="Filter by stage" className="w-40 shrink-0" value={stageFilter} onChange={e => setStageFilter(e.target.value as StageFilter)}>
                {stages.map(s => <NativeSelectOption key={s.value} value={s.value}>{s.value === 'all' ? 'All stages' : s.label} ({s.count})</NativeSelectOption>)}
              </NativeSelect>
            ) : (
              <Segmented<'list' | 'card'>
                label="View"
                className="ml-auto"
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { value: 'list', label: <LayoutList className="size-4" aria-hidden />, ariaLabel: 'List view' },
                  { value: 'card', label: <LayoutGrid className="size-4" aria-hidden />, ariaLabel: 'Card view' },
                ]}
              />
            )}
          </div>

          {!isPhone && (
            <div role="group" aria-label="Filter by stage" className="flex flex-wrap gap-0.5">
              {stages.map(s => {
                const active = stageFilter === s.value;
                return (
                  <Button key={s.value} variant={active ? 'secondary' : 'ghost'} size="sm" aria-pressed={active} onClick={() => setStageFilter(s.value)} className={active ? undefined : 'text-muted-foreground'}>
                    {s.label} <span className="font-normal tabular-nums">{s.count}</span>
                  </Button>
                );
              })}
            </div>
          )}

          <p role="status" className="sr-only">{isFiltered ? `${filteredProspects.length} of ${prospects.length} prospects shown` : ''}</p>

          {filteredProspects.length === 0 ? (
            <Card>
              <EmptyState icon={SearchX} title="No prospects found" action={<Button variant="outline" onClick={() => { setSearchTerm(''); setStageFilter('all'); }}>Clear search and filter</Button>}>
                Nothing matches your search and stage filter.
              </EmptyState>
            </Card>
          ) : isPhone ? phoneList : viewMode === 'list' ? table : cards}
        </div>
      ) : isLoadingProspects ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading prospects">
          <Skeleton className="h-9 w-full md:max-w-sm" />
          <Card className="gap-0 py-0">
            <div className="divide-y">
              {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="px-4 py-3"><Skeleton className="h-8 w-full" /></div>)}
            </div>
          </Card>
        </div>
      ) : !prospectsError && (
        <Card>
          <EmptyState icon={Users} title="No prospects yet">
            {canAddProspect ? 'Add your first prospect to start tracking appointments, meetings and sales.' : 'Prospects show here once agents add them.'}
          </EmptyState>
        </Card>
      )}

      {isModalOpen && selectedProspect && (
        <ProspectCard prospect={selectedProspect} onClose={handleCloseModal} loadError={fetchError} />
      )}
    </div>
  );
};

export default Prospects;
