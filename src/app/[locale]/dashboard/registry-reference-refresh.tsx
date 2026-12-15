'use client';

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

/** A restored layout belongs to a different account or predates a promotion. */
export function RegistryReferenceRefresh() {
  const router = useRouter();
  const t = useTranslations('shell');
  useEffect(() => { router.refresh(); }, [router]);
  return <p role="status">{t('loading')}</p>;
}

/** Keep drafts mounted while a newer reference version is arriving for the same actor. */
export function RegistryReferenceGate({ stale, version, children }: { stale: boolean; version?: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = content.current;
    if (!stale || !panel) return;
    const focused = document.activeElement;
    let restore = focused instanceof HTMLElement && panel.contains(focused);
    // Capture focus before hiding the controls. A deliberate interaction
    // elsewhere, even on a non-focusable element, cancels restoration.
    const moved = () => { restore = false; };
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', moved);
    panel.inert = true;
    panel.style.display = 'none';
    return () => {
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', moved);
      panel.inert = false;
      panel.style.display = 'contents';
      if (restore && focused instanceof HTMLElement && focused.isConnected &&
        document.activeElement === document.body && document.hasFocus()) {
        focused.focus({ preventScroll: true });
      }
    };
  }, [stale]);
  return (
    <>
      {stale && <RegistryReferenceRefresh key={version} />}
      <div ref={content} style={{ display: 'contents' }}>{children}</div>
    </>
  );
}
