import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import Import from '../../pages/Import';
import { AuthProvider } from '../../context/AuthContext';
import { DataProvider } from '../../context/DataContext';

const REFERENCE = 'SALES-REPORT-20260502143022873';
const STORAGE_URL = 'https://reports-bucket.test/';

/** Mocks the whole upload and records the order of the calls. */
function mockUpload({ submitStatus = 202, job = {}, maxBytes = 1024 }: { submitStatus?: number; job?: object; maxBytes?: number } = {}) {
  const calls: string[] = [];
  const seen: { start?: unknown; storageAuth?: string | null; storageFields?: string[] } = {};
  server.use(
    http.get('/api/sales-reports/uploads', () => HttpResponse.json({ success: true, data: [] })),
    http.get('/api/sales-reports', () => HttpResponse.json({ success: true, data: [] })),
    http.post('/api/reports/jobs', async ({ request }) => {
      calls.push('start');
      seen.start = await request.json();
      return HttpResponse.json({
        success: true,
        data: { reference: REFERENCE, upload: { url: STORAGE_URL, fields: { key: 'k1', Policy: 'p1' } }, expiresAt: '2099-01-01T00:00:00Z', maxBytes },
      }, { status: 201 });
    }),
    http.post(STORAGE_URL, async ({ request }) => {
      calls.push('store');
      seen.storageAuth = request.headers.get('Authorization');
      seen.storageFields = [...(await request.text()).matchAll(/; name="([^"]+)"/g)].map(m => m[1]);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`/api/reports/jobs/${REFERENCE}/submit`, () => {
      calls.push('submit');
      return submitStatus === 202
        ? HttpResponse.json({ success: true, data: { reference: REFERENCE } }, { status: 202 })
        : HttpResponse.json({ message: 'ETL is not configured' }, { status: submitStatus });
    }),
    http.get(`/api/reports/jobs/${REFERENCE}`, () => {
      calls.push('poll');
      return HttpResponse.json({ success: true, data: { reference: REFERENCE, ...job } });
    }),
  );
  return { calls, seen };
}

async function uploadFile() {
  loginAs('admin');
  const { container } = render(
    <MemoryRouter><AuthProvider><DataProvider><Import /></DataProvider></AuthProvider></MemoryRouter>
  );
  await userEvent.click(await screen.findByRole('tab', { name: /sales report/i }));
  const input = container.querySelector<HTMLInputElement>('input[type="file"][accept=".xlsx"]')!;
  await userEvent.upload(input, new File(['data'], 'May 2026.xlsx'));
  await userEvent.click(screen.getByRole('button', { name: /upload & process/i }));
}

describe('Import — prospects', () => {
  const HEADERS = 'ID,Name,Phone,Group/Agent,Outcome,Reason,Product,Amount,Date';

  async function importRows(...rows: string[]) {
    loginAs('admin');
    const { container } = render(
      <MemoryRouter><AuthProvider><DataProvider><Import /></DataProvider></AuthProvider></MemoryRouter>
    );
    await userEvent.click(await screen.findByRole('tab', { name: 'Prospects' }));
    const input = container.querySelector<HTMLInputElement>('input[type="file"][accept=".csv"]')!;
    await userEvent.upload(input, new File([[HEADERS, ...rows].join('\n')], 'prospects.csv', { type: 'text/csv' }));
  }

  it('says how many records were saved, and why a row was skipped', async () => {
    const saved: unknown[] = [];
    server.use(http.put('/api/prospects/:id', ({ params }) => { saved.push(params.id); return HttpResponse.json({ success: true, data: {} }); }));
    await importRows('p1,Ali Baba,+60123456789,a1,SUCCESSFUL,,Life,5000,2023-10-01', '', 'p2,,+60123456789,a1,,,,,');

    expect(await screen.findByText('1 record imported')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Row 4 Missing: Name.' })).toBeInTheDocument();
    expect(saved).toEqual(['p1']);
  });

  it('says the import failed when the API refuses a record', async () => {
    server.use(http.put('/api/prospects/:id', () => HttpResponse.json({ message: 'Prospect not found.' }, { status: 404 })));
    await importRows('p1,Ali Baba,+60123456789,a1,SUCCESSFUL,,Life,5000,2023-10-01');

    expect(await screen.findByRole('alert')).toHaveTextContent('Prospect not found.');
    expect(screen.queryByText(/imported$/)).not.toBeInTheDocument();
  });
});

describe('Import — sales report upload', () => {
  it('starts the job, stores the file, submits it, then shows the result', async () => {
    const { calls, seen } = mockUpload({
      job: { status: 'completed', result: { batchId: 'b1', processed: 41, skipped: 1, errors: [{ agentCode: 'T1', reason: 'Unknown agent code' }] } },
    });
    await uploadFile();

    expect(await screen.findByText(/41 rows imported/)).toBeInTheDocument();
    expect(screen.getByText('Unknown agent code')).toBeInTheDocument();
    expect(calls).toEqual(['start', 'store', 'submit', 'poll']);
    expect(seen.start).toMatchObject({ fileName: 'May 2026.xlsx', reportYear: expect.any(Number), reportMonth: expect.any(Number) });
    // Storage refuses an Authorization header, and ignores fields that come after the file.
    expect(seen.storageAuth).toBeNull();
    expect(seen.storageFields).toEqual(['key', 'Policy', 'file']);
  });

  it('shows the reason when the ETL refuses the job', async () => {
    const { calls } = mockUpload({ submitStatus: 502 });
    await uploadFile();
    expect(await screen.findByText('ETL is not configured')).toBeInTheDocument();
    expect(calls).toEqual(['start', 'store', 'submit']);
  });

  it('shows the reason when processing fails', async () => {
    mockUpload({ job: { status: 'failed', error_message: 'Sheet "Agents" is missing' } });
    await uploadFile();
    expect(await screen.findByText('Sheet "Agents" is missing')).toBeInTheDocument();
  });

  it('says the upload history failed to load, not that it is empty', async () => {
    mockUpload();
    server.use(http.get('/api/sales-reports/uploads', () => HttpResponse.json({ message: 'boom' }, { status: 500 })));
    loginAs('admin');
    render(<MemoryRouter><AuthProvider><DataProvider><Import /></DataProvider></AuthProvider></MemoryRouter>);
    await userEvent.click(await screen.findByRole('tab', { name: /sales report/i }));
    expect(await screen.findByText("Upload history didn't load")).toBeInTheDocument();
    expect(screen.queryByText(/no uploads yet/i)).not.toBeInTheDocument();
  });

  it('takes a dropped file', async () => {
    mockUpload();
    loginAs('admin');
    render(<MemoryRouter><AuthProvider><DataProvider><Import /></DataProvider></AuthProvider></MemoryRouter>);
    await userEvent.click(await screen.findByRole('tab', { name: /sales report/i }));
    fireEvent.drop(screen.getByText('Drop your Excel file here'), { dataTransfer: { files: [new File(['data'], 'June 2026.xlsx')] } });
    expect(screen.getByText('June 2026.xlsx')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /upload & process/i })).toBeEnabled();
  });

  it('does not store a file over the size limit', async () => {
    const { calls } = mockUpload({ maxBytes: 2 });
    await uploadFile();
    expect(await screen.findByText(/file is too large/i)).toBeInTheDocument();
    expect(calls).toEqual(['start']);
  });
});
