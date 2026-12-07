import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/router';
import { UI } from '@ganju/ui';
import { utils } from '@ganju/utils';

import { Wrapper } from './styles';
import { authClient, safeNext } from '../../../utils';
import { i18n } from '../../../lib';

export const Auth = () => {
  const [status, setStatus] = useState('idle');
  const [accepted, setAccepted] = useState(true);
  const router = useRouter();
  const t = i18n.useT(i18n.copy.AUTH);
  const c = i18n.useT(i18n.copy.COMMON);

  const signIn = async (provider: string) => {
    if (!accepted) return;
    setStatus('pending');
    await authClient.signIn.social({
      provider,
      callbackURL: `${process.env.NEXT_PUBLIC_WEB_URL}${safeNext(router.query.next) ?? '/organization'}`
    });
  };

  // Only accounts created for app reviewers have a password, so the form is
  // offered only on the link given to them.
  const passwordLogin = router.query.review === '1';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);

  const signInWithPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!accepted || !email || !password) return;
    setStatus('pending');
    setPasswordError(false);
    const { error } = await authClient.signIn.email({ email, password });
    if (error) {
      setPasswordError(true);
      setStatus('idle');
      return;
    }
    window.location.assign(
      `${process.env.NEXT_PUBLIC_WEB_URL}${safeNext(router.query.next) ?? '/organization'}`
    );
  };

  const disabled = status === 'pending' || !accepted;
  const other = i18n.LANGS.find(lang => lang !== t.lang);

  return (
    <Wrapper>
      <div className="login-content">
        <p className="login-content-texts">
          <span className="login-content-subtitle">{t('headline')} </span>
          <span className="login-content-title">{t('subheadline')}</span>
        </p>
        <div className="login-content-buttons">
          <UI.Button
            variant="outlined"
            startIcon="/GOOGLE.svg"
            onClick={() => signIn(utils.constants.SOCIAL_PROVIDER_GOOGLE)}
            disabled={disabled}
          >
            {t('signInGoogle')}
          </UI.Button>
          <UI.Button
            variant="outlined"
            startIcon="/GITHUB.svg"
            onClick={() => signIn(utils.constants.SOCIAL_PROVIDER_GITHUB)}
            disabled={disabled}
          >
            {t('signInGithub')}
          </UI.Button>
        </div>
        {passwordLogin && (
          <form
            className="login-content-buttons"
            onSubmit={signInWithPassword}
            noValidate
          >
            <UI.Input
              label={t('emailLabel')}
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={event => setEmail(event.target.value)}
              disabled={status === 'pending'}
            />
            <UI.Input
              label={t('passwordLabel')}
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              error={passwordError}
              helperText={passwordError ? t('signInPasswordFailed') : ''}
              disabled={status === 'pending'}
            />
            <UI.Button
              type="submit"
              variant="contained"
              disabled={disabled || !email || !password}
            >
              {t('signInPassword')}
            </UI.Button>
          </form>
        )}
        <label className="terms-consent">
          <input
            type="checkbox"
            checked={accepted}
            onChange={event => setAccepted(event.target.checked)}
          />
          <span>
            {t('consentBefore')}
            <a href={t('termsUrl')} target="_blank" rel="noopener noreferrer">
              {t('consentTerms')}
            </a>
            {t('consentBetween')}
            <a href={t('privacyUrl')} target="_blank" rel="noopener noreferrer">
              {t('consentPrivacy')}
            </a>
            {t('consentAfter')}
          </span>
        </label>
      </div>
      {other && (
        <p className="terms">
          {c('switchPrompt')}{' '}
          <a href={i18n.langHref(router.asPath, other)}>{c('switchAction')}</a>
        </p>
      )}
    </Wrapper>
  );
};
