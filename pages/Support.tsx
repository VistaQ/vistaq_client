import React, { useState } from 'react';
import emailjs from '@emailjs/browser';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { UserRole, getRoleLabel } from '../types';
import { cn } from '@/lib/utils';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/app/PageHeader';
import { EmptyState } from '@/components/app/states';

const ADMIN_FAQS = [
    {
        question: 'How do I add or remove users?',
        answer: 'Go to the User Management page from the sidebar. Click "Add user" to add a new user, or select an existing user to edit their details or deactivate their account. Only Admin users can create or remove accounts.',
    },
    {
        question: 'How do I create and manage groups?',
        answer: 'Navigate to Group Management from the sidebar. You can create a new group, assign a group leader, and add or remove members. Group assignments determine what data each agent and trainer can see.',
    },
    {
        question: 'How do I change how many points each activity earns?',
        answer: 'Go to Rewards Config from the sidebar. Change the points for each prospect, coaching or sales activity, then click "Save points". The levels on My Points, and the points each one needs, are fixed and can\'t be changed in the app.',
    },
    {
        question: 'How do users sign in?',
        answer: 'VistaQ has no passwords. On the Login screen, users enter their email address and then the one-time code we email them. If someone cannot sign in, check in the User Management page that their email address is correct and their account is active.',
    },
    {
        question: 'How do I view system-wide reports?',
        answer: 'The Reports page is accessible from the sidebar. As an Admin, you can see all agents across all groups. Use the Group and Outcome filters to drill down into specific segments.',
    },
    {
        question: 'I\'m experiencing a technical issue — what should I do?',
        answer: 'First, try refreshing the page. If the issue persists, sign out and sign back in. If the problem continues, submit a support enquiry using the form below with as much detail as possible.',
    },
];

const MASTER_TRAINER_FAQS = [
    {
        question: 'How do I view performance across all groups?',
        answer: 'Your Dashboard provides a company-wide overview including total prospects, appointments, and revenue across all groups. Use the Group Progress page for a detailed breakdown by group.',
    },
    {
        question: 'How do I compare group rankings?',
        answer: 'Navigate to the Leaderboard page and select the Group tab. Groups are ranked by aggregated member points. Switch between "This month" and "This year" for monthly and yearly views.',
    },
    {
        question: 'How do I monitor coaching session attendance?',
        answer: 'On the Coaching page, select "Attendance" on any session. You can see who joined, who did not attend, and when the session took place.',
    },
    {
        question: 'How do I access reports for all trainers and groups?',
        answer: 'The Reports page shows all closed sales across every group in scope. Use the Group filter to isolate a specific group, and the Outcome filter to focus on won, lost, or KIV records.',
    },
    {
        question: 'How do I view the company-wide leaderboard?',
        answer: 'Navigate to the Leaderboard page. As a Master Trainer you have visibility across all agents. Switch between "This month" and "This year" to change the scoring period.',
    },
    {
        question: 'How do I manage events that span multiple groups?',
        answer: 'Go to the Calendar page and create a new event. Events are visible to all groups by default. You can specify dates, locations, and descriptions for each event.',
    },
    {
        question: 'I\'m experiencing a technical issue — what should I do?',
        answer: 'First, try refreshing the page. If the issue persists, sign out and sign back in. If the problem continues, submit a support enquiry using the form below with as much detail as possible.',
    },
];

const TRAINER_FAQS = [
    {
        question: 'How do I create a coaching session?',
        answer: 'Go to the Coaching page and click "Create session". Fill in the session type, date, time, and duration. Once saved, agents within your group will be able to see and join the session.',
    },
    {
        question: 'How do I track attendance for my sessions?',
        answer: 'On the Coaching page, select "Attendance" on any session. It shows each participant\'s status: Joined, Invited or, after the join window has closed, Did not attend.',
    },
    {
        question: 'How do I view my group\'s performance?',
        answer: 'The Group Progress page provides a breakdown of each agent\'s activity, including prospects added, appointments completed, and sales outcomes. Use the date filters to narrow down the view.',
    },
    {
        question: 'How do I schedule a company event or meetup?',
        answer: 'Navigate to the Calendar page and click "Create event". Enter the event details including title, date, time, and location. Events are visible to all members in your group.',
    },
    {
        question: 'How do I cancel or edit a coaching session?',
        answer: 'On the Coaching page, locate the session and open the menu beside its Attendance button. You can update session details or cancel it. Edits and cancellations are only available up to 1 hour before the session start time.',
    },
    {
        question: 'How do I see which agents haven\'t joined a session?',
        answer: 'After a session\'s join window has closed, select "Attendance" on it. Agents who did not join within the window show as "Did not attend".',
    },
    {
        question: 'I\'m experiencing a technical issue — what should I do?',
        answer: 'First, try refreshing the page. If the issue persists, sign out and sign back in. If the problem continues, submit a support enquiry using the form below with as much detail as possible.',
    },
];

const GROUP_LEADER_FAQS = [
    {
        question: 'How do I create a coaching or Peer Circle session?',
        answer: 'Go to the Coaching page and click "Create session". As a Group Leader you can create all session types including Peer Circles. Fill in the details and save — your agents will be able to see and join the session.',
    },
    {
        question: 'How do I view my team\'s attendance?',
        answer: 'On the Coaching page, select "Attendance" on any session. It shows each agent\'s status: Joined, Invited or, once the join window has closed, Did not attend.',
    },
    {
        question: 'How do I track my agents\' prospect activity?',
        answer: 'The Group Progress page gives you a breakdown of each agent\'s activity including prospects added, appointments completed, and sales outcomes. You can filter by date range.',
    },
    {
        question: 'How do I view the leaderboard for my group?',
        answer: 'Navigate to the Leaderboard page. Your group\'s agents are ranked by total points. Switch between "This month" and "This year" for different scoring periods. The Group tab shows overall group rankings.',
    },
    {
        question: 'How do I manage my own prospects?',
        answer: 'Go to the Prospects page from the sidebar. You can add new prospects, update their stages, log appointments, and record sales outcomes from your own prospect cards.',
    },
    {
        question: 'What is my Agent Code and where can I find it?',
        answer: 'Your Agent Code was assigned at the time of registration. If you have forgotten it, please contact your administrator — Agent Codes can only be viewed or changed by an Admin.',
    },
    {
        question: 'I\'m experiencing a technical issue — what should I do?',
        answer: 'First, try refreshing the page. If the issue persists, sign out and sign back in. If the problem continues, submit a support enquiry using the form below with as much detail as possible.',
    },
];

const AGENT_FAQS = [
    {
        question: 'How do I add a new prospect?',
        answer: 'Go to the Prospects page from the sidebar and click "Add prospect". Fill in the prospect\'s name, contact number, and current stage. Your prospects are private to your account.',
    },
    {
        question: 'What is my Agent Code and where can I find it?',
        answer: 'Your Agent Code was assigned at registration. If you have forgotten it, contact your group leader or administrator — Agent Codes can only be viewed or reset by an Admin.',
    },
    {
        question: 'How do I join a coaching session?',
        answer: 'Go to the Coaching page. Sessions show a "Join session" button that becomes active 15 minutes before the session starts and closes 15 minutes after it ends. You must join within this window to be marked as attended.',
    },
    {
        question: 'How do I view my points and badge level?',
        answer: 'Navigate to the My Points page from the sidebar. You will see your total points, current badge tier, progress towards the next badge, and a breakdown by activity category.',
    },
    {
        question: 'How do I update a prospect\'s appointment or sales details?',
        answer: 'Open the Prospects page and click on a prospect to open their card. From there you can update their appointment status, log a sales meeting outcome, and record products sold.',
    },
    {
        question: 'How do I join or change my group?',
        answer: 'Groups are assigned by your administrator. If you need to change groups, contact your Admin — group changes cannot be made from within the app.',
    },
    {
        question: 'How do I sign in?',
        answer: 'Enter your registered email on the Login screen and we will email you a one-time code. Type the code in to sign in. There is no password to remember. If the code does not arrive within a few minutes, check your spam folder, then select "Send a new code". Only the newest code works.',
    },
    {
        question: 'I\'m experiencing a technical issue — what should I do?',
        answer: 'First, try refreshing the page. If the issue persists, sign out and sign back in. If the problem continues, submit a support enquiry using the form below with as much detail as possible.',
    },
];

const getFaqsForRole = (role?: string): { question: string; answer: string }[] => {
    switch (role) {
        case UserRole.ADMIN:          return ADMIN_FAQS;
        case UserRole.MASTER_TRAINER: return MASTER_TRAINER_FAQS;
        case UserRole.TRAINER:        return TRAINER_FAQS;
        case UserRole.GROUP_LEADER:   return GROUP_LEADER_FAQS;
        default:                      return AGENT_FAQS;
    }
};

const PROBLEM_TYPES = [
    'Sign-in Issue',
    'Account Setup or Registration',
    'Agent Code or Group Query',
    'Data / Records Error',
    'Technical Bug or Error',
    'Events & Meetups Query',
    'Privacy or Data Request',
    'Other',
];

const Support: React.FC = () => {
    const { currentUser } = useAuth();
    const faqs = getFaqsForRole(currentUser?.role);

    // Form state
    const [name, setName] = useState(currentUser?.name || '');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState(currentUser?.email || '');
    const [problemType, setProblemType] = useState('');
    const [message, setMessage] = useState('');
    const [loading, setLoading] = useState(false);
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');

    // Sync form pre-fills when currentUser loads asynchronously (e.g. from localStorage restore)
    React.useEffect(() => {
        if (currentUser?.name && !name) setName(currentUser.name);
        if (currentUser?.email && !email) setEmail(currentUser.email);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!name.trim() || !phone.trim() || !email.trim() || !problemType || !message.trim()) {
            setError('Please fill in all fields before submitting.');
            return;
        }

        const serviceId = import.meta.env.VITE_EMAILJS_SERVICE_ID;
        const adminTemplateId = import.meta.env.VITE_EMAILJS_TEMPLATE_SUPPORT_ADMIN_ID;
        const replyTemplateId = import.meta.env.VITE_EMAILJS_TEMPLATE_SUPPORT_REPLY_ID;
        const publicKey = import.meta.env.VITE_EMAILJS_PUBLIC_KEY;

        if (!serviceId || !adminTemplateId || !replyTemplateId || !publicKey) {
            setError('Support email is not configured. Please contact us directly.');
            return;
        }

        setLoading(true);
        try {
            const templateParams = {
                from_name: name,
                name,
                from_email: email,
                email,
                reply_to: email,
                phone,
                problem_type: problemType,
                message,
            };

            // Admin notification — must succeed for enquiry to be counted
            await emailjs.send(serviceId, adminTemplateId, templateParams, { publicKey });

            // User confirmation reply — best-effort; don't fail the whole form if this errors
            emailjs.send(serviceId, replyTemplateId, templateParams, { publicKey })
                .catch(e => console.error('[Support] reply email failed:', e));

            setSubmitted(true);
        } catch (e) {
            console.error('[Support] admin notification failed:', e);
            setError('Failed to send your enquiry. Please try again or contact us directly.');
        } finally {
            setLoading(false);
        }
    };

    /** After a submit with gaps, each empty field is marked until it is filled in. */
    const missing = (value: string) => Boolean(error) && !value.trim();

    return (
        <div className={cn('flex max-w-3xl flex-col gap-6', !currentUser && 'mx-auto px-4 py-8')}>
            <PageHeader
                title="Support Centre"
                description="Find answers to common questions or send us an enquiry."
                back={currentUser ? undefined : { label: 'Back to login', to: '/login' }}
            />

            <Card>
                <CardHeader>
                    <CardTitle role="heading" aria-level={2}>Frequently asked questions</CardTitle>
                    {currentUser?.role && <CardDescription>For your role: {getRoleLabel(currentUser.role)}</CardDescription>}
                </CardHeader>
                <CardContent>
                    <Accordion type="single" collapsible>
                        {faqs.map(({ question, answer }) => (
                            <AccordionItem key={question} value={question}>
                                <AccordionTrigger className="gap-4 pointer-coarse:py-3">{question}</AccordionTrigger>
                                {/* h-auto: the shared component sets this box's height from a measurement of itself, which cuts the answer off. */}
                                <AccordionContent className="h-auto max-w-prose pr-8 pb-4 leading-relaxed text-muted-foreground">{answer}</AccordionContent>
                            </AccordionItem>
                        ))}
                    </Accordion>
                </CardContent>
            </Card>

            <Card>
                {submitted ? (
                    <CardContent role="status">
                        <EmptyState
                            icon={CircleCheck}
                            title="Enquiry submitted"
                            action={
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setSubmitted(false);
                                        setPhone('');
                                        setProblemType('');
                                        setMessage('');
                                        setError('');
                                    }}
                                >
                                    Submit another enquiry
                                </Button>
                            }
                        >
                            Thank you for reaching out. Our support team will be in touch with you shortly, usually within 1–2 business days.
                            A confirmation has been sent to <span className="font-medium break-all text-foreground">{email}</span>.
                        </EmptyState>
                    </CardContent>
                ) : (
                    <>
                        <CardHeader>
                            <CardTitle role="heading" aria-level={2}>Send a support enquiry</CardTitle>
                            <CardDescription>Can't find what you're looking for? Fill in the form and our support team will get back to you.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <form onSubmit={handleSubmit}>
                                <FieldGroup>
                                    <Field>
                                        <FieldLabel htmlFor="support-name">Full name</FieldLabel>
                                        <Input id="support-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" aria-invalid={missing(name)} />
                                    </Field>
                                    <div className="grid gap-5 sm:grid-cols-2">
                                        <Field>
                                            <FieldLabel htmlFor="support-phone">Phone number</FieldLabel>
                                            <Input id="support-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+60 12-345 6789" aria-invalid={missing(phone)} />
                                        </Field>
                                        <Field>
                                            <FieldLabel htmlFor="support-email">Email address</FieldLabel>
                                            <Input id="support-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" aria-invalid={missing(email)} />
                                        </Field>
                                    </div>
                                    <Field>
                                        <FieldLabel htmlFor="support-type">Type of problem</FieldLabel>
                                        <NativeSelect id="support-type" className="w-full" value={problemType} onChange={(e) => setProblemType(e.target.value)} aria-invalid={missing(problemType)}>
                                            <NativeSelectOption value="" disabled>Select the type of issue...</NativeSelectOption>
                                            {PROBLEM_TYPES.map((type) => <NativeSelectOption key={type} value={type}>{type}</NativeSelectOption>)}
                                        </NativeSelect>
                                    </Field>
                                    <Field>
                                        <FieldLabel htmlFor="support-message">Message</FieldLabel>
                                        <Textarea id="support-message" value={message} onChange={(e) => setMessage(e.target.value)} className="min-h-32" placeholder="Please describe your issue or question in as much detail as possible..." aria-invalid={missing(message)} />
                                    </Field>
                                    {error && (
                                        <Alert variant="destructive" className="border-transparent bg-destructive-soft">
                                            <CircleAlert aria-hidden />
                                            <AlertTitle>{error}</AlertTitle>
                                        </Alert>
                                    )}
                                    <div>
                                        <Button type="submit" disabled={loading}>{loading ? <><Spinner /> Submitting...</> : 'Submit enquiry'}</Button>
                                    </div>
                                </FieldGroup>
                            </form>
                        </CardContent>
                    </>
                )}
            </Card>
        </div>
    );
};

export default Support;
