import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Alert, Avatar, Button, Checkbox, CloseButton, Description,
  Fieldset, Form, Input, InputOTP, Label, Link, Modal,
  Tag, TagGroup, TextField, Toast, toast, useOverlayState
} from '@heroui/react';
import {Check, Envelope, Eye, EyeSlash, Key, Lock, Person, ShieldCheck} from '@gravity-ui/icons';
import {AuthenticationFactor} from 'appwrite';
import {account, appwriteError, clearAppwriteJWT, ID} from './appwrite-client.js';

const query = new URLSearchParams(location.search);
const callbackUserId = query.get('userId') || '';
const callbackSecret = query.get('secret') || '';
const authPage = document.body.dataset.authView || '';
const isRecoveryCallback = Boolean((query.has('recovery') || authPage === 'reset') && callbackUserId && callbackSecret);
const isVerificationCallback = Boolean((query.has('verify') || authPage === 'verify') && callbackUserId && callbackSecret);
const authOrigin = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? location.origin : 'https://auereo.xyz';
const verificationUrl = () => `${authOrigin}/verify/`;
const recoveryUrl = () => `${authOrigin}/reset-password/?recovery=1`;
const returnTo = () => {
  const value = new URLSearchParams(location.search).get('return_to');
  return value?.startsWith('/') && !value.startsWith('//') ? value : '/account';
};
function Field({label, description, ...props}) {
  return <TextField className="auth-field" isRequired={props.required} name={props.name}>
    <Label>{label}</Label>
    <Input fullWidth {...props} />
    {description ? <Description>{description}</Description> : null}
  </TextField>;
}

function PasswordField({label = 'Password', description, ...props}) {
  const [visible, setVisible] = useState(false);
  return <TextField className="auth-field" isRequired={props.required} name={props.name}>
    <Label>{label}</Label>
    <div className="auth-password-control">
      <Input fullWidth {...props} type={visible ? 'text' : 'password'} />
      <Button type="button" variant="ghost" size="sm" isIconOnly aria-label={visible ? 'Hide password' : 'Show password'} onPress={() => setVisible(value => !value)}>
        {visible ? <EyeSlash /> : <Eye />}
      </Button>
    </div>
    {description ? <Description>{description}</Description> : null}
  </TextField>;
}

function StatusAlert({message, status = 'danger'}) {
  if (!message) return null;
  return <Alert status={status} className="auth-alert">
    <Alert.Indicator>{status === 'success' ? <Check /> : <ShieldCheck />}</Alert.Indicator>
    <Alert.Content><Alert.Description>{message}</Alert.Description></Alert.Content>
  </Alert>;
}

function SixDigitCode({value, onChange, label = '6-digit code'}) {
  return <div className="auth-otp-wrap">
    <Label>{label}</Label>
    <InputOTP maxLength={6} pattern="^[0-9]+$" value={value} onChange={onChange} inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit verification code">
      <InputOTP.Group>{Array.from({length: 6}, (_, index) => <InputOTP.Slot key={index} index={index} />)}</InputOTP.Group>
    </InputOTP>
  </div>;
}

function SecurityTags() {
  return <TagGroup aria-label="Account protections" size="sm" variant="soft" className="auth-tags">
    <TagGroup.List>
      <Tag id="encrypted"><Lock /> Encrypted</Tag>
      <Tag id="verified"><ShieldCheck /> Verified email</Tag>
    </TagGroup.List>
  </TagGroup>;
}

function AuthApp() {
  const initialView = isRecoveryCallback ? 'reset' : isVerificationCallback ? 'verify' : authPage === 'reset' ? 'forgot' : authPage || (query.has('signup') ? 'register' : 'login');
  const overlay = useOverlayState({defaultOpen: Boolean(authPage || isRecoveryCallback || isVerificationCallback || query.has('signin') || query.has('signup'))});
  const [view, setView] = useState(initialView);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const open = event => {
      const trigger = event.target.closest('[data-open]');
      if (!trigger) return;
      event.preventDefault();
      setView(trigger.dataset.open);
      setFeedback(null);
      overlay.open();
    };
    document.addEventListener('click', open);
    const openFromApp = event => {
      setView(event.detail?.view || 'login');
      setFeedback(null);
      overlay.open();
    };
    window.addEventListener('auereo:open-auth', openFromApp);
    return () => {
      document.removeEventListener('click', open);
      window.removeEventListener('auereo:open-auth', openFromApp);
    };
  }, [overlay]);

  const title = useMemo(() => ({
    login: 'Welcome back', register: 'Create your Auereo ID', verify: 'Verify your email',
    complete: 'Your identity is ready', forgot: 'Reset your password', reset: 'Choose a new password', mfa: 'Confirm it’s you'
  })[view], [view]);

  const run = async action => {
    setBusy(true); setFeedback(null);
    try { return await action(); }
    catch (error) { setFeedback({message: appwriteError(error).message, status: 'danger'}); return null; }
    finally { setBusy(false); }
  };
  const switchView = next => { setView(next); setFeedback(null); setCode(''); setDemoCode(''); setRecoveryMode(false); };

  useEffect(() => {
    if (!isVerificationCallback) return;
    run(async () => {
      await account.updateEmailVerification({userId: callbackUserId, secret: callbackSecret});
      history.replaceState({}, '', location.pathname);
      setView('complete');
      toast.success('Email verified');
    });
  }, []);

  const register = event => run(async () => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.terms !== 'true') throw new Error('Accept the Terms and Privacy Policy to continue.');
    await account.create({userId: ID.unique(), email: values.email.trim(), password: values.password, name: values.name.trim()});
    try { await account.createEmailPasswordSession({email: values.email.trim(), password: values.password}); }
    catch (error) {
      if (error?.type !== 'user_more_factors_required') throw error;
      const factors = await account.listMFAFactors();
      const factor = factors.totp ? AuthenticationFactor.Totp : factors.email ? AuthenticationFactor.Email : null;
      if (!factor) throw new Error('No available two-step verification method was found.');
      const mfaChallenge = await account.createMFAChallenge({factor});
      setChallenge({challengeId: mfaChallenge.$id, factor, target: factor === AuthenticationFactor.Totp ? 'Authenticator app' : values.email.trim()});
      setCode(''); setView('mfa'); return;
    }
    await account.updatePrefs({prefs: {
      theme: 'system', securityAlerts: true, productUpdates: false, weeklyDigest: true, rememberDays: 30,
      legal: {termsVersion: '2026-08-03', privacyVersion: '2026-08-03', acceptedAt: new Date().toISOString()}
    }});
    await account.createEmailVerification({url: verificationUrl()});
    clearAppwriteJWT(); setEmail(values.email.trim()); setView('verify');
    toast.success('Account created', {description: 'Check your inbox to verify your email.'});
  });
  const login = event => run(async () => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    let user = await account.get().catch(error => {
      if (error.code !== 401) throw error;
      return null;
    });
    if (!user || user.email.toLowerCase() !== values.email.trim().toLowerCase()) {
      if (user) await account.deleteSession({sessionId: 'current'});
      await account.createEmailPasswordSession({email: values.email.trim(), password: values.password});
      user = await account.get();
    }
    clearAppwriteJWT();
    if (!user.emailVerification) {
      setEmail(user.email); setView('verify');
      await account.createEmailVerification({url: verificationUrl()});
      toast.info('Verify your email', {description: 'A new secure link was sent.'});
      return;
    }
    location.href = returnTo();
  });
  const resend = () => run(async () => {
    const user = await account.get().catch(error => {
      if (error.code !== 401) throw error;
      return null;
    });
    if (!user) {
      switchView('login');
      setFeedback({message: 'Sign in to receive a fresh verification link.', status: 'accent'});
      return;
    }
    if (user.emailVerification) {
      setView('complete');
      return;
    }
    setEmail(user.email);
    await account.createEmailVerification({url: verificationUrl()});
    toast.success('New verification link sent');
  });
  const forgot = event => run(async () => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    await account.createRecovery({email: values.email.trim(), url: recoveryUrl()});
    setFeedback({message: 'If that account exists, a secure reset link is on its way.', status: 'success'});
  });
  const reset = event => run(async () => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (values.newPassword !== values.confirmPassword) throw new Error('The passwords do not match.');
    await account.updateRecovery({userId: callbackUserId, secret: callbackSecret, password: values.newPassword});
    history.replaceState({}, '', location.pathname); switchView('login'); toast.success('Password reset', {description: 'Sign in with your new password.'});
  });
  const verifyMfa = event => run(async () => {
    event.preventDefault();
    await account.updateMFAChallenge({challengeId: challenge.challengeId, otp: code});
    clearAppwriteJWT();
    location.href = returnTo();
  });

  const body = view === 'register' ? <Form onSubmit={register} className="auth-form">
    <Fieldset><Fieldset.Legend>Account details</Fieldset.Legend><Fieldset.Group>
      <Field label="Full name" name="name" autoComplete="name" placeholder="Alex Morgan" required />
      <Field label="Email address" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
      <PasswordField name="password" minLength={8} maxLength={128} autoComplete="new-password" description="8+ characters with uppercase, lowercase, and a number." required />
      <Checkbox name="terms" value="true" isRequired><Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><span>I agree to the <Link href="/terms" target="_blank">Terms</Link> and <Link href="/privacy-policy" target="_blank">Privacy Policy</Link>.</span></Checkbox.Content></Checkbox>
    </Fieldset.Group><Fieldset.Actions><Button type="submit" variant="primary" fullWidth isDisabled={busy}>{busy ? 'Creating account…' : 'Create account'}</Button></Fieldset.Actions></Fieldset>
    <p className="auth-switch">Already have an account? <Button variant="ghost" onPress={() => switchView('login')}>Sign in</Button></p>
  </Form> : view === 'login' ? <Form onSubmit={login} className="auth-form">
    <Fieldset><Fieldset.Legend>Sign in securely</Fieldset.Legend><Fieldset.Group>
      <Field label="Email address" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
      <PasswordField name="password" autoComplete="current-password" required />
      <Checkbox name="remember" value="true"><Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><span>Remember this trusted browser</span></Checkbox.Content></Checkbox>
    </Fieldset.Group><Fieldset.Actions><Button type="submit" variant="primary" fullWidth isDisabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button></Fieldset.Actions></Fieldset>
    <div className="auth-links"><Button variant="ghost" onPress={() => switchView('forgot')}>Forgot password?</Button><Button variant="ghost" onPress={() => switchView('register')}>Create account</Button></div>
  </Form> : view === 'verify' ? <div className="auth-form auth-verify-link">
    <Alert status="accent"><Alert.Indicator><Envelope /></Alert.Indicator><Alert.Content><Alert.Title>Check your inbox</Alert.Title><Alert.Description>{email || 'Open the secure Appwrite verification link to continue.'}</Alert.Description></Alert.Content></Alert>
    <p>Email verification links are single-purpose and expire automatically. You can safely close this window after opening the link.</p>
    <Button variant="secondary" fullWidth onPress={resend} isDisabled={busy}>{busy ? 'Sending…' : 'Send a new verification link'}</Button>
    <Button variant="ghost" onPress={() => switchView('login')}>Back to sign in</Button>
  </div> : view === 'complete' ? <div className="auth-complete"><Avatar size="lg" color="success"><Avatar.Fallback><Check /></Avatar.Fallback></Avatar><p>Email verified. Your Auereo ID is ready.</p><Button variant="primary" fullWidth onPress={() => switchView('login')}>Continue to sign in</Button></div> : view === 'forgot' ? <Form onSubmit={forgot} className="auth-form">
    <Fieldset><Fieldset.Legend>Account recovery</Fieldset.Legend><Fieldset.Group><Field label="Verified email" name="email" type="email" autoComplete="email" required /></Fieldset.Group><Fieldset.Actions><Button type="submit" variant="primary" fullWidth isDisabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</Button></Fieldset.Actions></Fieldset>
    <Button variant="ghost" fullWidth onPress={() => switchView('login')}>Back to sign in</Button>
  </Form> : view === 'reset' ? <Form onSubmit={reset} className="auth-form">
    <Fieldset><Fieldset.Legend>New password</Fieldset.Legend><Fieldset.Group><PasswordField label="New password" name="newPassword" minLength={8} maxLength={128} autoComplete="new-password" required /><PasswordField label="Confirm password" name="confirmPassword" minLength={8} maxLength={128} autoComplete="new-password" required /></Fieldset.Group><Fieldset.Actions><Button type="submit" variant="primary" fullWidth isDisabled={busy}>{busy ? 'Resetting…' : 'Reset password'}</Button></Fieldset.Actions></Fieldset>
  </Form> : <Form onSubmit={verifyMfa} className="auth-form auth-mfa-form"><Alert status="accent" className="auth-mfa-alert"><Alert.Indicator><Key /></Alert.Indicator><Alert.Content><Alert.Title>Two-step verification</Alert.Title><Alert.Description>{challenge?.target}</Alert.Description></Alert.Content></Alert><SixDigitCode label="Authenticator code" value={code} onChange={setCode} /><Button type="submit" variant="primary" fullWidth isDisabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Finish sign in'}</Button></Form>;

  return <>
    <Toast.Provider placement="top end" maxVisibleToasts={3} />
    <Modal state={overlay}>
      <Modal.Backdrop
        variant="opaque"
        className="auereo-auth-backdrop"
        isOpen={overlay.isOpen}
        onOpenChange={next => {
          if (!next && authPage) location.href = '/';
          else overlay.setOpen(next);
        }}
      >
        <Modal.Container placement="center" size="md">
          <Modal.Dialog className="auth-dialog">
            <Modal.Header><Avatar size="sm" color="accent"><Avatar.Fallback><Person /></Avatar.Fallback></Avatar><div><Modal.Heading>{title}</Modal.Heading><Description>Auereo Identity</Description></div>
              <CloseButton onPress={() => authPage ? location.href = '/' : overlay.close()} aria-label="Close" />
            </Modal.Header>
            <Modal.Body><SecurityTags /><StatusAlert message={feedback?.message} status={feedback?.status} />{body}</Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  </>;
}

createRoot(document.getElementById('auth-root')).render(<AuthApp />);
