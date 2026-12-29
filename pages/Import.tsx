import React, { useRef, useState, useEffect } from 'react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { Prospect, ProspectStage, ReportJobResult, UploadAuditEntry, UserRole, AgentCode } from '../types';
import { Download, FileSpreadsheet, History, TriangleAlert } from 'lucide-react';
import { parseCSV } from '../utils/exportUtils';
import { apiCall } from '../services/apiClient';
import { createAgentCodes } from '../services/agentCodes';
import { uploadReport, waitForReportJob } from '../services/reportJobs';
import { cn } from '@/lib/utils';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState, LoadError } from '@/components/app/states';

// ─── helpers ─────────────────────────────────────────────────────────────────

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

const HISTORY_STATUS: Record<UploadAuditEntry['status'], { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  success: { label: 'Success', variant: 'success' },
  partial: { label: 'Partial', variant: 'warning' },
  failed: { label: 'Failed', variant: 'destructive' },
};

interface FileDropProps {
  /** What to drop, for example "CSV file". */
  kind: string;
  accept: string;
  /** The chosen file, when it is held here until a separate upload button is pressed. */
  file?: File | null;
  disabled?: boolean;
  className?: string;
  onFile: (file: File) => void;
}

/** A large area that takes a dropped file, and a button for choosing one. */
const FileDrop: React.FC<FileDropProps> = ({ kind, accept, file, disabled, className, onFile }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Moving over the text or the button inside is not leaving.
    if (e.type === 'dragleave' && e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragActive(!disabled && e.type !== 'dragleave');
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (!disabled && e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
  };
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = ''; // so choosing the same file again, after fixing it, still counts as a change
    if (chosen) onFile(chosen);
  };

  return (
    <div
      onDragEnter={handleDrag} onDragOver={handleDrag} onDragLeave={handleDrag} onDrop={handleDrop}
      className={cn(
        'flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed px-4 py-14 text-center transition-colors pointer-coarse:py-8',
        dragActive ? 'border-primary bg-secondary' : 'border-input',
        className,
      )}
    >
      {file ? (
        <p className="flex max-w-full items-start gap-2 text-left">
          <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 wrap-anywhere"><span className="font-medium">{file.name}</span> <span className="whitespace-nowrap text-muted-foreground">({(file.size / 1024).toFixed(0)} KB)</span></span>
        </p>
      ) : (
        <p className="font-medium pointer-coarse:hidden">Drop your {kind} here</p>
      )}
      <Button variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()}>{file ? 'Choose another file' : `Choose ${kind}`}</Button>
      <input ref={inputRef} type="file" className="hidden" accept={accept} aria-label={kind} onChange={handleChange} />
    </div>
  );
};

const Failure: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Alert variant="destructive">
    <TriangleAlert aria-hidden />
    <AlertTitle>{title}</AlertTitle>
    <AlertDescription>{children}</AlertDescription>
  </Alert>
);

const Working: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner className="size-4 shrink-0" aria-hidden />{children}</p>
);

/** Rows the import left out, and why. */
const SkippedRows: React.FC<{ heading: string; rows: { id: string; reason: string }[] }> = ({ heading, rows }) => (
  <Table>
    <TableHeader>
      <TableRow className="hover:bg-transparent"><TableHead className="pl-0">{heading}</TableHead><TableHead>Why it was skipped</TableHead></TableRow>
    </TableHeader>
    <TableBody>
      {rows.map((row, i) => (
        <TableRow key={i}>
          <TableCell className="pl-0 align-top font-medium tabular-nums">{row.id}</TableCell>
          <TableCell className="whitespace-normal wrap-anywhere">{row.reason}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  </Table>
);

// ─── main component ───────────────────────────────────────────────────────────

const Import: React.FC = () => {
  const { currentUser } = useAuth();
  const { importProspects, refetchSalesReports } = useData();

  const isAdmin = currentUser?.role === UserRole.ADMIN;
  const [activeTab, setActiveTab] = useState<'prospects' | 'sales-report' | 'agent-codes'>(isAdmin ? 'sales-report' : 'prospects');

  // ─── Agent Codes tab state ─────────────────────────────────────────────────
  const [agentCodesInput, setAgentCodesInput] = useState('');
  const [agentCodesLoading, setAgentCodesLoading] = useState(false);
  const [agentCodesResult, setAgentCodesResult] = useState<AgentCode[] | null>(null);
  const [agentCodesError, setAgentCodesError] = useState<string | null>(null);

  const handleUploadAgentCodes = async () => {
    const raw = agentCodesInput.split(/[\n,]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
    const distinct = Array.from(new Set(raw));
    if (distinct.length === 0) { setAgentCodesError('Please enter at least one agent code.'); return; }
    setAgentCodesLoading(true);
    setAgentCodesError(null);
    setAgentCodesResult(null);
    try {
      const result = await createAgentCodes(distinct);
      setAgentCodesResult(result);
    } catch (e: any) {
      setAgentCodesError(e?.message || 'Upload failed. Please try again.');
    } finally {
      setAgentCodesLoading(false);
    }
  };

  // ─── Prospects tab state ───────────────────────────────────────────────────

  const [status, setStatus] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [importingCount, setImportingCount] = useState<number | null>(null);
  const [skippedRows, setSkippedRows] = useState<{ id: string; reason: string }[]>([]);

  const TEMPLATE_HEADERS = ['ID', 'Name', 'Phone', 'Group/Agent', 'Outcome', 'Reason', 'Product', 'Amount', 'Date'];

  const handleDownloadTemplate = () => {
    const csvContent = [
      TEMPLATE_HEADERS.join(','),
      'p_sample_1,Ali Baba,+60123456789,agent_1,SUCCESSFUL,,Investment Link,5000,2023-10-01',
      'p_sample_2,Jane Doe,+60198765432,agent_1,UNSUCCESSFUL,Budget issue,Medical Card,0,2023-10-02',
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv' }));
    a.download = 'VistaQ_Import_Template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const processFile = (file: File) => {
    setStatus(null);
    setSkippedRows([]);
    if (file.type !== 'text/csv' && !file.name.endsWith('.csv')) {
      setStatus({ msg: 'Invalid file format. Please upload a CSV file.', type: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const allRows = parseCSV(text);
        if (allRows.length < 2) { setStatus({ msg: 'File is empty or missing headers.', type: 'error' }); return; }
        // parseCSV leaves out blank lines, so keep the line number each row has in the file.
        const lineNumbers = text.split(/\r\n|\r|\n/).flatMap((line, n) => (line.trim() ? [n + 1] : []));
        const parsedData: Prospect[] = [];
        const skipped: { id: string; reason: string }[] = [];
        let successCount = 0;
        for (let i = 1; i < allRows.length; i++) {
          const cols = allRows[i];
          if (cols.length < 4) { skipped.push({ id: `Row ${lineNumbers[i]}`, reason: 'It has fewer than 4 columns.' }); continue; }
          const id = cols[0]?.trim(), name = cols[1]?.trim(), phone = cols[2]?.trim(), uid = cols[3]?.trim();
          const outcome = cols[4]?.trim(), reason = cols[5]?.trim(), product = cols[6]?.trim();
          const amount = parseFloat(cols[7]?.trim()) || 0;
          let stage = ProspectStage.PROSPECT;
          if (outcome === 'SUCCESSFUL' || outcome === 'UNSUCCESSFUL' || outcome === 'KIV') stage = ProspectStage.SALES;
          else if (outcome) stage = ProspectStage.APPOINTMENT;
          const normalizedOutcome = outcome === 'SUCCESSFUL' ? 'successful' : outcome === 'UNSUCCESSFUL' ? 'unsuccessful' : outcome === 'KIV' ? 'kiv' : undefined;
          if (id && uid && name) {
            parsedData.push({
              id, agent_id: uid, prospect_name: name, prospect_phone: phone,
              current_stage: stage, sales_outcome: normalizedOutcome as any,
              unsuccessful_reason: reason,
              products_sold: product ? [{ id: '1', productName: product, amount }] : [],
              appointment_status: 'done',
              created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
            } as unknown as Prospect);
            successCount++;
          } else {
            const missing = [!id && 'ID', !name && 'Name', !uid && 'Group/Agent'].filter(Boolean).join(', ');
            skipped.push({ id: `Row ${lineNumbers[i]}`, reason: `Missing: ${missing}.` });
          }
        }
        setSkippedRows(skipped);
        if (successCount === 0) { setStatus({ msg: 'No valid records found to import.', type: 'error' }); return; }

        // Records are saved one at a time and the first refusal stops the rest.
        setImportingCount(successCount);
        try {
          await importProspects(parsedData);
          setStatus({ msg: `${plural(successCount, 'record')} imported`, type: 'success' });
        } catch (err: any) {
          const why = (err?.message || 'The records could not be saved').replace(/\.?\s*$/, '.');
          setStatus({ msg: `${why} Records before the one that failed may already be saved.`, type: 'error' });
        } finally {
          setImportingCount(null);
        }
      } catch (err: any) {
        setStatus({ msg: `Error parsing CSV file: ${err?.message || 'Unknown error'}`, type: 'error' });
      }
    };
    reader.readAsText(file);
  };

  // ─── Sales Report ETL tab state ────────────────────────────────────────────

  const currentYear = new Date().getFullYear();
  const prevMonth = new Date().getMonth() === 0 ? 12 : new Date().getMonth(); // 1-based prev month
  const [etlYear, setEtlYear] = useState(currentYear);
  const [etlMonth, setEtlMonth] = useState(prevMonth);
  const [etlFile, setEtlFile] = useState<File | null>(null);
  const [etlStage, setEtlStage] = useState<'uploading' | 'processing' | null>(null);
  const [etlResult, setEtlResult] = useState<ReportJobResult | null>(null);
  const [etlStillRunning, setEtlStillRunning] = useState(false);
  const [etlError, setEtlError] = useState<string | null>(null);
  const [uploadHistory, setUploadHistory] = useState<UploadAuditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);

  const fetchHistory = async () => {
    setHistoryLoading(true);
    setHistoryFailed(false);
    try {
      const res = await apiCall(`/sales-reports/uploads?year=${etlYear}&page=1&pageSize=50`);
      setUploadHistory(Array.isArray(res.data) ? res.data : []);
    } catch (_) {
      setUploadHistory([]);
      setHistoryFailed(true);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'sales-report' && isAdmin) fetchHistory();
  }, [activeTab, etlYear]);

  // Stops the status polling when the page closes.
  const etlAbortRef = useRef<AbortController | null>(null);
  useEffect(() => () => etlAbortRef.current?.abort(), []);

  const handleEtlUpload = async () => {
    if (!etlFile) return;
    const abort = new AbortController();
    etlAbortRef.current = abort;
    setEtlStage('uploading');
    setEtlResult(null);
    setEtlStillRunning(false);
    setEtlError(null);
    try {
      const reference = await uploadReport(etlFile, etlYear, etlMonth);
      if (abort.signal.aborted) return;
      setEtlStage('processing');
      const job = await waitForReportJob(reference, abort.signal);
      if (abort.signal.aborted) return;

      if (job?.status === 'failed') throw new Error(job.error_message || 'The file could not be processed. Please try again.');
      if (job) setEtlResult(job.result ?? null);
      else setEtlStillRunning(true);
      setEtlFile(null);
      await fetchHistory();
      await refetchSalesReports(etlYear);
    } catch (err: any) {
      if (!abort.signal.aborted) setEtlError(err?.message ?? 'Upload failed. Please try again.');
    } finally {
      if (!abort.signal.aborted) setEtlStage(null);
    }
  };

  // ─── render ────────────────────────────────────────────────────────────────

  const prospectsPanel = (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Prospects</CardTitle>
        <CardDescription>A CSV file with one prospect on each row. It is imported as soon as you choose it.</CardDescription>
      </CardHeader>
      <CardContent className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <FileDrop kind="CSV file" accept=".csv" className="lg:min-h-76" disabled={importingCount !== null} onFile={processFile} />
          {importingCount !== null && <Working>Importing {plural(importingCount, 'record')}…</Working>}
          {status?.type === 'success' && <p role="status" className="rounded-lg bg-success-soft px-3 py-2.5 text-sm font-medium text-success">{status.msg}</p>}
          {status?.type === 'error' && <Failure title="Import failed">{status.msg}</Failure>}
          {skippedRows.length > 0 && <SkippedRows heading="Row in the file" rows={skippedRows} />}
        </div>
        <section aria-labelledby="csv-format" className="flex flex-col items-start gap-3">
          <h3 id="csv-format" className="font-semibold">What the file needs</h3>
          <dl className="flex flex-col gap-3 [&_dt]:font-medium [&_dd]:text-muted-foreground">
            <div><dt>Headers in the first row</dt><dd>The template has them.</dd></div>
            <div><dt>ID</dt><dd>Must be unique. An ID that matches an existing record updates it.</dd></div>
            <div><dt>Group/Agent</dt><dd>The system ID of the agent.</dd></div>
            <div><dt>Outcome</dt><dd>SUCCESSFUL or UNSUCCESSFUL.</dd></div>
          </dl>
          <Button variant="outline" onClick={handleDownloadTemplate}><Download aria-hidden />Download CSV template</Button>
        </section>
      </CardContent>
    </Card>
  );

  const salesReportPanel = (
    <>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>Sales report</CardTitle>
          <CardDescription className="max-w-prose">The monthly Excel export (.xlsx) from the company system. Its figures are cumulative, so uploading again replaces that year's record.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-5">
          <div className="grid w-full max-w-md grid-cols-2 gap-4">
            <Field>
              <FieldLabel htmlFor="report-year">Year</FieldLabel>
              <Input id="report-year" type="number" value={etlYear} onChange={e => setEtlYear(Number(e.target.value))} min={2020} max={2030} />
            </Field>
            <Field>
              <FieldLabel htmlFor="report-month">Month (audit trail)</FieldLabel>
              <NativeSelect id="report-month" value={etlMonth} onChange={e => setEtlMonth(Number(e.target.value))}>
                {MONTH_NAMES.map((m, i) => <NativeSelectOption key={m} value={i + 1}>{m}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
          </div>
          <div className="w-full"><FileDrop kind="Excel file" accept=".xlsx" file={etlFile} disabled={etlStage !== null} onFile={setEtlFile} /></div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button onClick={handleEtlUpload} disabled={!etlFile || etlStage !== null}>
              {etlStage === 'uploading' ? 'Uploading…' : etlStage === 'processing' ? 'Processing…' : 'Upload & process'}
            </Button>
            {etlStage && <Working>{etlStage === 'uploading' ? 'Step 1 of 2: uploading the file' : 'Step 2 of 2: processing the file. This can take a few minutes.'}</Working>}
          </div>

          {etlResult && (
            <div className="flex w-full flex-col gap-3">
              <p role="status" className={cn('rounded-lg px-3 py-2.5 text-sm font-medium', etlResult.skipped > 0 ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success')}>
                {plural(etlResult.processed, 'row')} imported, {plural(etlResult.skipped, 'row')} skipped
              </p>
              {etlResult.errors?.length > 0 && <SkippedRows heading="Agent code" rows={etlResult.errors.map(err => ({ id: err.agentCode, reason: err.reason }))} />}
            </div>
          )}
          {etlStillRunning && (
            <p role="status" className="w-full rounded-lg bg-info-soft px-3 py-2.5 text-sm text-info">The file is uploaded and still being processed. It will appear in the upload history when it finishes.</p>
          )}
          {etlError && <Failure title="Upload failed">{etlError}</Failure>}
        </CardContent>
      </Card>

      <Card className="gap-2 pb-0">
        <CardHeader><CardTitle role="heading" aria-level={2}>Upload history, {etlYear}</CardTitle></CardHeader>
        {historyLoading ? (
          <div className="flex flex-col gap-3 px-4 pt-2 pb-4" aria-busy="true" aria-label="Loading upload history">{[0, 1, 2].map(i => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : historyFailed ? (
          <CardContent className="pt-2 pb-4"><LoadError title="Upload history didn't load" onRetry={fetchHistory} /></CardContent>
        ) : uploadHistory.length === 0 ? (
          <EmptyState icon={History} title="No uploads yet" className="py-8">Sales reports uploaded for {etlYear} are listed here.</EmptyState>
        ) : (
          // Below md the other columns fold into the first cell, so each row reads as a list item.
          <Table>
            <TableHeader className="max-md:sr-only">
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Period</TableHead>
                <TableHead className="max-md:hidden">Uploaded on</TableHead>
                <TableHead className="max-md:hidden">Uploaded by</TableHead>
                <TableHead className="text-right max-md:hidden">Imported</TableHead>
                <TableHead className="text-right max-md:hidden">Skipped</TableHead>
                <TableHead className="pr-4 pl-6">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {uploadHistory.map(record => {
                const { label, variant } = HISTORY_STATUS[record.status] ?? { label: record.status, variant: 'destructive' as const };
                const uploader = record.uploader_name ?? 'Manual ingest';
                return (
                  <TableRow key={record.id}>
                    <TableCell className="py-3 pl-4 whitespace-normal">
                      <p className="font-medium">{MONTH_NAMES[record.month - 1]} {record.year}</p>
                      <p className="mt-0.5 text-muted-foreground md:hidden">{record.rows_loaded} imported, {record.rows_skipped} skipped</p>
                      <p className="mt-0.5 text-xs wrap-anywhere text-muted-foreground md:hidden">{formatDate(record.imported_at)} by {uploader}</p>
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums max-md:hidden">{formatDate(record.imported_at)}</TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground max-md:hidden">{uploader}</TableCell>
                    <TableCell className="text-right tabular-nums max-md:hidden">{record.rows_loaded}</TableCell>
                    <TableCell className="text-right tabular-nums max-md:hidden">{record.rows_skipped}</TableCell>
                    <TableCell className="pr-4 pl-6 max-md:text-right max-md:align-top"><Badge variant={variant}>{label}</Badge></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );

  const agentCodesPanel = (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Agent codes</CardTitle>
        <CardDescription>No file needed. Paste the codes, one per line or separated by commas. Uploading a code that already exists is safe.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4">
        <Field data-invalid={Boolean(agentCodesError)}>
          <FieldLabel htmlFor="agent-codes-input">Agent codes</FieldLabel>
          <Textarea
            id="agent-codes-input"
            className="max-h-80 min-h-36"
            placeholder={"T66701C\nT66702C\nT66703C"}
            value={agentCodesInput}
            onChange={e => { setAgentCodesInput(e.target.value); setAgentCodesError(null); setAgentCodesResult(null); }}
            aria-invalid={Boolean(agentCodesError)}
            aria-describedby={agentCodesError ? 'agent-codes-error' : undefined}
          />
          <FieldError id="agent-codes-error">{agentCodesError}</FieldError>
        </Field>
        <Button onClick={handleUploadAgentCodes} disabled={agentCodesLoading || !agentCodesInput.trim()}>{agentCodesLoading ? 'Uploading…' : 'Upload codes'}</Button>

        {agentCodesResult && (
          <div className="flex w-full flex-col gap-3">
            <p role="status" className="rounded-lg bg-success-soft px-3 py-2.5 text-sm font-medium text-success">{plural(agentCodesResult.length, 'code')} uploaded</p>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-0">Agent code</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {agentCodesResult.map(row => (
                  <TableRow key={row.agentCode}>
                    <TableCell className="py-2.5 pl-0 font-medium whitespace-normal tabular-nums wrap-anywhere">{row.agentCode}</TableCell>
                    <TableCell>{row.isUsed ? <Badge variant="secondary">Used</Badge> : <Badge variant="success">Available</Badge>}</TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{formatDate(row.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Import Data" description="Bulk upload data into VistaQ." />

      {/* Only admins have more than one kind of import, so nobody else sees tabs. */}
      {!isAdmin ? prospectsPanel : (
        <Tabs value={activeTab} onValueChange={tab => setActiveTab(tab as typeof activeTab)} className="gap-6">
          <TabsList aria-label="What to import">
            <TabsTrigger value="prospects">Prospects</TabsTrigger>
            <TabsTrigger value="sales-report">Sales report</TabsTrigger>
            <TabsTrigger value="agent-codes">Agent codes</TabsTrigger>
          </TabsList>
          <TabsContent value="prospects">{prospectsPanel}</TabsContent>
          <TabsContent value="sales-report" className="flex flex-col gap-6">{salesReportPanel}</TabsContent>
          <TabsContent value="agent-codes">{agentCodesPanel}</TabsContent>
        </Tabs>
      )}
    </div>
  );
};

export default Import;
