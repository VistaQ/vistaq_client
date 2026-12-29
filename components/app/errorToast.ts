import { toast } from 'sonner';
import type { ApiError } from '@/services/apiClient';

/** An action failed. The message stays until the person closes it, so there is time to copy the reference in it. */
export const errorToast = (title: string, error: unknown) =>
  toast.error(title, { description: (error as ApiError)?.message || 'Please try again.', duration: Infinity });
