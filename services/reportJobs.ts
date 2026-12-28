import { apiCall, type ApiError } from './apiClient';
import type { ReportJob } from '../types';

const POLL_INTERVAL_MS = 3_000;
const POLL_TIMEOUT_MS = 5 * 60_000;

interface ReportUploadTarget {
  reference: string;
  upload: { url: string; fields: Record<string, string> };
  maxBytes: number;
}

/**
 * Uploads a sales report and hands it to the ETL: create the job, post the file straight
 * to storage, then submit. Returns the job reference; processing carries on after that.
 */
export async function uploadReport(file: File, year: number, month: number): Promise<string> {
  if (!/.\.xlsx$/i.test(file.name)) throw new Error('Choose an Excel file that ends in .xlsx.');

  const { data: job } = await apiCall<{ data: ReportUploadTarget }>('/reports/jobs', {
    method: 'POST',
    data: { reportYear: year, reportMonth: month, fileName: file.name },
  });

  if (file.size > job.maxBytes) {
    throw new Error(`This file is too large. The limit is ${Math.floor(job.maxBytes / (1024 * 1024))} MB.`);
  }

  await postToStorage(job.upload, file);
  await apiCall(`/reports/jobs/${job.reference}/submit`, { method: 'POST' });
  return job.reference;
}

/** Not an API call: storage checks the signed fields, and rejects an Authorization header. */
async function postToStorage({ url, fields }: ReportUploadTarget['upload'], file: File): Promise<void> {
  const form = new FormData();
  Object.entries(fields).forEach(([name, value]) => form.append(name, value));
  form.append('file', file); // storage ignores every field after the file

  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', body: form });
  } catch {
    throw new Error('The file could not be uploaded. Check your internet connection and try again.');
  }
  if (!response.ok) throw new Error(`The file could not be uploaded (error ${response.status}). Please try again.`);
}

/**
 * Polls a submitted job until it completes or fails. Returns null when it is still
 * processing after five minutes, or when `signal` aborts.
 */
export async function waitForReportJob(reference: string, signal: AbortSignal): Promise<ReportJob | null> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (!signal.aborted && Date.now() < deadline) {
    try {
      const { data: job } = await apiCall<{ data: ReportJob }>(`/reports/jobs/${reference}`);
      if (job.status === 'completed' || job.status === 'failed') return job;
    } catch (e) {
      // The job runs on the server, so a dropped connection or a server hiccup is not its failure.
      const { status } = e as ApiError;
      if (status !== 0 && status < 500) throw e;
    }
    await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return null;
}
