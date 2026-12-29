import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { PointConfig, UserRole } from '../types';
import type { components } from '../types.generated';

type PointConfigObject = components['schemas']['PointConfigObject'];
import { toast } from 'sonner';
import { DEFAULT_POINT_CONFIG } from '../services/points';
import { apiCall, withReference } from '../services/apiClient';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PageHeader } from '@/components/app/PageHeader';
import { LoadError } from '@/components/app/states';

type ProspectActivityKey = 'prospect_created' | 'appointment_set' | 'sales_meeting' | 'sale_closed';
type CoachingActivityKey = 'coaching_individual_attended' | 'coaching_group_attended' | 'coaching_peer_circles_attended' | 'coaching_seminar_attended';
type ActivityKey = ProspectActivityKey | CoachingActivityKey;

const ACTIVITY_TO_FIELD: Record<ActivityKey, keyof PointConfig> = {
  prospect_created: 'prospectBasicInfo',
  appointment_set: 'appointmentCompleted',
  sales_meeting: 'salesMeetingCompleted',
  sale_closed: 'salesSuccessful',
  coaching_individual_attended: 'coachingIndividual',
  coaching_group_attended: 'coachingGroup',
  coaching_peer_circles_attended: 'coachingPeerCircles',
  coaching_seminar_attended: 'coachingSeminar',
};

const FIELD_TO_ACTIVITY: Partial<Record<keyof PointConfig, ActivityKey>> = {
  prospectBasicInfo: 'prospect_created',
  appointmentCompleted: 'appointment_set',
  salesMeetingCompleted: 'sales_meeting',
  salesSuccessful: 'sale_closed',
  coachingIndividual: 'coaching_individual_attended',
  coachingGroup: 'coaching_group_attended',
  coachingPeerCircles: 'coaching_peer_circles_attended',
  coachingSeminar: 'coaching_seminar_attended',
};

/** The API takes whole numbers of 1 or more. */
const isValidPoints = (value: number) => Number.isInteger(value) && value >= 1;

const PROSPECT_FIELDS = [
  { key: 'prospectBasicInfo', label: 'Add prospect basic info' },
  { key: 'appointmentCompleted', label: 'Appointment completed' },
  { key: 'salesMeetingCompleted', label: 'Sales meeting completed' },
  { key: 'salesSuccessful', label: 'Sale: successful' },
] as const;

const COACHING_FIELDS = [
  { key: 'coachingIndividual', label: 'Individual coaching' },
  { key: 'coachingGroup', label: 'Group coaching' },
  { key: 'coachingPeerCircles', label: 'Peer circles' },
  { key: 'coachingSeminar', label: 'Seminar' },
] as const;

// The API has no setting for these, so there is nothing to edit or save.
const SALES_FIELDS = [
  { key: 'salesIssuanceCertificate', label: 'Issuance certificate (per cert)' },
  { key: 'salesFYCt', label: 'FYCt (per RM1,000)' },
  { key: 'salesACE', label: 'ACE (per RM1,000)' },
] as const;

const SectionHeading: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <TableRow className="hover:bg-transparent">
    <th colSpan={3} scope="colgroup" className="px-4 pt-6 pb-2 text-left font-normal">
      <span className="block font-semibold">{title}</span>
      {children && <span className="block text-muted-foreground">{children}</span>}
    </th>
  </TableRow>
);

const PointsRow: React.FC<{ field: keyof PointConfig; label: string; value: number; onChange: (value: number) => void }> = ({ field, label, value, onChange }) => (
  <TableRow>
    <TableCell className="pl-4 whitespace-normal"><label htmlFor={`points-${field}`}>{label}</label></TableCell>
    <TableCell className="text-right text-muted-foreground tabular-nums">{DEFAULT_POINT_CONFIG[field]}</TableCell>
    <TableCell className="pr-4">
      {/* An emptied box reads as 0, which can't be saved, so it is shown empty. */}
      <Input id={`points-${field}`} type="number" min={1} step={1} inputMode="numeric" value={value || ''} onChange={e => onChange(Number(e.target.value))} aria-invalid={!isValidPoints(value)} className="ml-auto block w-20 [appearance:textfield] text-right tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
    </TableCell>
  </TableRow>
);

const LoadingRow: React.FC<{ label: string }> = ({ label }) => (
  <TableRow>
    <TableCell className="pl-4 whitespace-normal">{label}</TableCell>
    <TableCell />
    <TableCell className="pr-4"><Skeleton className="ml-auto h-9 w-20 pointer-coarse:h-11" /></TableCell>
  </TableRow>
);

// Inner component — all hooks live here so the Rules of Hooks are never violated
// by the outer role-guard returning null before hooks are called.
const AdminRewardsContent: React.FC = () => {
  // Prospect Management — from API
  const [prospectPoints, setProspectPoints] = useState<Pick<PointConfig, 'prospectBasicInfo' | 'appointmentCompleted' | 'salesMeetingCompleted' | 'salesSuccessful'>>({
    prospectBasicInfo: DEFAULT_POINT_CONFIG.prospectBasicInfo,
    appointmentCompleted: DEFAULT_POINT_CONFIG.appointmentCompleted,
    salesMeetingCompleted: DEFAULT_POINT_CONFIG.salesMeetingCompleted,
    salesSuccessful: DEFAULT_POINT_CONFIG.salesSuccessful,
  });
  const [savedProspectPoints, setSavedProspectPoints] = useState({ ...prospectPoints });

  // Personal Development (Coaching) — from API
  const [coachingPoints, setCoachingPoints] = useState<Pick<PointConfig, 'coachingIndividual' | 'coachingGroup' | 'coachingPeerCircles' | 'coachingSeminar'>>({
    coachingIndividual: DEFAULT_POINT_CONFIG.coachingIndividual,
    coachingGroup: DEFAULT_POINT_CONFIG.coachingGroup,
    coachingPeerCircles: DEFAULT_POINT_CONFIG.coachingPeerCircles,
    coachingSeminar: DEFAULT_POINT_CONFIG.coachingSeminar,
  });
  const [savedCoachingPoints, setSavedCoachingPoints] = useState({ ...coachingPoints });

  const [prospectLoading, setProspectLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSavingPoints, setIsSavingPoints] = useState(false);

  const fetchPointConfigs = () => {
    setProspectLoading(true);
    setLoadError(null);
    apiCall<{ success: boolean; data: PointConfigObject[] }>('/point-configs')
      .then(res => {
        if (!res.success) { setLoadError('Failed to load point configs.'); return; }
        const mappedProspect = { ...prospectPoints };
        const mappedCoaching = { ...coachingPoints };
        for (const item of res.data) {
          const field = ACTIVITY_TO_FIELD[item.activity as ActivityKey];
          if (!field) continue;
          if (field in mappedProspect) (mappedProspect as Record<string, number>)[field] = item.points;
          if (field in mappedCoaching) (mappedCoaching as Record<string, number>)[field] = item.points;
        }
        setProspectPoints(mappedProspect);
        setSavedProspectPoints(mappedProspect);
        setCoachingPoints(mappedCoaching);
        setSavedCoachingPoints(mappedCoaching);
      })
      .catch(err => setLoadError(err.message || 'Failed to load point configs.'))
      .finally(() => setProspectLoading(false));
  };

  useEffect(() => { fetchPointConfigs(); }, []);

  const hasProspectChanges =
    prospectPoints.prospectBasicInfo !== savedProspectPoints.prospectBasicInfo ||
    prospectPoints.appointmentCompleted !== savedProspectPoints.appointmentCompleted ||
    prospectPoints.salesMeetingCompleted !== savedProspectPoints.salesMeetingCompleted ||
    prospectPoints.salesSuccessful !== savedProspectPoints.salesSuccessful;

  const hasCoachingChanges =
    coachingPoints.coachingIndividual !== savedCoachingPoints.coachingIndividual ||
    coachingPoints.coachingGroup !== savedCoachingPoints.coachingGroup ||
    coachingPoints.coachingPeerCircles !== savedCoachingPoints.coachingPeerCircles ||
    coachingPoints.coachingSeminar !== savedCoachingPoints.coachingSeminar;

  const handleUpdateProspectPoint = (key: keyof typeof prospectPoints, value: number) => {
    setProspectPoints(prev => ({ ...prev, [key]: value }));
  };

  const handleUpdateCoachingPoint = (key: keyof typeof coachingPoints, value: number) => {
    setCoachingPoints(prev => ({ ...prev, [key]: value }));
  };

  const handleSavePoints = async () => {
    if (![...Object.values(prospectPoints), ...Object.values(coachingPoints)].every(isValidPoints)) {
      setSaveError('Points must be whole numbers of 1 or more.');
      return;
    }
    setSaveError(null);
    setIsSavingPoints(true);
    try {
      const prospectKeys = Object.keys(prospectPoints) as (keyof typeof prospectPoints)[];
      const coachingKeys = Object.keys(coachingPoints) as (keyof typeof coachingPoints)[];
      const allChanges = [
        ...prospectKeys
          .filter(key => prospectPoints[key] !== savedProspectPoints[key])
          .map(key => ({ field: key as keyof PointConfig, points: prospectPoints[key] })),
        ...coachingKeys
          .filter(key => coachingPoints[key] !== savedCoachingPoints[key])
          .map(key => ({ field: key as keyof PointConfig, points: coachingPoints[key] })),
      ];
      await Promise.all(
        allChanges.map(({ field, points }) => {
          const activity = FIELD_TO_ACTIVITY[field]!;
          return apiCall(`/point-configs/${activity}`, { method: 'PUT', data: { points } });
        })
      );
      setSavedProspectPoints({ ...prospectPoints });
      setSavedCoachingPoints({ ...coachingPoints });
      toast.success('Points saved');
    } catch (e) {
      setSaveError(withReference('Failed to save some point values. Please try again.', e));
    } finally {
      setIsSavingPoints(false);
    }
  };

  const hasChanges = hasProspectChanges || hasCoachingChanges;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Rewards System Configuration" description="Set how many points each activity earns." />

      {loadError ? (
        <LoadError title="Point values didn't load" onRetry={fetchPointConfigs}>{loadError}</LoadError>
      ) : (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>Point values per action</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Activity</TableHead>
                  <TableHead className="text-right">Default</TableHead>
                  <TableHead className="w-28 pr-4 text-right">Points</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <SectionHeading title="Prospect management" />
                {PROSPECT_FIELDS.map(({ key, label }) => prospectLoading
                  ? <LoadingRow key={key} label={label} />
                  : <PointsRow key={key} field={key} label={label} value={prospectPoints[key]} onChange={v => handleUpdateProspectPoint(key, v)} />)}
              </TableBody>
              <TableBody>
                <SectionHeading title="Personal development" />
                {COACHING_FIELDS.map(({ key, label }) => prospectLoading
                  ? <LoadingRow key={key} label={label} />
                  : <PointsRow key={key} field={key} label={label} value={coachingPoints[key]} onChange={v => handleUpdateCoachingPoint(key, v)} />)}
              </TableBody>
              <TableBody>
                <SectionHeading title="Sales completion">Not used yet, so these can't be changed.</SectionHeading>
                {SALES_FIELDS.map(({ key, label }) => (
                  <TableRow key={key} className="text-muted-foreground">
                    <TableCell className="h-13 pl-4 whitespace-normal">{label}</TableCell>
                    <TableCell className="text-right tabular-nums">{DEFAULT_POINT_CONFIG[key]}</TableCell>
                    <TableCell className="pr-4 text-right">Not used</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
          <CardFooter className="flex-wrap justify-end gap-x-4 gap-y-2">
            {saveError ? <FieldError>{saveError}</FieldError> : hasChanges && !isSavingPoints && <p role="status" className="text-sm text-muted-foreground">Changes not saved yet</p>}
            <Button onClick={handleSavePoints} disabled={!hasChanges || isSavingPoints || prospectLoading}>{isSavingPoints ? 'Saving…' : 'Save points'}</Button>
          </CardFooter>
        </Card>
      )}
    </div>
  );
};

// Thin role-guard wrapper. Returning null here (before any hooks) is safe because
// AdminRewardsContent owns all of its own hooks unconditionally.
const AdminRewards: React.FC = () => {
  const { currentUser } = useAuth();
  if (!currentUser || currentUser.role !== UserRole.ADMIN) return null;
  return <AdminRewardsContent />;
};

export default AdminRewards;
