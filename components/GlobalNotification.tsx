import React, { useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';

// An error stays until the person closes it.
const SHOW_MS = { success: 6000, info: 6000, error: Infinity };

/** Shows the messages sent through `showNotification()` as toasts, so a success never blocks the page. */
const GlobalNotification: React.FC = () => {
  const { notification, closeNotification } = useAuth();

  useEffect(() => {
    if (!notification) return;
    toast[notification.type](notification.title, {
      description: notification.message,
      duration: SHOW_MS[notification.type],
    });
    closeNotification();
  }, [notification, closeNotification]);

  return null;
};

export default GlobalNotification;
