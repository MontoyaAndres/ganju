import { useEffect, useRef, useState } from 'react';
import { utils } from '@ganju/utils';
import { UI } from '@ganju/ui';
import { WhatsApp } from '@mui/icons-material';

import { i18n } from '../../../lib';

// Connect a WhatsApp number through Meta's signup window, keeping it on the
// WhatsApp Business app on the business's phone. Shown only where Ganju's
// Meta app is set up for it.

interface SignupConfig {
  available: boolean;
  appId?: string;
  configId?: string;
}

interface FacebookSdk {
  init: (options: Record<string, unknown>) => void;
  login: (
    callback: (response: { authResponse?: { code?: string } }) => void,
    options: Record<string, unknown>
  ) => void;
}

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

const SDK_URL = 'https://connect.facebook.net/en_US/sdk.js';

// Sandboxed frames post from the origin "null", which isn't a URL.
const isFacebookOrigin = (origin: string): boolean => {
  try {
    return /(^|\.)facebook\.com$/.test(new URL(origin).hostname);
  } catch {
    return false;
  }
};

const loadSdk = (appId: string): Promise<FacebookSdk> =>
  new Promise((resolve, reject) => {
    if (window.FB) return resolve(window.FB);
    window.fbAsyncInit = () => {
      window.FB!.init({
        appId,
        autoLogAppEvents: true,
        xfbml: false,
        version: utils.constants.WHATSAPP_API_VERSION
      });
      resolve(window.FB!);
    };
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => reject(new Error('sdk'));
    document.body.appendChild(script);
  });

interface Props {
  // The project's API path, `/organization/:id/project/:id`.
  projectBase: string;
  llmId: string | null;
  disabled?: boolean;
  onConnected: (channel: Record<string, unknown>) => void;
  // Whether the window can be offered here, once that's known.
  onAvailability: (available: boolean) => void;
  // The token fields, shown below when the owner asks for them.
  tokenOpen: boolean;
  onToggleToken: () => void;
}

export const WhatsappSignup = ({
  projectBase,
  llmId,
  disabled,
  onConnected,
  onAvailability,
  tokenOpen,
  onToggleToken
}: Props) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const snackbar = UI.Alert.useSnackbar();
  const [config, setConfig] = useState<SignupConfig | null>(null);
  const [busy, setBusy] = useState(false);
  // The window reports the number and the login its code, in either order.
  const pending = useRef<{
    code?: string;
    businessAccountId?: string;
    phoneNumberId?: string;
    coexistence?: boolean;
  }>({});

  useEffect(() => {
    utils
      .fetcher({
        url: `${projectBase}/whatsapp-signup`,
        config: { credentials: 'include' }
      })
      .then(data => {
        const next: SignupConfig | null = data && !data.error ? data : null;
        setConfig(next);
        onAvailability(!!(next?.available && next.appId && next.configId));
      })
      .catch(() => {
        setConfig(null);
        onAvailability(false);
      });
  }, [projectBase]);

  // Sent once the code is in, with the number when the window said which.
  // `waited`: the window had its chance to say; Ganju looks it up otherwise.
  const finish = async (waited = false) => {
    const { code, businessAccountId, phoneNumberId, coexistence } =
      pending.current;
    if (!code) return;
    if (!waited && !(businessAccountId && phoneNumberId)) return;
    pending.current = {};
    try {
      const data = await utils.fetcher({
        url: `${projectBase}/whatsapp-signup`,
        config: {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code,
            businessAccountId,
            phoneNumberId,
            coexistence,
            llmId,
            pageUrl: window.location.href
          })
        }
      });
      if (data && !data.error && data.id) {
        if (Array.isArray(data.problems) && data.problems.length > 0) {
          snackbar.error(t('signupPartial'));
        }
        onConnected(data);
      } else {
        snackbar.error(
          typeof data?.error === 'string'
            ? data.error
            : t('toastChannelCreateFailed')
        );
      }
    } catch {
      snackbar.error(t('toastChannelCreateFailed'));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isFacebookOrigin(event.origin)) return;
      let data: {
        type?: string;
        event?: string;
        data?: { phone_number_id?: string; waba_id?: string };
      };
      try {
        data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'CANCEL' || data.event === 'ERROR') {
        pending.current = {};
        setBusy(false);
        return;
      }
      if (data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        pending.current.coexistence = true;
      } else if (data.event === 'FINISH') {
        pending.current.coexistence = false;
      }
      if (data.data?.waba_id) {
        pending.current.businessAccountId = data.data.waba_id;
      }
      if (data.data?.phone_number_id) {
        pending.current.phoneNumberId = data.data.phone_number_id;
      }
      finish();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  });

  if (!config?.available || !config.appId || !config.configId) return null;

  const start = async () => {
    setBusy(true);
    pending.current = {};
    try {
      const sdk = await loadSdk(config.appId!);
      // The SDK refuses an async callback.
      sdk.login(
        response => {
          const code = response.authResponse?.code;
          if (!code) {
            setBusy(false);
            return;
          }
          pending.current.code = code;
          finish();
          // The window may close without saying which number was connected.
          window.setTimeout(() => {
            if (pending.current.code === code) finish(true);
          }, 3000);
        },
        {
          config_id: config.configId,
          response_type: 'code',
          override_default_response_type: true,
          extras: {
            setup: {},
            featureType: 'whatsapp_business_app_onboarding',
            sessionInfoVersion: '3'
          }
        }
      );
    } catch {
      setBusy(false);
      snackbar.error(t('signupUnavailable'));
    }
  };

  return (
    <>
      <div className="meta-signup">
        <div className="meta-signup-head">
          <span className="meta-signup-icon">
            <WhatsApp fontSize="inherit" />
          </span>
          <div>
            <p className="meta-signup-title">{t('signupTitle')}</p>
            <p className="meta-signup-text">{t('signupText')}</p>
          </div>
        </div>
        <ol className="meta-signup-steps">
          <li>{t('signupStep1')}</li>
          <li>{t('signupStep2')}</li>
          <li>{t('signupStep3')}</li>
        </ol>
        <UI.Button
          variant="contained"
          fullWidth
          disabled={disabled || busy}
          onClick={start}
        >
          <span className="button-text">
            {busy ? t('signupBusy') : t('signupButton')}
          </span>
        </UI.Button>
        <p className="meta-signup-note">{t('signupNote')}</p>
      </div>
      <button
        type="button"
        className="meta-signup-toggle"
        onClick={onToggleToken}
      >
        {t(tokenOpen ? 'signupHideToken' : 'signupUseToken')}
      </button>
    </>
  );
};
