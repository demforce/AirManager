'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/ui/toast';
import { getPathname } from '@/i18n/navigation';
import { billingPeriodError, type BillingLiveSnapshot } from '@/lib/billing-live';
import { billingPageQuery, billingSelection, type BillingFilters } from '@/lib/billing-page-query';
import { formatDateOnly } from '@/lib/time';

type Ledger = BillingLiveSnapshot['transactions'];
type BillingPageSnapshot = Omit<BillingLiveSnapshot, 'transactions'> & { transactions: Ledger | null };
type LedgerStatus = 'ready' | 'pending' | 'error' | 'invalid';

type BillingLiveContextValue = {
  snapshot: BillingPageSnapshot;
  filters: BillingFilters;
  status: LedgerStatus;
  confirmedFilters: BillingFilters | null;
  navigate: (search: string, replace?: boolean) => void;
  reconcile: () => Promise<void>;
};

const BillingLiveContext = createContext<BillingLiveContextValue | null>(null);

export function BillingLiveProvider({ initial, filters, page, children }: { initial: BillingPageSnapshot; filters: BillingFilters; page: number; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [selection, setSelection] = useState({ filters, page });
  const [status, setStatus] = useState<LedgerStatus>(initial.transactions ? 'ready' : 'invalid');
  const [confirmedFilters, setConfirmedFilters] = useState(initial.transactions ? filters : null);
  const initialQuery = billingPageQuery(filters, page).toString();
  const current = useRef({ filters, page: initial.transactions?.page ?? page });
  const ledgerRevision = useRef(0);
  const ledgerRequest = useRef<AbortController | null>(null);
  const fullRequest = useRef<AbortController | null>(null);
  const location = useRef('');
  const leaving = useRef(false);
  const lastInitial = useRef(initial);
  const toast = useToast();
  const t = useTranslations('BillingPage');

  const readLocation = useCallback(async () => {
    const next = billingSelection(new URLSearchParams(window.location.search));
    location.current = window.location.href;
    current.current = next;
    setSelection(next);
    const revision = ++ledgerRevision.current;
    ledgerRequest.current?.abort();
    if (billingPeriodError(next.filters.dateFrom, next.filters.dateTo)) {
      setStatus('invalid');
      return;
    }

    setStatus('pending');
    const controller = new AbortController();
    ledgerRequest.current = controller;
    try {
      const query = billingPageQuery(next.filters, next.page);
      const response = await fetch(`/api/v1/billing-ledger?${query}`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Ledger unavailable');
      const transactions: Ledger = await response.json();
      if (revision !== ledgerRevision.current) return;
      current.current = { filters: next.filters, page: transactions.page };
      setConfirmedFilters(next.filters);
      setSnapshot(previous => ({ ...previous, transactions }));
      setStatus('ready');
    } catch {
      if (!controller.signal.aborted && revision === ledgerRevision.current) setStatus('error');
    }
  }, []);

  const navigate = useCallback((search: string, replace = false) => {
    if (leaving.current) return;
    const query = search ? `?${search}` : '';
    if (window.location.search !== query) {
      const href = window.location.pathname + query;
      if (replace) window.history.replaceState(null, '', href);
      else window.history.pushState(null, '', href);
    }
    void readLocation();
  }, [readLocation]);

  useEffect(() => {
    const pathname = window.location.pathname;
    location.current = window.location.href;
    leaving.current = false;
    // Back can restore the cached first server render at a later, client-filtered URL.
    const restoredUrl = window.location.href;
    const actual = billingSelection(new URLSearchParams(window.location.search));
    let mounted = true;
    if (billingPageQuery(actual.filters, actual.page).toString() !== initialQuery) {
      queueMicrotask(() => {
        if (mounted && !leaving.current && window.location.href === restoredUrl) void readLocation();
      });
    }
    const cancel = () => {
      leaving.current = true;
      ++ledgerRevision.current;
      ledgerRequest.current?.abort();
      fullRequest.current?.abort();
    };
    const onLinkClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      if (link.origin !== window.location.origin || link.pathname !== pathname) {
        cancel();
      } else if (!link.hasAttribute('data-billing-ledger-link') && !link.hash && link.search !== window.location.search) {
        // Shell links back to Billing (including its active sidebar entry)
        // must select the same register as an in-page filter or Back.
        event.preventDefault();
        navigate(link.search.slice(1));
      }
    };
    const onPop = () => {
      if (window.location.pathname !== pathname) return cancel();
      leaving.current = false;
      // Opening and closing a sheet moves between entries at the same URL.
      if (window.location.href !== location.current) void readLocation();
    };
    document.addEventListener('click', onLinkClick, true);
    window.addEventListener('popstate', onPop);
    return () => {
      mounted = false;
      document.removeEventListener('click', onLinkClick, true);
      window.removeEventListener('popstate', onPop);
      cancel();
    };
  }, [initialQuery, navigate, readLocation]);

  const reconcile = useCallback(async () => {
    if (leaving.current) return;
    // A new write supersedes earlier reads. Subsequent filters supersede only
    // its ledger, because totals and panels still need the post-write values.
    fullRequest.current?.abort();
    ledgerRequest.current?.abort();
    const revision = ++ledgerRevision.current;
    const controller = new AbortController();
    fullRequest.current = controller;
    const next = current.current;
    const periodValid = !billingPeriodError(next.filters.dateFrom, next.filters.dateTo);
    const query = periodValid ? billingPageQuery(next.filters, next.page) : new URLSearchParams({ page: '1' });
    try {
      const response = await fetch(`/api/v1/billing-view?${query}`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Billing reconciliation failed');
      const view: BillingLiveSnapshot = await response.json();
      if (controller.signal.aborted) return;
      const applyLedger = periodValid && revision === ledgerRevision.current;
      setSnapshot(previous => ({ ...view, transactions: applyLedger ? view.transactions : previous.transactions }));
      if (applyLedger) {
        current.current = { filters: next.filters, page: view.transactions.page };
        setConfirmedFilters(next.filters);
        setStatus('ready');
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (revision === ledgerRevision.current) setStatus(previous => previous === 'pending' ? 'error' : previous);
      throw error;
    }
  }, []);

  useEffect(() => {
    if (lastInitial.current === initial) return;
    lastInitial.current = initial;
    void reconcile().catch(() => toast.show(t('refreshError'), 'warn'));
  }, [initial, reconcile, t, toast]);

  return <BillingLiveContext.Provider value={{ snapshot, status, confirmedFilters, filters: selection.filters, reconcile, navigate }}>{children}</BillingLiveContext.Provider>;
}

export function useBillingLive(): BillingLiveContextValue {
  const context = useContext(BillingLiveContext);
  if (!context) throw new Error('Billing live view is missing its provider.');
  return context;
}

/** A real address for new tabs; same-tab selections only reread the register. */
export function BillingLedgerLink({ href, locale, replace, onClick, ...props }: Omit<ComponentPropsWithoutRef<'a'>, 'href'> & {
  href: { pathname: '/dashboard/billing'; query: Record<string, string | number> }; locale: 'it' | 'en'; replace?: boolean;
}) {
  const { navigate } = useBillingLive();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(href.query)) params.set(key, String(value));
  const search = params.toString();
  const path = getPathname({ locale, href: href.pathname });
  return <a {...props} data-billing-ledger-link="" href={search ? `${path}?${search}` : path} onClick={event => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (props['aria-disabled'] === true) return;
    onClick?.(event);
    navigate(search, replace);
  }} />;
}

export function BillingPageSub({ locale }: { locale: 'it' | 'en' }) {
  const t = useTranslations('BillingPage');
  const { snapshot, status, filters: { dateFrom, dateTo } } = useBillingLive();
  if (status !== 'ready' || !snapshot.transactions) return null;
  const period = dateFrom && dateTo ? `${formatDateOnly(dateFrom, locale)} – ${formatDateOnly(dateTo, locale)}`
    : dateFrom ? `${t('filters.dateFrom')} ${formatDateOnly(dateFrom, locale)}`
    : dateTo ? `${t('filters.dateTo')} ${formatDateOnly(dateTo, locale)}` : t('periodAll');
  return <div className="sub">{t('sub', { count: snapshot.transactions.total, period })}</div>;
}
