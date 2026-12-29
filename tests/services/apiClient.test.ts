import { describe, it, expect } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { apiCall } from '../../services/apiClient';

const API_ID = 'JKZ1Lj8NKosEQOg=';
const GATEWAY_ID = 'JKaV5iwpKosEJUQ=';

/** What a call throws when the server answers with this status, body and headers. */
async function failure(status: number, headers: Record<string, string> = {}, message = 'boom') {
  server.use(http.get('/api/thing', () => HttpResponse.json({ message }, { status, headers })));
  return apiCall('/thing').then(() => { throw new Error('The call should have failed.'); }, e => e);
}

describe('apiCall — the reference of a server error', () => {
  it("ends the message with the API's ID, in full", async () => {
    expect(await failure(500, { 'x-correlation-id': API_ID, 'apigw-requestid': GATEWAY_ID })).toEqual({
      status: 500,
      message: `Something went wrong. Please try again. Reference: ${API_ID}`,
      reference: API_ID,
    });
  });

  it("uses the gateway's ID when the call never reached the API", async () => {
    const error = await failure(500, { 'apigw-requestid': GATEWAY_ID }, 'Internal Server Error');
    expect(error.message).toBe(`Something went wrong. Please try again. Reference: ${GATEWAY_ID}`);
  });

  it.each([[502, 'ETL is not configured'], [503, 'System under maintenance']])('keeps the reason the API gives on a %i', async (status, reason) => {
    expect((await failure(status, { 'x-correlation-id': API_ID }, reason)).message).toBe(`${reason}. Reference: ${API_ID}`);
  });

  it('works without an ID', async () => {
    expect((await failure(500)).message).toBe('Something went wrong. Please try again.');
    expect((await failure(502, {}, '')).message).toBe('Something went wrong. Please try again.');
  });

  it.each([400, 403, 404, 409, 429])('shows no reference on a %i, which says what to do itself', async status => {
    const error = await failure(status, { 'x-correlation-id': API_ID });
    expect(error.message).not.toContain('Reference');
    expect(error.reference).toBeUndefined();
  });
});
