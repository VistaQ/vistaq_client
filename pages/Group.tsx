import React, { useState, useEffect } from "react";
import { createSearchParams, Link, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { ChevronRight, Layers, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useData } from "../context/DataContext";
import { AgentStats, GroupDetailStats, GroupStats, UserRole } from "../types";
import { apiCall, type Failure } from "../services/apiClient";
import { formatNumber, formatRM } from "../utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/PageHeader";
import { PersonAvatar } from "@/components/app/PersonAvatar";
import { SearchInput } from "@/components/app/SearchInput";
import { Stat, StatStrip } from "@/components/app/StatStrip";
import { EmptyState, LoadError } from "@/components/app/states";
import { cn } from "@/lib/utils";

type RowParams = { g?: string; agent?: string };

const toSearch = (params: RowParams) => `?${createSearchParams(params as Record<string, string>)}`;
const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

/** ACS: the average size of a case. A dash when nothing has closed yet. */
const formatACS = (ace: number, noc: number) => (noc > 0 ? formatRM(ace / noc) : "–");

interface YearFigures { prospects: number; appointments: number; meetings: number; noc: number; ace: number }

/** The same six figures, in the same order, for a group and for one agent. */
const yearStats = (y: YearFigures | null): Stat[] => [
  { label: "ACE", value: y && formatRM(y.ace) },
  { label: "Closed sales (NOC)", value: y && formatNumber(y.noc) },
  { label: "Average case (ACS)", value: y && formatACS(y.ace, y.noc) },
  { label: "Prospects", value: y && formatNumber(y.prospects) },
  { label: "Appointments", value: y && formatNumber(y.appointments) },
  { label: "Sales meetings", value: y && formatNumber(y.meetings) },
];

interface CompareRow extends YearFigures {
  id: string;
  name: string;
  params: RowParams;
  agents?: number;
  isPerson?: boolean;
  isMe?: boolean;
}

// Below md, prospects and sales move under the name. The rest are on the page the row opens.
const WIDE = "max-md:hidden";
const FIGURE = "text-right tabular-nums";
const HEAD = "h-auto py-2 align-bottom whitespace-normal text-muted-foreground";

/** Groups or agents, compared down a column. The whole row opens the group or agent. */
const CompareTable: React.FC<{ rows: CompareRow[]; heading: string; onOpen: (params: RowParams) => void }> = ({ rows, heading, onOpen }) => {
  const isGroups = rows.some(r => r.agents !== undefined);
  return (
    <Table>
      <TableHeader className={WIDE}>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className={cn(HEAD, "pl-4")}>{heading}</TableHead>
          <TableHead scope="col" className={cn(HEAD, "text-right")}>Prospects</TableHead>
          <TableHead scope="col" className={cn(HEAD, "text-right")}>Appointments</TableHead>
          <TableHead scope="col" className={cn(HEAD, "text-right")}>Sales meetings</TableHead>
          <TableHead scope="col" className={cn(HEAD, "text-right")}>Closed sales</TableHead>
          <TableHead scope="col" className={cn(HEAD, "text-right")}>ACE</TableHead>
          <TableHead scope="col" className={cn(HEAD, "text-right max-lg:hidden")}>ACS</TableHead>
          {isGroups && <TableHead scope="col" className={cn(HEAD, "text-right")}>Agents</TableHead>}
          <TableHead className="w-10"><span className="sr-only">Open</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(r => (
          <TableRow
            key={r.id}
            className={cn("cursor-pointer", r.isMe && "bg-secondary hover:bg-secondary")}
            // The name is the real link. This makes the rest of the row open the same page.
            onClick={e => { if (!(e.target as HTMLElement).closest("a")) onOpen(r.params); }}
          >
            <TableCell className="py-2.5 pl-4 whitespace-normal md:min-w-36">
              <div className="flex items-center gap-3">
                {r.isPerson && <PersonAvatar name={r.name} className={r.isMe ? "ring-1 ring-border" : undefined} />}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <Link to={toSearch(r.params)} className="font-medium wrap-anywhere hover:underline md:wrap-break-word">{r.name}</Link>
                    {r.isMe && <Badge>You</Badge>}
                  </div>
                  <p className="text-muted-foreground md:hidden">{plural(r.prospects, "prospect")}, {plural(r.noc, "sale")}</p>
                </div>
              </div>
            </TableCell>
            <TableCell className={cn(WIDE, FIGURE)}>{formatNumber(r.prospects)}</TableCell>
            <TableCell className={cn(WIDE, FIGURE)}>{formatNumber(r.appointments)}</TableCell>
            <TableCell className={cn(WIDE, FIGURE)}>{formatNumber(r.meetings)}</TableCell>
            <TableCell className={cn(WIDE, FIGURE)}>{formatNumber(r.noc)}</TableCell>
            <TableCell className={FIGURE}>
              <span className="font-semibold">{formatRM(r.ace)}</span>
              <p className="text-muted-foreground md:hidden">ACE</p>
            </TableCell>
            <TableCell className={cn("max-lg:hidden", FIGURE)}>{formatACS(r.ace, r.noc)}</TableCell>
            {r.agents !== undefined && <TableCell className={cn(WIDE, FIGURE)}>{formatNumber(r.agents)}</TableCell>}
            <TableCell className="w-10 pr-4 pl-1"><ChevronRight className="ml-auto size-4 text-muted-foreground" aria-hidden /></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};

const LoadingTitle: React.FC = () => <><Skeleton className="h-7 w-48" /><span className="sr-only">Loading</span></>;

const RowsSkeleton: React.FC = () => (
  <div className="flex flex-col gap-3 px-4 py-1">{[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-10 w-full" />)}</div>
);

const groupRow = (g: GroupStats): CompareRow => ({
  id: g.group_id,
  name: g.group_name,
  params: { g: g.group_id },
  prospects: g.ytd_prospects,
  appointments: g.ytd_appointments_set,
  meetings: g.ytd_sales_meetings,
  noc: g.ytd_sales_noc,
  ace: g.ytd_sales_ace,
  agents: g.ytd_agents_count,
});

const agentFigures = (a: AgentStats): YearFigures => ({
  prospects: a.ytd_prospects,
  appointments: a.ytd_appointments_set,
  meetings: a.ytd_sales_meetings,
  noc: a.ytd_sales_noc,
  ace: a.ytd_sales_ace,
});

const chartConfig = { value: { label: "This month", color: "var(--chart-1)" } } satisfies ChartConfig;

/** One agent's month so far, step by step. The figures above it are for the year. */
const MonthPipeline: React.FC<{ agent: AgentStats }> = ({ agent }) => {
  const steps = [
    { name: "Prospects", value: agent.mtd_prospects },
    { name: "Appointments", value: agent.mtd_appointments_set },
    { name: "Sales meetings", value: agent.mtd_sales_meetings },
    { name: "Closed sales", value: agent.mtd_sales_noc },
  ];
  const month = new Date().toLocaleString("en-GB", { month: "long", year: "numeric" });
  const isEmpty = steps.every(s => s.value === 0) && agent.mtd_sales_ace === 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>This month</CardTitle>
        <CardDescription>{month}{!isEmpty && <>, <span className="whitespace-nowrap tabular-nums">{formatRM(agent.mtd_sales_ace)}</span> ACE closed</>}</CardDescription>
      </CardHeader>
      <CardContent>
        {isEmpty ? <p className="py-6 text-muted-foreground">No activity recorded this month.</p> : (
          <ChartContainer
            config={chartConfig}
            role="img"
            aria-label={`Bar chart for ${month}. ${steps.map(s => `${s.name}: ${formatNumber(s.value)}`).join(". ")}.`}
            className="aspect-auto h-52 w-full"
          >
            <BarChart data={steps} layout="vertical" accessibilityLayer={false} margin={{ top: 0, right: 32, bottom: 0, left: 0 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" domain={[0, (max: number) => Math.max(max, 1)]} allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} tickFormatter={formatNumber} />
              <YAxis type="category" dataKey="name" width={124} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    hideIndicator
                    formatter={(value, _name, item) => (
                      <span className="tabular-nums">
                        {item.payload.name === "Closed sales"
                          ? `${plural(Number(value), "sale")}, ${formatRM(agent.mtd_sales_ace)} ACE`
                          : formatNumber(Number(value))}
                      </span>
                    )}
                  />
                }
              />
              <Bar dataKey="value" fill="var(--color-value)" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
                <LabelList dataKey="value" position="right" offset={8} fontSize={12} className="fill-foreground font-medium" formatter={v => formatNumber(Number(v))} />
              </Bar>
            </BarChart>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  );
};

/** Every group this person looks after. */
const GroupList: React.FC<{ onOpen: (params: RowParams) => void }> = ({ onOpen }) => {
  const { groupStats, groupStatsError, refetchGroupStats } = useData();
  const [isLoading, setIsLoading] = useState(true);

  const load = () => {
    setIsLoading(true);
    refetchGroupStats().finally(() => setIsLoading(false));
  };

  useEffect(load, []);

  const failed = groupStatsError && !isLoading;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Group Progress" description="This year so far. Open a group to see its agents." />
      {failed && <LoadError title={groupStats.length > 0 ? "These figures may be out of date" : "Group figures didn't load"} error={groupStatsError} onRetry={load} />}
      {groupStats.length > 0 ? (
        <Card className="py-0 md:pt-2"><CompareTable heading="Group" rows={groupStats.map(groupRow)} onOpen={onOpen} /></Card>
      ) : isLoading ? (
        <Card><RowsSkeleton /></Card>
      ) : !failed && (
        <Card><EmptyState icon={Layers} title="No groups to show">Groups you look after are listed here.</EmptyState></Card>
      )}
    </div>
  );
};

const Group: React.FC = () => {
  const { currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedAgentId = searchParams.get("agent");
  const trainerSelectedGroupId = searchParams.get("g");
  const [searchTerm, setSearchTerm] = useState("");

  const [groupDetailStats, setGroupDetailStats] = useState<GroupDetailStats | null>(null);
  const [groupDetailError, setGroupDetailError] = useState<Failure>(null);
  const [attempt, setAttempt] = useState(0);

  const isMultiGroupUser =
    currentUser?.role === UserRole.TRAINER ||
    currentUser?.role === UserRole.MASTER_TRAINER ||
    currentUser?.role === UserRole.ADMIN;

  const currentGroupId = isMultiGroupUser ? trainerSelectedGroupId : currentUser?.group_id;

  useEffect(() => {
    // Clear the last group first, so its figures never show under another group.
    setGroupDetailStats(null);
    setGroupDetailError(null);
    if (!currentGroupId) return;
    let isCurrent = true;
    apiCall(`/groups/${currentGroupId}/stats`)
      .then(res => {
        if (!isCurrent) return;
        if (res.data) setGroupDetailStats(res.data);
        else setGroupDetailError({});
      })
      .catch(error => {
        console.error("Failed to fetch group detail stats:", error);
        if (isCurrent) setGroupDetailError(error);
      });
    return () => { isCurrent = false; };
  }, [currentGroupId, attempt]);

  const open = (params: RowParams) => setSearchParams(params as Record<string, string>);

  if (isMultiGroupUser && !trainerSelectedGroupId) return <GroupList onOpen={open} />;

  if (!currentGroupId) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Group Progress" />
        <Card><EmptyState icon={Users} title="You are not assigned to any group" /></Card>
      </div>
    );
  }

  const isLoading = !groupDetailStats && !groupDetailError;
  const retry = () => setAttempt(n => n + 1);
  const ytd = groupDetailStats?.ytd;
  const groupName = groupDetailStats?.group_name ?? "Group Progress";
  const groupParams: RowParams = trainerSelectedGroupId ? { g: trainerSelectedGroupId } : {};

  const agents = [...(groupDetailStats?.agents ?? [])].sort((a, b) => b.ytd_sales_ace - a.ytd_sales_ace);

  // --- ONE AGENT ---
  if (selectedAgentId) {
    const agent = agents.find(a => a.agent_id === selectedAgentId);
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title={agent?.agent_name ?? (isLoading ? <LoadingTitle /> : groupDetailError ? "Agent" : "Agent not found")}
          description={agent && "This year so far"}
          back={{ label: groupDetailStats?.group_name ?? "Back to group", onClick: () => open(groupParams) }}
        />
        {groupDetailError && <LoadError title="This agent's figures didn't load" error={groupDetailError} onRetry={retry} />}
        {!isLoading && !groupDetailError && !agent && (
          <Card><EmptyState icon={Users} title="This agent isn't in the group">They may have moved to another group. Go back to pick someone else.</EmptyState></Card>
        )}
        {(isLoading || agent) && <StatStrip loading={isLoading} stats={yearStats(agent ? agentFigures(agent) : null)} />}
        {agent && <MonthPipeline agent={agent} />}
      </div>
    );
  }

  // --- ONE GROUP ---
  const query = searchTerm.trim().toLowerCase();
  const shown = agents.filter(a => a.agent_name.toLowerCase().includes(query));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={isLoading ? <LoadingTitle /> : groupName}
        description={ytd && `${plural(ytd.agents_count ?? 0, "agent")}, this year so far`}
        back={isMultiGroupUser ? { label: "All groups", onClick: () => open({}) } : undefined}
      />
      {groupDetailError ? <LoadError title="This group's figures didn't load" error={groupDetailError} onRetry={retry} /> : (
        <>
          <StatStrip
            loading={isLoading}
            stats={yearStats(ytd ? { prospects: ytd.prospects, appointments: ytd.appointments_set, meetings: ytd.sales_meetings, noc: ytd.sales_noc, ace: ytd.sales_ace } : null)}
          />
          <Card className="gap-3 pb-0">
            <CardHeader className="items-center max-sm:grid-cols-1!">
              <div>
                <CardTitle role="heading" aria-level={2}>Agents</CardTitle>
                <CardDescription>Highest ACE first</CardDescription>
              </div>
              {(isLoading || agents.length > 0) && (
                <CardAction className="self-center max-sm:col-start-1 max-sm:row-start-2 max-sm:mt-2 max-sm:w-full sm:w-64">
                  <SearchInput label="Search agents by name" placeholder="Search by name" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
                </CardAction>
              )}
            </CardHeader>
            {isLoading ? <div className="pb-4"><RowsSkeleton /></div>
              : agents.length === 0 ? <EmptyState icon={Users} title="No agents in this group yet" />
              : shown.length === 0 ? <EmptyState title={`No agent matches "${searchTerm.trim()}"`}>Check the spelling or search for part of the name.</EmptyState>
              : (
                <CompareTable
                  heading="Agent"
                  onOpen={open}
                  rows={shown.map(a => ({
                    ...agentFigures(a),
                    id: a.agent_id,
                    name: a.agent_name,
                    params: { ...groupParams, agent: a.agent_id },
                    isPerson: true,
                    isMe: a.agent_id === currentUser?.id,
                  }))}
                />
              )}
          </Card>
        </>
      )}
    </div>
  );
};

export default Group;
