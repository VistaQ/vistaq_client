import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../mocks/server';
import { loginAs } from '../mocks/auth';
import { DataProvider, useData } from '../../context/DataContext';

const ProspectNames = () => <p>{useData().prospects.map(p => p.prospect_name).join(', ')}</p>;

describe('DataContext — prospects', () => {
  it('follows nextToken to the last page and drops a prospect repeated across pages', async () => {
    const tokens: (string | null)[] = [];
    server.use(
      http.get('/api/prospects', ({ request }) => {
        const token = new URL(request.url).searchParams.get('nextToken');
        tokens.push(token);
        return token === null
          ? HttpResponse.json({ success: true, data: [{ id: '1', prospect_name: 'Ana' }, { id: '2', prospect_name: 'Ben' }], nextToken: 'a+b/c=' })
          : HttpResponse.json({ success: true, data: [{ id: '2', prospect_name: 'Ben' }, { id: '3', prospect_name: 'Chong' }] });
      }),
    );
    loginAs('admin');
    render(<DataProvider><ProspectNames /></DataProvider>);

    expect(await screen.findByText('Ana, Ben, Chong')).toBeInTheDocument();
    expect(tokens).toEqual([null, 'a+b/c=']);
  });
});
