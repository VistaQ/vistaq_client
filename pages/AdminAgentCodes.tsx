import React, { useState, useEffect, useCallback } from 'react';
import { Check, IdCard, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { UserRole, AgentCode } from '../types';
import { apiCall } from '../services/apiClient';
import { createAgentCodes } from '../services/agentCodes';
import { formatNumber } from '../utils/format';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { confirm } from '@/components/app/confirm';
import { PageHeader } from '@/components/app/PageHeader';
import { SearchInput } from '@/components/app/SearchInput';
import { StatStrip } from '@/components/app/StatStrip';
import { EmptyState, LoadError } from '@/components/app/states';

// A code is considered "new" if it was created within the last 24 hours
const isNew = (createdAt: string) =>
  Date.now() - new Date(createdAt).getTime() < 24 * 60 * 60 * 1000;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const UploadPanel: React.FC<{ onUploaded: () => Promise<void>; onClose: () => void }> = ({ onUploaded, onClose }) => {
  const [input, setInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadedCount, setUploadedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleUpload = async () => {
    const raw = input.split(/[\n,]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
    const distinct = Array.from(new Set(raw));
    if (!distinct.length) { setError('Please enter at least one agent code.'); return; }
    setUploading(true);
    setError(null);
    setUploadedCount(null);
    try {
      const result = await createAgentCodes(distinct);
      setUploadedCount(result.length);
      setInput('');
      await onUploaded();
    } catch (e: any) {
      setError(e?.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Upload codes</CardTitle>
        <CardDescription>One per line, or separated by commas. Uploading a code that already exists is safe.</CardDescription>
        <CardAction><Button variant="ghost" size="icon-sm" aria-label="Close upload codes" className="-mt-1 -mr-1" onClick={onClose}><X aria-hidden /></Button></CardAction>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4">
        <Field data-invalid={Boolean(error)}>
          <FieldLabel htmlFor="codes-input">Agent codes</FieldLabel>
          <Textarea
            id="codes-input"
            className="max-h-80 min-h-32"
            placeholder={'T66701C\nT66702C\nT66703C'}
            value={input}
            onChange={e => { setInput(e.target.value); setError(null); setUploadedCount(null); }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'codes-input-error' : undefined}
          />
          <FieldError id="codes-input-error">{error}</FieldError>
        </Field>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={handleUpload} disabled={uploading || !input.trim()}>{uploading ? 'Uploading…' : 'Upload'}</Button>
          {uploadedCount !== null && (
            <p role="status" className="text-sm font-medium text-success">{formatNumber(uploadedCount)} {uploadedCount === 1 ? 'code' : 'codes'} uploaded</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

interface CodeRowProps {
  code: AgentCode;
  onRenamed: (original: string, updated: string) => void;
  onDeleted: (code: string) => void;
}

const CodeRow: React.FC<CodeRowProps> = ({ code, onRenamed, onDeleted }) => {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(code.agentCode);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Leaves the box and puts keyboard focus back on the row's edit button, under its new code if it has one. */
  const stopEdit = (codeNow = code.agentCode) => {
    setEditing(false);
    requestAnimationFrame(() => document.getElementById(`edit-code-${codeNow}`)?.focus());
  };

  const startEdit = () => { setValue(code.agentCode); setError(null); setEditing(true); };

  const handleSave = async () => {
    const trimmed = value.trim().toUpperCase();
    if (!trimmed || trimmed === code.agentCode) { stopEdit(); return; }
    setSaving(true);
    setError(null);
    try {
      await apiCall(`/agent-codes/${encodeURIComponent(code.agentCode)}`, {
        method: 'PATCH',
        data: { agentCode: trimmed },
      });
      onRenamed(code.agentCode, trimmed);
      stopEdit(trimmed);
    } catch (e: any) {
      setError(e?.message || 'Failed to update code.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete code ${code.agentCode}?`,
      description: "This can't be undone.",
      action: 'Delete code',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiCall(`/agent-codes/${encodeURIComponent(code.agentCode)}`, { method: 'DELETE' });
      onDeleted(code.agentCode);
    } catch (e: any) {
      toast.error(`${code.agentCode} was not deleted`, { description: e?.message || 'Please try again.' });
    }
  };

  const status = code.isUsed ? <Badge variant="secondary">Used</Badge> : <Badge variant="success">Available</Badge>;

  return (
    <TableRow>
      <TableCell className={cn('pl-4 whitespace-normal', editing ? 'py-2' : 'py-2.5')}>
        {editing ? (
          <div className="flex flex-col gap-1.5">
            <Input
              autoFocus
              className="w-40"
              aria-label={`New value for code ${code.agentCode}`}
              aria-invalid={Boolean(error)}
              value={value}
              onChange={e => setValue(e.target.value.toUpperCase())}
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') stopEdit(); }}
            />
            <FieldError>{error}</FieldError>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium tabular-nums wrap-anywhere">{code.agentCode}</span>
              <span className="contents md:hidden">{status}</span>
              {isNew(code.createdAt) && <Badge variant="info">New</Badge>}
            </div>
            <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground md:hidden">
              <span>Created {formatDate(code.createdAt)}</span>
              {formatDate(code.updatedAt) !== formatDate(code.createdAt) && <span>Updated {formatDate(code.updatedAt)}</span>}
            </p>
          </>
        )}
      </TableCell>
      <TableCell className="max-md:hidden">{status}</TableCell>
      <TableCell className="text-muted-foreground tabular-nums max-md:hidden">{formatDate(code.createdAt)}</TableCell>
      <TableCell className="text-muted-foreground tabular-nums max-md:hidden">{formatDate(code.updatedAt)}</TableCell>
      <TableCell className={cn('h-13 pr-3 text-right', editing && 'align-top')}>
        {editing ? (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="icon-sm" aria-label={`Save code ${code.agentCode}`} disabled={saving} onClick={handleSave}><Check aria-hidden /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Cancel editing code ${code.agentCode}`} onClick={() => stopEdit()}><X aria-hidden /></Button>
          </div>
        ) : !code.isUsed && (
          <div className="flex justify-end gap-1">
            <Button id={`edit-code-${code.agentCode}`} variant="ghost" size="icon-sm" aria-label={`Edit code ${code.agentCode}`} onClick={startEdit}><Pencil aria-hidden /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Delete code ${code.agentCode}`} onClick={handleDelete}><Trash2 aria-hidden /></Button>
          </div>
        )}
      </TableCell>
    </TableRow>
  );
};

const AgentCodes: React.FC = () => {
  const [codes, setCodes] = useState<AgentCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showUpload, setShowUpload] = useState(false);

  const fetchCodes = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const res = await apiCall<{ success: boolean; data: AgentCode[] }>('/agent-codes');
      setCodes(Array.isArray(res.data) ? res.data : []);
    } catch (e: any) {
      setListError(e?.message || 'Failed to load agent codes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchCodes(); }, [fetchCodes]);

  const filtered = codes.filter(c => c.agentCode.toLowerCase().includes(search.toLowerCase()));
  const used = codes.filter(c => c.isUsed).length;
  const firstLoad = loading && codes.length === 0;
  const figure = (value: number) => (listError ? null : formatNumber(value));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Agent Codes"
        description="Each agent needs an unused code to sign up. Used codes can't be edited or deleted."
        actions={
          <>
            <Button onClick={() => setShowUpload(v => !v)} aria-expanded={showUpload}><Plus aria-hidden />Upload codes</Button>
            <Button variant="outline" size="icon" aria-label="Refresh agent codes" disabled={loading} onClick={fetchCodes}><RefreshCw aria-hidden className={cn(loading && 'animate-spin')} /></Button>
          </>
        }
      />

      {showUpload && <UploadPanel onUploaded={fetchCodes} onClose={() => setShowUpload(false)} />}

      <StatStrip
        loading={firstLoad}
        stats={[
          { label: 'Available', value: figure(codes.length - used) },
          { label: 'Used', value: figure(used) },
          { label: 'Total', value: figure(codes.length) },
        ]}
      />

      {listError ? (
        <LoadError title="Agent codes didn't load" onRetry={fetchCodes}>{listError}</LoadError>
      ) : firstLoad ? (
        <Card className="gap-4 px-4" aria-busy="true" aria-label="Loading agent codes">
          {[0, 1, 2, 3, 4, 5].map(i => <Skeleton key={i} className="h-8 w-full" />)}
        </Card>
      ) : codes.length === 0 ? (
        <Card><EmptyState icon={IdCard} title="No agent codes yet">Upload some so new agents can sign up.</EmptyState></Card>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <SearchInput label="Search agent codes" placeholder="Search codes..." value={search} onChange={e => setSearch(e.target.value)} className="w-full sm:w-72" />
            {search && <p role="status" className="text-sm text-muted-foreground tabular-nums">{formatNumber(filtered.length)} of {formatNumber(codes.length)}</p>}
          </div>
          {filtered.length === 0 ? (
            <Card><EmptyState icon={IdCard} title="No codes match your search" action={<Button variant="outline" onClick={() => setSearch('')}>Clear search</Button>} /></Card>
          ) : (
            <Card className="py-0">
              {/* Below md the other columns fold into the first cell, so each row reads as a list item. */}
              <Table>
                <TableHeader className="max-md:sr-only">
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Agent code</TableHead>
                    <TableHead className="max-md:hidden">Status</TableHead>
                    <TableHead className="max-md:hidden">Created</TableHead>
                    <TableHead className="max-md:hidden">Last updated</TableHead>
                    <TableHead className="w-px"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map(code => (
                    <CodeRow
                      key={code.agentCode}
                      code={code}
                      onRenamed={(original, updated) => setCodes(prev => prev.map(c => (c.agentCode === original ? { ...c, agentCode: updated } : c)))}
                      onDeleted={deleted => setCodes(prev => prev.filter(c => c.agentCode !== deleted))}
                    />
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </div>
      )}
    </div>
  );
};

// Returning null here, before any hooks, is safe because AgentCodes owns all of them.
const AdminAgentCodes: React.FC = () => {
  const { currentUser } = useAuth();
  if (!currentUser || currentUser.role !== UserRole.ADMIN) return null;
  return <AgentCodes />;
};

export default AdminAgentCodes;
