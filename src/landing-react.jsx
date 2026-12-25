import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button, Card, Chip, CloseButton, Link, Modal} from '@heroui/react';
import {ArrowRight, Bars, Check, ClockArrowRotateLeft, Code, Globe, LayoutCells, Lock, ShieldCheck} from '@gravity-ui/icons';

const openAuth = view => { location.href = view === 'register' ? '/signup' : '/signin'; };

function Brand() {
  return <Link className="brand" href="/" aria-label="Auereo home"><span className="brand-mark" />Auereo</Link>;
}

function LandingHeader() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <header className="topbar landing-topbar">
      <Brand />
      <nav className="nav-links landing-desktop-nav" aria-label="Main navigation">
        <Link href="#product">Product</Link><Link href="#security">Security</Link><Link href="/docs">Developers</Link>
        <Button variant="ghost" onPress={() => openAuth('login')}>Sign in</Button>
        <Button variant="primary" onPress={() => openAuth('register')}>Create account</Button>
      </nav>
      <Button className="landing-menu-trigger" variant="ghost" isIconOnly aria-label="Open navigation" onPress={() => setOpen(true)}><Bars /></Button>
    </header>
    <Modal.Backdrop className="landing-nav-backdrop" variant="blur" isOpen={open} onOpenChange={setOpen}>
      <Modal.Container placement="top" size="full"><Modal.Dialog className="landing-mobile-dialog">
        <Modal.Header><Brand /><CloseButton aria-label="Close navigation" onPress={close} /></Modal.Header>
        <Modal.Body><nav aria-label="Mobile navigation"><Link href="#product" onPress={close}>Product <ArrowRight /></Link><Link href="#security" onPress={close}>Security <ArrowRight /></Link><Link href="/docs">Developers <ArrowRight /></Link></nav><Button variant="outline" fullWidth onPress={() => { close(); openAuth('login'); }}>Sign in</Button><Button variant="primary" fullWidth onPress={() => { close(); openAuth('register'); }}>Create account</Button></Modal.Body>
      </Modal.Dialog></Modal.Container>
    </Modal.Backdrop>
  </>;
}

const features = [
  {icon: LayoutCells, eyebrow: 'CONNECTIONS', title: 'Know what has access.', text: 'Review scopes, last use, and trust status. Revoke access instantly.', action: 'Manage apps', auth: true},
  {icon: ShieldCheck, eyebrow: 'SECURITY', title: 'Protection you can see.', text: 'Security scoring, recovery codes, session controls, and verified contact details.', action: 'View protections', href: '#security'},
  {icon: ClockArrowRotateLeft, eyebrow: 'ACTIVITY', title: 'A clear audit trail.', text: 'Every sign-in and meaningful account change is recorded for you.', action: 'See activity', auth: true}
];

function Landing() {
  return <div className="landing-app"><a className="skip-link" href="#main-content">Skip to content</a><LandingHeader /><main id="main-content">
    <section className="hero"><div className="hero-copy"><Chip className="landing-identity-chip" size="lg" variant="soft" color="accent"><Lock /><Chip.Label>Private identity infrastructure</Chip.Label></Chip><h1>One identity.<br /><span>Nothing extra.</span></h1><p>Auereo gives you one verified account for every connected product—with clear permissions, durable sessions, and security controls that stay out of your way.</p><div className="hero-actions"><Button size="lg" variant="primary" onPress={() => openAuth('register')}>Create your Auereo ID <ArrowRight /></Button><Button size="lg" variant="outline" render={props => <a {...props} href="#product" />}>Explore the platform</Button></div><div className="micro-proof"><Chip variant="soft"><Check /> Verified email</Chip><Chip variant="soft"><ShieldCheck /> Secure sessions</Chip><Chip variant="soft"><Code /> OAuth ready</Chip></div></div><div className="landing-video-frame"><video autoPlay muted loop playsInline preload="metadata" poster="/auereo-product-poster.webp" aria-label="Auereo account security interface on a MacBook"><source src="/auereo-product.mp4" type="video/mp4" /></video><span aria-hidden="true">Auereo security, in motion</span></div></section>
    <section id="product" className="section"><div className="section-head"><div className="eyebrow">THE PLATFORM</div><h2>Everything important.<br />In one quiet place.</h2><p>Manage connected apps, inspect sign-in history, review active sessions, and control the personal data each service can use.</p></div><div className="feature-grid">{features.map(({icon: Icon, ...feature}) => <Card key={feature.title} className="feature"><Card.Header><span className="feature-icon"><Icon /></span></Card.Header><Card.Content><small>{feature.eyebrow}</small><Card.Title>{feature.title}</Card.Title><Card.Description>{feature.text}</Card.Description></Card.Content><Card.Footer><Button variant="ghost" onPress={feature.auth ? () => openAuth('register') : undefined} render={!feature.auth ? props => <a {...props} href={feature.href} /> : undefined}>{feature.action} <ArrowRight /></Button></Card.Footer></Card>)}</div></section>
    <section id="security" className="security-block"><div><div className="eyebrow">SECURITY BY DEFAULT</div><h2>Strong where it matters.</h2><p>Appwrite protects credentials and sessions. Auereo adds short-lived API JWTs, strict origin checks, bounded audit logs, and revocable OAuth access.</p></div><div className="security-list">{[['01','Verified ownership','A secure email link confirms ownership before account use.'],['02','Durable, revocable sessions','Review and remove Appwrite sessions from any device.'],['03','Recovery and audit','Use authenticator MFA, recovery codes, and a clear event history.']].map(([number,title,text]) => <Card key={number}><Card.Content><Chip variant="soft">{number}</Chip><div><Card.Title>{title}</Card.Title><Card.Description>{text}</Card.Description></div></Card.Content></Card>)}</div></section>
    <Card className="cta"><Card.Content><div className="cta-copy"><Chip className="cta-label" variant="soft" color="accent"><Globe /><Chip.Label>Start with Auereo</Chip.Label></Chip><Card.Title>Your identity, simplified.</Card.Title><Card.Description>Create a verified Auereo ID in less than a minute.</Card.Description><div className="cta-proof" aria-label="Account features"><span><Check /> Verified email</span><span><ShieldCheck /> Secure by default</span></div></div><div className="cta-action"><Button size="lg" variant="primary" onPress={() => openAuth('register')}>Create account <ArrowRight /></Button><span>One account. Clear controls.</span></div></Card.Content></Card>
  </main><footer className="public-footer"><Brand /><span>Private identity infrastructure.</span><nav><Link href="/docs">Developers</Link><Link href="/help">Help</Link><Link href="/terms">Terms</Link><Link href="/privacy-policy">Privacy</Link><span>© 2026 Auereo</span></nav></footer></div>;
}

if (location.hostname === 'developer.auereo.xyz' && location.pathname === '/') location.replace('/developers');
else createRoot(document.getElementById('landing-root')).render(<Landing />);
