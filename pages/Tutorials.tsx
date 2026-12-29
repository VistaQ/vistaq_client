import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/PageHeader';

type TutorialItem = {
    title: string;
    description: string;
    url?: string;
    page?: string;
};

const AGENT_TUTORIALS: TutorialItem[] = [
    {
        title: 'First-time registration',
        description: 'A step-by-step walkthrough for registering your VistaQ account for the very first time.',
        url: 'https://app.tango.us/app/workflow/1--First-Time-Register-in-VistaQ-264e0bceafb84974869ca5138d27f557',
    },
    {
        title: 'Sign in to VistaQ',
        description: 'Learn how to sign in to your VistaQ account quickly and securely.',
        url: 'https://app.tango.us/app/workflow/2--Sign-In-to-VistaQ-f6b57657639049d88a1a456748ccb70a',
    },
    {
        title: 'Introduction to VistaQ',
        description: 'Get an overview of the VistaQ platform and learn how to navigate its key features as an agent.',
        url: 'https://app.tango.us/app/workflow/Agent-Introduction-to-VistaQ-8c46ffa4ce8c4fc890dfa73e40529921',
    },
    {
        title: 'Add a prospect',
        description: 'Learn how to add and manage prospects within the VistaQ Prospects module.',
        url: 'https://app.tango.us/app/workflow/5--Add-a-Prospect-in-VistaQ-113f6f2b361d4fde8aa730223ee6faec',
    },
    {
        title: 'Set an appointment and send an invite',
        description: 'Discover how to schedule appointments and send calendar invites to your prospects.',
        url: 'https://app.tango.us/app/workflow/6--Set-Appointment-and-Send-Invite-in-VistaQ-e710bf1243b44a05b6e39d4696eccb32',
    },
    {
        title: 'Update a prospect\'s status',
        description: 'Keep your pipeline up to date by recording sales outcomes and updating prospect statuses.',
        url: 'https://app.tango.us/app/workflow/7--Update-Prospect-Status-and-Sales-Outcome-in-VistaQ-fdaebb056e2041639ce9b8c872036255',
    },
    {
        title: 'Export prospects to Excel',
        description: 'Export your full prospect list to an Excel file for offline review or reporting.',
        url: 'https://app.tango.us/app/workflow/Export-Prospects-to-Excel-from-VistaQ-7d7d909d6dd64605ac4391ce0636ac52',
    },
    {
        title: 'FAQ and support enquiry',
        description: 'Find answers to common questions and learn how to submit a support enquiry in VistaQ.',
        url: 'https://app.tango.us/app/workflow/FAQ-and-Support-Enquiries-on-VistaQ-25cdecb8740647e58a5a8c2b31db646b',
    },
    {
        title: 'Join a coaching session',
        description: 'Learn how to browse, register, and join coaching sessions available to you in VistaQ.',
        url: 'https://app.tango.us/app/workflow/Join-VistaQ-Coaching-Sessions-e549981714024e3bbce57b8c9a6c2c03',
    },
    {
        title: 'View events in the calendar',
        description: 'See how to view upcoming events and get details directly from your VistaQ calendar.',
        url: 'https://app.tango.us/app/workflow/View-Event-Details-in-your-Calendar-a71bd1dcec3a45f884d0102d160e09fe',
    },
    {
        title: 'My points',
        description: 'Track your earned points and understand how activities contribute to your rewards score.',
        url: 'https://app.tango.us/app/workflow/View-Your-Points-in-VistaQ-d43ec1190c4241af97f6389733c910d6',
    },
    {
        title: 'Leaderboard',
        description: 'Check where you stand against your peers on the VistaQ leaderboard rankings.',
        url: 'https://app.tango.us/app/workflow/View-VistaQ-Leaderboard-cc4f50af28eb4aeb976af742e97a1cc8',
    },
    {
        title: 'Closed sales in Prospects',
        description: 'Review your successful sales, total ACE, and product breakdown directly in Prospect Management — filter by "Successful" to see your closed deals.',
        url: 'https://app.tango.us/app/workflow/View-Your-Sales-in-VistaQ-32af57d2af914ad091827b030d651989',
    },
    {
        title: 'Add to home screen',
        description: 'Install VistaQ on your iPhone, iPad, or Android device for instant one-tap access — no App Store required.',
        page: 'add-to-home-screen',
    },
];

const GROUP_LEADER_TUTORIALS: TutorialItem[] = [
    {
        title: 'Create a Peer Circle session',
        description: 'Learn how to create and manage a Peer Circle coaching session for your group members.',
        url: 'https://app.tango.us/app/workflow/Create-VistaQ-Peer-Circle-Session-for-your-Group-95dc9eb4efd54733af2498bf36ce1d5b',
    },
    {
        title: 'View group progress',
        description: "See how to monitor your group's overall performance and individual progress in VistaQ.",
        url: 'https://app.tango.us/app/workflow/View-Group-Progress-in-VistaQ-7244b92c53ca4ae887f9e54b82945547',
    },
];

const TutorialList: React.FC<{ title: string; tutorials: TutorialItem[] }> = ({ title, tutorials }) => {
    // The link covers its whole row. "Open" is only there to be seen.
    const linkClass = 'font-medium outline-none after:absolute after:inset-0 after:rounded-lg group-hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50';
    return (
        <Card>
            <CardHeader>
                <CardTitle role="heading" aria-level={2}>{title}</CardTitle>
            </CardHeader>
            <CardContent>
                <ul className="-my-1 divide-y">
                    {tutorials.map((tutorial) => {
                        const Arrow = tutorial.url ? ArrowUpRight : ArrowRight;
                        return (
                            <li key={tutorial.title} className="group relative flex items-center gap-4 py-3">
                                <div className="min-w-0 flex-1">
                                    <h3>
                                        {tutorial.url
                                            ? <a href={tutorial.url} target="_blank" rel="noopener noreferrer" className={linkClass}>{tutorial.title}<span className="sr-only"> (opens in a new tab)</span></a>
                                            : <Link to={`/${tutorial.page!}`} className={linkClass}>{tutorial.title}</Link>}
                                    </h3>
                                    <p className="mt-0.5 text-muted-foreground">{tutorial.description}</p>
                                </div>
                                <span aria-hidden className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">Open <Arrow className="size-4" /></span>
                            </li>
                        );
                    })}
                </ul>
            </CardContent>
        </Card>
    );
};

const Tutorials: React.FC = () => {
    const { currentUser } = useAuth();
    const isGroupLeader = currentUser?.role === UserRole.GROUP_LEADER;

    return (
        <div className="flex max-w-3xl flex-col gap-6">
            <PageHeader title="Tutorials" description="Step-by-step guides to help you get the most out of VistaQ. Tango guides open in a new tab." />
            <TutorialList title="Agent guides" tutorials={AGENT_TUTORIALS} />
            {isGroupLeader && <TutorialList title="Group leader guides" tutorials={GROUP_LEADER_TUTORIALS} />}
        </div>
    );
};

export default Tutorials;
