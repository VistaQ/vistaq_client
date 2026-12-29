import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const positions = new Map<string, number>();
const GIVE_UP_AFTER_MS = 1500;

/**
 * A new page starts at its top. Back and Forward return to where the page was scrolled, and keep trying
 * while a list is still loading, until the page is tall enough or the person scrolls.
 */
export function useScrollRestoration() {
  const { key, pathname } = useLocation();
  const action = useNavigationType();
  const entry = useRef(key);
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    // The browser can report the new, shorter page's scroll before this component knows it has moved on.
    const save = () => {
      if ((window.history.state?.key ?? 'default') === entry.current) positions.set(entry.current, window.scrollY);
    };
    // A reload is the browser's to restore.
    const release = () => { window.history.scrollRestoration = 'auto'; };
    window.addEventListener('scroll', save, { passive: true });
    window.addEventListener('pagehide', release);
    return () => { window.removeEventListener('scroll', save); window.removeEventListener('pagehide', release); };
  }, []);

  useLayoutEffect(() => {
    const samePage = lastPath.current === pathname;
    const firstPage = lastPath.current === null;
    entry.current = key;
    lastPath.current = pathname;
    if (firstPage) return;
    if (action !== 'POP') {
      if (!samePage) window.scrollTo(0, 0);
      positions.set(key, window.scrollY);
      return;
    }

    const target = positions.get(key) ?? 0;
    const start = performance.now();
    let frame = 0;
    const stop = () => cancelAnimationFrame(frame);
    const restore = () => {
      window.scrollTo(0, target);
      if (Math.abs(window.scrollY - target) > 1 && performance.now() - start < GIVE_UP_AFTER_MS) frame = requestAnimationFrame(restore);
    };
    restore();
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return () => {
      stop();
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
  }, [key, pathname, action]);
}
