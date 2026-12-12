import { useEffect, type ReactNode } from 'react';
import { type AuthMeResponse } from '@saas-erp/shared';
import { apiClient, isNetworkOrGatewayError } from '@/lib/api-client';
import { applyBrandColor, resetBrandColor } from '@/lib/theme';
import { useAuthStore } from '@/stores/auth.store';

export default function AuthBootstrap({ children }: { children: ReactNode }) {
  const accessToken = useAuthStore((s) => s.accessToken);
  const refreshToken = useAuthStore((s) => s.refreshToken);
  const colorPrimario = useAuthStore((s) => s.configuracion?.colorPrimario);
  const setSessionProfile = useAuthStore((s) => s.setSessionProfile);
  const setBootstrapping = useAuthStore((s) => s.setBootstrapping);
  const clearSession = useAuthStore((s) => s.clearSession);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      if (!accessToken && !refreshToken) {
        if (active) setBootstrapping(false);
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine && useAuthStore.getState().user) {
        if (active) setBootstrapping(false);
        return;
      }

      try {
        const { data } = await apiClient.get<AuthMeResponse>('/auth/me');
        if (active) setSessionProfile(data);
      } catch (err) {
        if (!active) return;
        if (isNetworkOrGatewayError(err) && useAuthStore.getState().user) {
          setBootstrapping(false);
        } else {
          clearSession();
        }
      }
    }

    hydrate();
    return () => {
      active = false;
    };
    // Solo hidratar al montar inicialmente con los tokens persistidos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (colorPrimario) {
      applyBrandColor(colorPrimario);
    } else {
      resetBrandColor();
    }
  }, [colorPrimario]);

  return <>{children}</>;
}
