import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';
import AdminRewards from '../../pages/AdminRewards';
import AdminUsers from '../../pages/AdminUsers';
import Dashboard from '../../pages/Dashboard';
import EventPublicPage from '../../pages/EventPublicPage';
import Login from '../../pages/Login';
import PointsHistory from '../../pages/PointsHistory';
import Profile from '../../pages/Profile';
import Prospects from '../../pages/Prospects';
import Signup from '../../pages/Signup';

const ID = 'JKZ1Lj8NKosEQOg=';

const fails = (method: 'get' | 'post' | 'put', path: string, { status = 500, id = ID } = {}) =>
  server.use(http[method](path, () => HttpResponse.json({ message: 'boom' }, { status, headers: { 'x-correlation-id': id } })));

function show(page: React.ReactElement, url = '/', path = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <AuthProvider>
        <DataProvider>
          <Routes><Route path={path} element={page} /></Routes>
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('The reference of a server error, on screens with their own words', () => {
  it('signing in', async () => {
    fails('post', '/api/auth/login', { status: 503 });
    show(<Login />);
    await userEvent.type(await screen.findByLabelText(/email address/i), 'person@test.com');
    await userEvent.click(screen.getByRole('button', { name: /email me a code/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`Our servers are experiencing issues. Please try again in a few minutes. Reference: ${ID}`);
  });

  it('loading the groups on signup', async () => {
    fails('get', '/api/public/groups');
    show(<Signup />);
    expect(await screen.findByText(`Could not load groups. Reference: ${ID}`)).toBeInTheDocument();
  });

  it('opening a public event', async () => {
    fails('get', '/api/events/:id/public');
    show(<EventPublicPage />, '/events/e1', '/events/:eventId');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(`Something went wrong. Please try again. Reference: ${ID}`);
    expect(alert).not.toHaveTextContent('Check your connection');
  });

  it('a page fed by the shared data', async () => {
    fails('get', '/api/prospects');
    loginAs('mdrt_stars_agent');
    show(<Prospects />);
    expect(await screen.findByText("Your prospects didn't load")).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(`Reference: ${ID}`);
  });

  it('one message for several failed requests lists every reference once', async () => {
    fails('get', '/api/dashboard/stats', { id: 'first=' });
    fails('get', '/api/sales-reports', { id: 'second=' });
    fails('get', '/api/groups/stats', { id: 'first=' });
    loginAs('admin');
    show(<Dashboard />);
    const title = await screen.findByText("Some figures didn't load");
    expect(await screen.findByText(/Reference: first=, second=$/)).toBeInTheDocument();
    expect(title.closest('[role="alert"]')).toHaveTextContent('Missing figures show as a dash, not as zero. Reference: first=, second=');
  });

  it('a list that loads two things at once', async () => {
    fails('get', '/api/groups');
    loginAs('admin');
    show(<AdminUsers />);
    expect(await screen.findByText("Group names didn't load")).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(`Users are listed without their group. Reference: ${ID}`);
  });

  it('a note beside a field', async () => {
    fails('get', '/api/groups');
    loginAs('mdrt_stars_agent');
    show(<Profile />);
    expect(await screen.findByText(`Your group didn't load. Reference: ${ID}`)).toBeInTheDocument();
  });

  it('a save', async () => {
    fails('put', '/api/point-configs/:activity');
    loginAs('admin');
    show(<AdminRewards />);
    const points = (await screen.findAllByRole('spinbutton'))[0];
    await userEvent.clear(points);
    await userEvent.type(points, '41');
    await userEvent.click(screen.getByRole('button', { name: /save points/i }));
    expect(await screen.findByText(`Failed to save some point values. Please try again. Reference: ${ID}`)).toBeInTheDocument();
  });
});

describe('The reference of a server error, on screens that show the message of the API client', () => {
  it('appears once', async () => {
    fails('get', '/api/agent-points');
    loginAs('mdrt_stars_agent');
    show(<PointsHistory />);
    expect(await screen.findByText("Your points didn't load")).toBeInTheDocument();
    expect(screen.getByRole('alert').textContent?.match(/Reference:/g)).toHaveLength(1);
  });
});

describe('Failures without a reference', () => {
  it('a refused call keeps the advice it had', async () => {
    fails('get', '/api/prospects', { status: 403 });
    loginAs('mdrt_stars_agent');
    show(<Prospects />);
    expect(await screen.findByRole('alert')).toHaveTextContent("Your prospects didn't load");
    expect(screen.getByRole('alert')).toHaveTextContent('Check your connection and try again.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Reference');
  });

  it('no connection at all still says to check it', async () => {
    server.use(http.get('/api/prospects', () => HttpResponse.error()));
    loginAs('mdrt_stars_agent');
    show(<Prospects />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your connection and try again.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Reference');
  });
});
