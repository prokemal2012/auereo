import React from 'react';
import {createRoot} from 'react-dom/client';
import {Accordion, Button, Card, Chip, Link, Separator} from '@heroui/react';
import {ArrowLeft, ArrowRight, CircleQuestion, FileText, Lock, ShieldCheck} from '@gravity-ui/icons';

const page = document.body.dataset.infoPage || 'help';
const effectiveDate = 'August 3, 2026';

function Brand() {
  return <Link className="brand" href="/" aria-label="Auereo home"><span className="brand-mark" />Auereo</Link>;
}

const questions = [
  ['What is an Auereo ID?', 'An Auereo ID is one verified account you can use across products that integrate Auereo SSO. Your account dashboard shows the apps, sessions, permissions, and security events tied to that identity.'],
  ['How do I secure my account?', 'Use a unique password, enable two-step verification, keep recovery codes offline, and review the Security and Sessions pages regularly. You can revoke an unfamiliar session immediately.'],
  ['Why did I receive a verification email?', 'Appwrite sends a single-purpose link when you verify or recover an account. Authenticator codes are used only for two-step sign-in. Never share either one.'],
  ['How do connected applications work?', 'An application requests specific profile permissions through an OAuth consent flow. You can inspect and revoke that access from Connected apps without deleting your Auereo account.'],
  ['Can I export my data?', 'Yes. Open Privacy & data in your account and choose Export my data to download a portable JSON copy of your profile, app connections, preferences, and recent activity.'],
  ['How do I recover access?', 'Choose Forgot password to request Appwrite’s time-limited recovery link. If your authenticator is unavailable, use one unused recovery code from Security.'],
  ['How can developers integrate Auereo?', 'Open the Developer portal to create a project, register callback URLs, and obtain credentials. The API documentation explains authorization, token exchange, user information, and the embeddable sign-in button.'],
  ['How do I delete or correct personal data?', 'Update editable details from Profile. For requests that cannot be completed in the dashboard, contact the address shown in the Privacy Policy and include only the minimum information needed to identify the account.']
];

const termsSections = [
  ['Using Auereo', 'You must provide accurate account details, be permitted to use the service, and keep your credentials private. You are responsible for activity performed through your account unless you promptly report unauthorized access.'],
  ['Acceptable use', 'Do not misuse Auereo, bypass security controls, probe systems without written authorization, automate abusive traffic, impersonate another person, or use the service to violate law or another person’s rights.'],
  ['Developer integrations', 'Developers must register accurate callback URLs, request only necessary permissions, protect client credentials, explain their own data practices, and promptly revoke compromised keys. Auereo may limit an integration that creates security or reliability risk.'],
  ['Service providers', 'Auereo uses Appwrite for authentication, application hosting, and database infrastructure, and may use an email delivery provider for transactional messages. Their availability and processing terms can affect the service.'],
  ['Service availability', 'We work to keep Auereo reliable, but maintenance, security response, infrastructure failures, and events outside reasonable control can interrupt service. Features may change as the service develops.'],
  ['Suspension and termination', 'We may restrict or close accounts that create material security risk, abuse the service, or repeatedly violate these terms. You may stop using Auereo at any time and request deletion where available.'],
  ['Responsibility and changes', 'To the extent allowed by applicable law, Auereo is provided without guarantees beyond those expressly stated. Material changes to these terms will be communicated through the service or an appropriate account channel.']
];

const privacySections = [
  ['Data we collect', 'Auereo stores the profile details you submit, verification state, preferences, app permissions, session metadata, compact security activity, legal-consent versions, and an optional resized profile image. Appwrite Auth processes credentials and session identifiers; Auereo does not store raw passwords.'],
  ['How data is used', 'Data is used to create and secure your identity, complete sign-ins and consent flows, remember preferences, detect abuse, provide support, and operate and improve the service.'],
  ['Sharing and processors', 'Auereo sends only approved profile fields to a connected application after consent. Appwrite processes authentication, hosting, and database data, while an email provider may process addresses and message metadata for transactional delivery. We do not sell personal information.'],
  ['Storage and retention', 'Production account data is configured in Appwrite’s Frankfurt cloud region. Session, verification, reset, grant, and activity records have bounded or expiring lifetimes. Account data remains while active or as needed for security, legal obligations, dispute resolution, and backup rotation.'],
  ['Security', 'Auereo uses Appwrite-managed authentication, short-lived signed JWTs, server-only API keys, encrypted database fields, same-origin checks, rate controls, input validation, revocable sessions, and restrictive browser security headers. No system is perfectly secure, so report suspected compromise promptly.'],
  ['Your choices', 'You can edit profile details, manage preferences, revoke apps and sessions, export account data, and request correction or deletion where applicable. Browser storage keeps your theme choice and necessary session state.'],
  ['Children and international use', 'Auereo is not directed to children who cannot lawfully consent to account creation. Data may be processed where our service providers operate, subject to appropriate safeguards required by applicable law.'],
  ['Deletion, updates, and contact', 'You can request account deletion or correction at privacy@auereo.xyz. We may retain narrowly required records where law, fraud prevention, security, or dispute resolution requires it. Material policy updates revise the effective date and may be communicated in the product.']
];

function InfoHeader() {
  return <header className="info-header"><Brand /><nav aria-label="Information pages"><Link href="/help">Help</Link><Link href="/terms">Terms</Link><Link href="/privacy-policy">Privacy</Link><Button size="sm" variant="secondary" render={props => <a {...props} href="/" />}><ArrowLeft /> Home</Button></nav></header>;
}

function HelpPage() {
  return <><div className="info-hero"><Chip className="info-policy-chip" size="lg" color="accent" variant="soft"><CircleQuestion /><Chip.Label>Help center</Chip.Label></Chip><h1>Answers, without the maze.</h1><p>Quick guidance for your Auereo account, security controls, connected apps, and developer integration.</p></div><Card className="info-card"><Card.Header><div><Card.Title>Frequently asked questions</Card.Title><Card.Description>Select a question to reveal its answer.</Card.Description></div></Card.Header><Card.Content><Accordion variant="surface">{questions.map(([question, answer], index) => <Accordion.Item key={question} id={`question-${index + 1}`}><Accordion.Heading><Accordion.Trigger>{question}<Accordion.Indicator /></Accordion.Trigger></Accordion.Heading><Accordion.Panel><Accordion.Body>{answer}</Accordion.Body></Accordion.Panel></Accordion.Item>)}</Accordion></Card.Content></Card><Card variant="tertiary" className="info-contact"><Card.Content><ShieldCheck /><div><Card.Title>Need account-specific help?</Card.Title><Card.Description>Review your Security and Activity pages first. Never include a password, one-time code, recovery code, or API secret in a support request.</Card.Description></div><Button variant="primary" render={props => <a {...props} href="mailto:support@auereo.xyz" />}>Contact support <ArrowRight /></Button></Card.Content></Card></>;
}

function PolicyPage({privacy = false}) {
  const sections = privacy ? privacySections : termsSections;
  const principles = privacy
    ? [[Lock, 'Your choices', 'Export, correct, and manage access from one place.'], [ShieldCheck, 'Minimal sharing', 'Apps receive only the profile access you approve.'], [FileText, 'Plain language', 'Controls and policies are written to be understood.']]
    : [[FileText, 'Clear expectations', 'Straightforward rules for people and developers.'], [ShieldCheck, 'Secure integrations', 'Projects request only the access they genuinely need.'], [Lock, 'Responsible use', 'Safety and reliability guide how the service is operated.']];

  return <>
    <div className="info-hero policy-hero">
      <Chip className="info-policy-chip" size="lg" color="accent" variant="soft">{privacy ? <Lock /> : <FileText />}<Chip.Label>{privacy ? 'Privacy' : 'Terms'}</Chip.Label></Chip>
      <h1>{privacy ? 'Privacy, made clear.' : 'Simple terms. Clear trust.'}</h1>
      <p>{privacy ? 'A plain-language explanation of what Auereo stores, why it is used, and the controls available to you.' : 'The rules that keep Auereo secure, dependable, and fair for account holders and developers.'}</p>
      <div className="policy-effective"><span>Current version</span><strong>Effective {effectiveDate}</strong></div>
    </div>

    <div className="policy-principles" aria-label={`${privacy ? 'Privacy' : 'Terms'} principles`}>
      {principles.map(([Icon, title, description]) => <Card key={title} variant="tertiary" className="policy-principle"><Card.Content><span className="policy-principle-icon"><Icon /></span><div><Card.Title>{title}</Card.Title><Card.Description>{description}</Card.Description></div></Card.Content></Card>)}
    </div>

    <div className="policy-layout">
      <aside className="policy-index" aria-label="On this page">
        <span>On this page</span>
        <nav>{sections.map(([title], index) => <Link key={title} href={`#section-${index + 1}`}>{String(index + 1).padStart(2, '0')}<span>{title}</span></Link>)}</nav>
        <Card variant="tertiary" className="policy-assurance"><Card.Content><ShieldCheck /><div><Card.Title>Designed for clarity</Card.Title><Card.Description>No hidden navigation or fine-print maze.</Card.Description></div></Card.Content></Card>
      </aside>
      <div className="policy-reading">
        <Card className="info-card policy-card"><Card.Content>{sections.map(([title, content], index) => <section key={title} id={`section-${index + 1}`}><span>{String(index + 1).padStart(2, '0')}</span><div><h2>{title}</h2><p>{content}</p></div></section>)}</Card.Content></Card>
        <p className="info-legal-note">This page is a product policy summary and does not replace rights or obligations that cannot be limited under applicable law.</p>
      </div>
    </div>
  </>;
}

function InfoApp() {
  return <div className="info-shell"><InfoHeader /><main className="info-main">{page === 'help' ? <HelpPage /> : <PolicyPage privacy={page === 'privacy'} />}</main><footer className="info-footer"><Brand /><Separator orientation="vertical" /><span>Clear controls for a private identity.</span><nav><Link href="/help">Q&A</Link><Link href="/terms">Terms</Link><Link href="/privacy-policy">Privacy</Link></nav></footer></div>;
}

createRoot(document.getElementById('info-root')).render(<InfoApp />);
