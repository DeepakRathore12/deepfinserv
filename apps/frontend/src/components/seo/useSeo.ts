'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, api } from '@/lib/api';

/** Fetch an SEO portal endpoint; a 401 sends staff back to the SEO sign-in page. */
export function useSeo<T>(path: string | null) {
  const router = useRouter();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(`/seo${path}`)
      .then((d) => live && (setData(d), setError(null)))
      .catch((e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) router.replace('/seo/login');
        else if (e instanceof ApiError && e.status === 403) router.replace('/seo/login');
        else setError(e instanceof ApiError ? e.message : 'Could not load this page');
      });
    return () => {
      live = false;
    };
  }, [path, version, router]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload };
}

export async function seoSend<T = unknown>(
  method: 'POST' | 'PATCH' | 'PUT',
  path: string,
  body: unknown,
): Promise<T> {
  return api<T>(`/seo${path}`, { method, body: JSON.stringify(body) });
}

export async function seoDelete(path: string): Promise<void> {
  await api(`/seo${path}`, { method: 'DELETE' });
}
