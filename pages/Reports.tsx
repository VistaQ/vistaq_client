import React, { useState, useEffect } from 'react';
import { Download, FileText } from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { UserRole, Group, Prospect } from '../types';
import { apiCall, type ApiError } from '../services/apiClient';
import { csvCell, formatNumber, formatRM } from '../utils/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/app/PageHeader';
import { StatStrip } from '@/components/app/StatStrip';
import { EmptyState, LoadError } from '@/components/app/states';

const OutcomeBadge: React.FC<{ sale: Prospect }> = ({ sale }) => {
  if (sale.sales_outcome === 'successful') return <Badge variant="success">Won</Badge>;
  if (sale.sales_outcome === 'unsuccessful') return <Badge variant="destructive">Lost</Badge>;
  return <Badge variant="warning">KIV</Badge>;
};

const productsOf = (sale: Prospect) => (sale.products_sold || []).map(p => p.productName).filter(Boolean).join(', ');
const aceOf = (sale: Prospect) => (sale.products_sold || []).reduce((s, p) => s + (p.amount || 0), 0);

/** Whole ringgit, with sen only when there are some. */
const money = (v: number) => formatRM(v, Number.isInteger(v) ? 0 : 2);

const Reports: React.FC = () => {
  const { currentUser } = useAuth();
  const { getProspectsByScope, getGroupProspects, isLoadingProspects, prospectsError, refetchProspects } = useData();

  const [groups, setGroups] = useState<Group[]>([]);

  const [groupsError, setGroupsError] = useState<ApiError | null>(null);

  const fetchGroups = () => {
    setGroupsError(null);
    apiCall('/groups').then(res => setGroups(Array.isArray(res.data) ? res.data : [])).catch(setGroupsError);
  };
  useEffect(fetchGroups, []);

  // Filters State
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [selectedOutcome, setSelectedOutcome] = useState<string>('all');
  
  // 1. Get Base Data (based on user role, handles scoped access)
  const scopedProspects = currentUser ? getProspectsByScope(currentUser) : [];
  let allProspects = scopedProspects;
  
  // 2. Apply Group Filter (Trainer / Admin only)
  if (selectedGroupId !== 'all' && (currentUser?.role === UserRole.TRAINER || currentUser?.role === UserRole.ADMIN)) {
      // Prospects carry no group_id — resolve the group's prospects via getGroupProspects
      // (agent_id → group_id) and intersect with the already role-scoped set.
      const groupProspectIds = new Set(getGroupProspects(selectedGroupId).map(p => p.id));
      allProspects = allProspects.filter(p => groupProspectIds.has(p.id));
  }

  // 3. Filter for Closed Sales (Success or Unsuccessful or KIV) for report basis
  let closedSales = allProspects.filter(p => p.sales_outcome === 'successful' || p.sales_outcome === 'unsuccessful' || p.sales_outcome === 'kiv');

  // 4. Apply Outcome Filter
  if (selectedOutcome !== 'all') {
      closedSales = closedSales.filter(p => p.sales_outcome === selectedOutcome);
  }

  // Calculate Metrics based on FILTERED data
  const successfulSales = closedSales.filter(p => p.sales_outcome === 'successful');
  const totalClosed = closedSales.length;

  // Re-calculate context metrics (Ignoring outcome filter for the top cards to show context)
  const contextClosedSales = selectedGroupId !== 'all'
      ? allProspects.filter(p => p.sales_outcome === 'successful' || p.sales_outcome === 'unsuccessful')
      : (selectedOutcome === 'all' ? closedSales : allProspects.filter(p => p.sales_outcome === 'successful' || p.sales_outcome === 'unsuccessful'));

  const contextSuccessful = contextClosedSales.filter(p => p.sales_outcome === 'successful');
  const contextTotalClosed = contextClosedSales.length;
  const conversionRate = contextTotalClosed > 0 ? (contextSuccessful.length / contextTotalClosed) * 100 : 0;

  // Revenue is based on the actually displayed successful rows
  const totalRevenue = successfulSales.reduce((sum, p) => (p.products_sold || []).reduce((s, prod) => s + (prod.amount || 0), sum), 0);

  const handleExportCSV = () => {
    const headers = ['ID', 'Name', 'Phone', 'Group/Agent', 'Outcome', 'Reason (If Lost)', 'Product', 'Amount (MYR)', 'Date'];
    const rows = closedSales.map(p => {
      let outcomeLabel = '';
      if (p.sales_outcome === 'successful') outcomeLabel = 'Won';
      else if (p.sales_outcome === 'unsuccessful') outcomeLabel = 'Lose';
      else if (p.sales_outcome === 'kiv') outcomeLabel = 'KIV';

      const totalAce = (p.products_sold || []).reduce((s, prod) => s + (prod.amount || 0), 0);
      const productNames = (p.products_sold || []).map(prod => prod.productName).filter(Boolean).join('; ');

      return [
        p.id,
        p.prospect_name,
        p.prospect_phone || '',
        p.agent_id,
        outcomeLabel,
        p.unsuccessful_reason || 'N/A',
        productNames || 'N/A',
        totalAce,
        p.updated_at
      ]
    });
    
    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.map(csvCell).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VistaQ_Report_${selectedGroupId}_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const isTrainer = currentUser?.role === UserRole.TRAINER || currentUser?.role === UserRole.ADMIN;
  
  // Determine visible groups for dropdown — backend RLS already scopes the response
  const visibleGroups = groups;

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return !isNaN(d.getTime()) ? d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' }) : 'N/A';
  };

  const loading = isLoadingProspects && scopedProspects.length === 0;
  // Nothing arrived, so the figures are unknown rather than zero.
  const unknown = Boolean(prospectsError) && scopedProspects.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Performance reports"
        description="Conversion rate and outcomes of your prospects."
        actions={<Button variant="outline" onClick={handleExportCSV} disabled={loading || unknown}><Download aria-hidden />Export data</Button>}
      />

      {prospectsError && (
        <LoadError title={unknown ? "The report didn't load" : "The latest prospects didn't load"} error={prospectsError} onRetry={refetchProspects}>
          {unknown ? 'Missing figures show as a dash, not as zero.' : 'These figures may be out of date.'}
        </LoadError>
      )}
      {isTrainer && groupsError && (
        <LoadError title="Your groups didn't load" error={groupsError} onRetry={fetchGroups}>You can't filter by group until they do.</LoadError>
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {isTrainer && (
            <NativeSelect aria-label="Group" className="max-sm:w-51 max-sm:shrink-0" value={selectedGroupId} onChange={e => setSelectedGroupId(e.target.value)}>
              <NativeSelectOption value="all">All managed groups</NativeSelectOption>
              {visibleGroups.map(g => <NativeSelectOption key={g.id} value={g.id}>{g.name}</NativeSelectOption>)}
            </NativeSelect>
          )}
          <NativeSelect aria-label="Outcome" className="max-sm:flex-1" value={selectedOutcome} onChange={e => setSelectedOutcome(e.target.value)}>
            <NativeSelectOption value="all">All outcomes</NativeSelectOption>
            <NativeSelectOption value="successful">Won</NativeSelectOption>
            <NativeSelectOption value="unsuccessful">Lost</NativeSelectOption>
            <NativeSelectOption value="kiv">KIV</NativeSelectOption>
          </NativeSelect>
        </div>

        <StatStrip
          loading={loading}
          stats={[
            { label: 'Conversion rate', value: unknown ? null : `${Math.round(conversionRate)}%`, hint: 'Based on current filters' },
            { label: 'Records', value: unknown ? null : formatNumber(totalClosed), hint: 'Won, lost or KIV' },
            { label: 'ACE', value: unknown ? null : money(totalRevenue), hint: 'From the won prospects below' },
          ]}
        />
      </div>

      {loading ? <Skeleton className="h-80 w-full" /> : !unknown && (
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Outcomes</CardTitle>
            <CardAction className="text-sm text-muted-foreground tabular-nums">{formatNumber(closedSales.length)} {closedSales.length === 1 ? 'result' : 'results'}</CardAction>
          </CardHeader>
          {closedSales.length === 0 ? (
            <CardContent>
              <EmptyState icon={FileText} title="No records found" className="py-8">Prospects marked won, lost or KIV show here.{selectedGroupId !== 'all' || selectedOutcome !== 'all' ? ' Try another filter.' : ''}</EmptyState>
            </CardContent>
          ) : (
            <CardContent className="px-2">
              <ul className="divide-y md:hidden">
                {closedSales.map(sale => {
                  const details = [productsOf(sale), sale.sales_outcome === 'unsuccessful' && sale.unsuccessful_reason].filter(Boolean).join(', ');
                  return (
                    <li key={sale.id} className="px-2 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 font-medium break-words">{sale.prospect_name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatDate(sale.updated_at)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-3">
                        <OutcomeBadge sale={sale} />
                        {sale.sales_outcome === 'successful' && <span className="font-medium whitespace-nowrap tabular-nums">{money(aceOf(sale))}</span>}
                      </div>
                      {details && <p className="mt-1.5 break-words text-muted-foreground">{details}</p>}
                    </li>
                  );
                })}
              </ul>
              <div className="max-md:hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="text-muted-foreground">Date</TableHead>
                      <TableHead className="text-muted-foreground">Client</TableHead>
                      <TableHead className="text-muted-foreground">Outcome</TableHead>
                      <TableHead className="text-muted-foreground">Product</TableHead>
                      <TableHead className="text-muted-foreground">Reason if lost</TableHead>
                      <TableHead className="text-right text-muted-foreground">ACE</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {closedSales.map(sale => (
                      <TableRow key={sale.id}>
                        <TableCell className="py-3 text-muted-foreground tabular-nums">{formatDate(sale.updated_at)}</TableCell>
                        <TableCell className="font-medium whitespace-normal">{sale.prospect_name}</TableCell>
                        <TableCell><OutcomeBadge sale={sale} /></TableCell>
                        <TableCell className="whitespace-normal">{productsOf(sale) || <span className="text-muted-foreground">–</span>}</TableCell>
                        <TableCell className="whitespace-normal">{(sale.sales_outcome === 'unsuccessful' && sale.unsuccessful_reason) || <span className="text-muted-foreground">–</span>}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{sale.sales_outcome === 'successful' ? money(aceOf(sale)) : <span className="font-normal text-muted-foreground">–</span>}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
};

export default Reports;
