import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { Toaster } from '../../components/ui/sonner';
import { errorToast } from '../../components/app/errorToast';

afterEach(() => { vi.useRealTimers(); toast.dismiss(); });

describe('errorToast', () => {
  it('stays open, so the reference can be copied', () => {
    vi.useFakeTimers();
    render(<Toaster duration={6000} closeButton />);
    act(() => {
      toast.error('An ordinary message');
      errorToast('Test Person was not deleted', { status: 500, message: 'Something went wrong. Please try again. Reference: abc=' });
    });
    act(() => { vi.advanceTimersByTime(100); });
    expect(screen.getByText('An ordinary message')).toBeInTheDocument();

    // In steps, because closing takes a timer of its own.
    for (let i = 0; i < 10; i++) act(() => { vi.advanceTimersByTime(1000); });

    expect(screen.queryByText('An ordinary message')).not.toBeInTheDocument();
    expect(screen.getByText('Something went wrong. Please try again. Reference: abc=')).toBeInTheDocument();
  });
});
