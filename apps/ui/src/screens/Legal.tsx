import { useEffect, useState } from 'react';
import { FocusButton } from '../components/FocusButton';
import { TopBar } from '../components/TopBar';
import { fetchTerms, type TermsDocument } from '../data/account';
import { inMacApp } from '../data/macApp';
import { useNavigate } from '../nav/ViewStackContext';
import type { ScreenProps } from '../nav/registry';
import './billing.css';

export function Legal(_props: ScreenProps): React.JSX.Element {
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const [terms, setTerms] = useState<TermsDocument | null>(null);
  useEffect(() => { let off = false; void fetchTerms().then((doc) => { if (!off) setTerms(doc); }); return () => { off = true; }; }, []);
  const exportData = async (): Promise<void> => {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/privacy/export', { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error('Export could not be created. Try again.');
      const data: unknown = await response.json();
      const preferences: Record<string, string | null> = {};
      for (const key of Object.keys(localStorage)) if (/^tvm[.:_-]/i.test(key)) preferences[key] = localStorage.getItem(key);
      const url = URL.createObjectURL(new Blob([JSON.stringify({ device: data, browserPreferences: preferences }, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'tvm-personal-data.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setMessage('Your data export is ready in downloads. It contains personal viewing history; keep it private.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Export failed.'); }
    finally { setBusy(false); }
  };
  const erase = async (): Promise<void> => {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/privacy/erase', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirmation: 'ERASE_LOCAL_DATA' }), signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error('Data could not be deleted. Try again.');
      for (const store of [localStorage, sessionStorage]) for (const key of Object.keys(store)) if (/^tvm[.:_-]/i.test(key)) store.removeItem(key);
      window.location.reload();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Deletion failed.'); setBusy(false); }
  };
  return <main className="page page--settings billing-page">
    <TopBar title="Privacy & terms" />
    <h1 className="page__heading">Your data. Your sources.</h1>
    <p className="billing-badge">Notice version 15 September 2026</p>
    <div className="hero__actions">
      <FocusButton id="legal-back" onSelect={() => navigate.pop()}>Back</FocusButton>
      <FocusButton id="privacy-export" disabled={busy} onSelect={() => void exportData()}>Export my data</FocusButton>
      <FocusButton id="privacy-erase" disabled={busy} onSelect={() => confirmErase ? void erase() : setConfirmErase(true)}>{confirmErase ? 'Confirm — delete all TVM data' : 'Delete local TVM data'}</FocusButton>
      {confirmErase && <FocusButton id="privacy-keep" disabled={busy} onSelect={() => setConfirmErase(false)}>Keep my data</FocusButton>}
    </div>
    {confirmErase && <p role="alert">This removes all TVM profiles, viewing history, lists, provider credentials, plans and receipts on this device, and locks DEV mode. Other providers’ accounts and browser sessions are separate. This cannot be undone.</p>}
    {message && <p role="status">{message}</p>}
    <article className="legal-copy">
      <h2>Terms of use</h2>
      <p>TVM is a media interface for your own files and sources you are authorised to use. A TVM plan does not supply rights to films, channels or third-party services. Do not use it to infringe copyright, share provider credentials contrary to their terms, or bypass access restrictions. Availability and supported formats depend on your provider, connection and device. Service names identify independent providers; they do not imply endorsement or partnership.</p>
      <p>Nothing is sold inside the app. Access is arranged directly with the app owner, who switches an account on; the prices shown are what access costs. Live TV is a separate product with 3-month, 1-year and lifetime terms, and lifetime access lasts only while the Live TV service stays online. The donate button is a gift to the app owner: it buys nothing, activates nothing and is not refundable, because nothing was sold. Where a card is used, the number is sent to Stripe and is never stored by TVM. Nothing in these terms excludes statutory rights.</p>
      <h2>What is stored and why</h2>
      <p>TVM stores profile names, watch progress, watchlists and preferences to provide personal playback and recommendations. Receipts record plan choices, amounts charged, consent version and time. Provider credentials are stored to connect the services you choose. Credentials, profiles, viewing history, playlists and billing records are encrypted on disk. On Windows, the encryption key is protected by your Windows account. Running software under that account can still access data.</p>
      <p>Data stays until you remove it or reset TVM; the billing history keeps the latest 100 events. Artwork and catalogue caches can be cleared in Settings. Theme, motion and search history are local browser preferences; search history is not encrypted. Use device encryption and a private account on shared machines. TVM does not run an analytics tracker in this build.</p>
      <h2>Connections to other services</h2>
      <p>Metadata and images are requested from catalogue and artwork services, including Cinemeta and configured TMDB services. They and media hosts receive network information such as your IP address. TVM Premium receives your key and requested streams when resolving catalogue playback. Connect only if you accept those providers’ terms and credential handling. IPTV servers receive your provider login or playlist URL. HTTP-only sources are not encrypted in transit; use HTTPS where your provider supports it.</p>
      <p>Third-party websites use their own accounts, cookies, privacy policies and retention rules. Removing TVM data does not delete data held by those services. Disconnect or revoke tokens with the provider as needed. This build does not request advertising-network prerolls.</p>
      {terms !== null && (
        <>
          <h2>Terms you agreed to</h2>
          <p>Version {terms.version}, updated {terms.updated}. These are the terms recorded against your account.</p>
          {terms.sections.map((section) => (
            <section key={section.heading}>
              <h3>{section.heading}</h3>
              {section.body.map((line) => <p key={line}>{line}</p>)}
            </section>
          ))}
        </>
      )}
      <h2>Open-source playback</h2>
      <p>The iOS player includes MobileVLCKit 3.6.0 by VideoLAN and its contributors, licensed under LGPL 2.1 or later. The license is bundled at /licenses/MobileVLCKit.txt. <a href="https://github.com/videolan/vlckit/tree/3.6.0">Source code and build instructions</a>.</p>
      {inMacApp() && <p>The Mac app plays with VLCKit 3.6.0, under the same licence, and runs on Node.js (MIT). Both licences are inside TVM.app, in Contents/Resources/licenses.</p>}
      <h2>Your choices and contact</h2>
      <p>You can rename profiles, remove saved titles, disconnect services, export your TVM data, or erase it using the controls above. Exports exclude credentials. Contact the person who supplied this build for access, correction, objections, restrictions or complaints about stored data. UK users can also complain to the Information Commissioner’s Office at ico.org.uk.</p>
      <p>The business operator’s legal name, postal address, support/privacy contact, lawful bases, applicable territories and any transfer safeguards are still awaiting owner confirmation.</p>
    </article>
  </main>;
}
