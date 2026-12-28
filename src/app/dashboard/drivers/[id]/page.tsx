'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

type Application = { id: string; driver_id: string; status: string; submitted_at: string; reviewed_at: string | null; review_notes: string | null };
type Profile = { full_name: string; email: string; phone: string; vehicle_type: string; residential_state: string; residential_city: string; residential_lga: string; residential_address: string; operating_state: string; operating_city: string; operating_lga: string };
type Vehicle = { make: string; model: string; color: string; plate_number: string; manufacturing_year: number; ownership: string; service_type: string };
type Document = { id: string; document_type: string; storage_path: string; verification_status: string };
const BUCKET = 'driver-documents';

function Row({ label, value }: { label: string; value: string | number | null | undefined }) {
  return <div className="flex flex-wrap justify-between gap-2 border-b border-gray-100 py-3 text-sm"><span className="text-gray-500">{label}</span><span className="font-semibold text-[#17243A]">{value ?? '—'}</span></div>;
}

function DriverReviewContent() {
  const router = useRouter();
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : '';
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [application, setApplication] = useState<Application | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [viewingDocument, setViewingDocument] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string; kind: 'image' | 'pdf' | 'other' } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { router.replace('/'); return; }
      const { data: admin, error: adminError } = await supabase.from('bri_admins').select('user_id').eq('user_id', auth.user.id).maybeSingle();
      if (adminError) throw adminError;
      if (!admin) throw new Error('Access denied: Bri administrator account required.');
      setAuthorized(true);
      if (!id) throw new Error('Application ID is missing.');
      const { data: app, error: appError } = await supabase.from('driver_applications').select('id,driver_id,status,submitted_at,reviewed_at,review_notes').eq('id', id).single();
      if (appError) throw appError;
      const current = app as Application;
      const [p, v, d] = await Promise.all([
        supabase.from('driver_profiles').select('full_name,email,phone,vehicle_type,residential_state,residential_city,residential_lga,residential_address,operating_state,operating_city,operating_lga').eq('id', current.driver_id).maybeSingle(),
        supabase.from('driver_vehicles').select('make,model,color,plate_number,manufacturing_year,ownership,service_type').eq('driver_id', current.driver_id).maybeSingle(),
        supabase.from('driver_documents').select('id,document_type,storage_path,verification_status').eq('driver_id', current.driver_id).order('document_type'),
      ]);
      if (p.error) throw p.error;
      if (v.error) throw v.error;
      if (d.error) throw d.error;
      setApplication(current);
      setProfile(p.data as Profile | null);
      setVehicle(v.data as Vehicle | null);
      setDocuments((d.data ?? []) as Document[]);
      setNotes(current.review_notes ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load application.');
    } finally { setLoading(false); }
  }, [id, router]);

  useEffect(() => { void load(); }, [load]);

  async function openDocument(doc: Document) {
    if (viewingDocument) return;
    setViewingDocument(doc.id);
    setError('');
    setNotice('');
    setPreview(null);
    try {
      // Storage paths are relative to the private bucket, not public URLs.
      const path = doc.storage_path.replace(/^\/+/, '').replace(/^driver-documents\//, '');
      const { data, error: urlError } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, 600);
      if (urlError) throw urlError;
      if (!data?.signedUrl) throw new Error('Supabase did not return a document link.');

      const extension = path.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
      const kind: 'image' | 'pdf' | 'other' =
        ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif'].includes(extension)
          ? 'image'
          : extension === 'pdf'
            ? 'pdf'
            : 'other';
      setPreview({
        title: doc.document_type.replace(/-/g, ' '),
        url: data.signedUrl,
        kind,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to open document.');
    } finally {
      setViewingDocument(null);
    }
  }

  async function decide(decision: 'approved' | 'rejected') {
    if (!application || busy || application.status !== 'pending') return;
    if (decision === 'rejected' && !notes.trim()) { setError('Please enter a reason for rejecting this application.'); return; }
    const message = decision === 'approved' ? 'Approve this driver application?' : 'Reject this driver application and send your review notes?';
    if (!window.confirm(message)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await supabase.rpc('review_bri_driver_application', {
        p_application_id: application.id,
        p_decision: decision,
        p_review_notes: notes.trim() || null,
      });
      if (rpcError) throw rpcError;
      setNotice(`Application ${decision}. The driver's dashboard will show the new status when refreshed.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save decision.'); }
    finally { setBusy(false); }
  }

  if (loading) return <main className="min-h-screen bg-[#F7F9FC] p-10 text-gray-600">Loading driver application...</main>;
  if (!authorized || !application) return <main className="min-h-screen bg-[#F7F9FC] p-10"><button onClick={() => router.push('/dashboard')} className="font-bold text-[#3A82E6]">← Back to dashboard</button><p role="alert" className="mt-6 text-red-700">{error || 'Application unavailable.'}</p></main>;

  const expected = ['identity', 'licence', 'registration', 'insurance', 'vehicle-front', 'vehicle-back', 'vehicle-left', 'vehicle-right', ...(profile?.vehicle_type === 'car' ? ['vehicle-interior'] : [])];
  const uploaded = new Set(documents.map(d => d.document_type));
  const missing = expected.filter(t => !uploaded.has(t));

  return <main className="min-h-screen bg-[#F7F9FC] text-[#0A0E17]">
    <header className="border-b border-gray-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5"><h1 className="text-3xl font-extrabold text-[#3A82E6]">bri admin.</h1><button onClick={() => router.push('/dashboard')} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold">← Dashboard</button></div></header>
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-widest text-[#3A82E6]">Driver verification</p><h2 className="mt-2 text-3xl font-extrabold">{profile?.full_name || 'Driver application'}</h2><p className="mt-2 text-sm text-gray-500">Submitted {new Date(application.submitted_at).toLocaleDateString('en-NG')} · Application {application.id}</p></div><span className={`rounded-full px-4 py-2 text-sm font-bold capitalize ${application.status === 'approved' ? 'bg-green-50 text-green-700' : application.status === 'rejected' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700'}`}>{application.status.replace(/_/g, ' ')}</span></div>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">{notice}</div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-gray-100 bg-white p-6"><h3 className="mb-3 text-xl font-extrabold">Personal information</h3><Row label="Full name" value={profile?.full_name}/><Row label="Email" value={profile?.email}/><Row label="Phone" value={profile?.phone}/><Row label="Vehicle category" value={profile?.vehicle_type}/></section>
        <section className="rounded-3xl border border-gray-100 bg-white p-6"><h3 className="mb-3 text-xl font-extrabold">Residential and operating location</h3><Row label="Residential address" value={profile?.residential_address}/><Row label="Residential city / LGA" value={[profile?.residential_city, profile?.residential_lga].filter(Boolean).join(' / ')}/><Row label="Residential state" value={profile?.residential_state}/><Row label="Operating city / LGA" value={[profile?.operating_city, profile?.operating_lga].filter(Boolean).join(' / ')}/><Row label="Operating state" value={profile?.operating_state}/></section>
        <section className="rounded-3xl border border-gray-100 bg-white p-6"><h3 className="mb-3 text-xl font-extrabold">Vehicle details</h3><Row label="Make" value={vehicle?.make}/><Row label="Model" value={vehicle?.model}/><Row label="Year" value={vehicle?.manufacturing_year}/><Row label="Colour" value={vehicle?.color}/><Row label="Plate number" value={vehicle?.plate_number}/><Row label="Ownership" value={vehicle?.ownership}/><Row label="Bri service" value={vehicle?.service_type}/></section>
        <section className="rounded-3xl border border-gray-100 bg-white p-6"><h3 className="mb-2 text-xl font-extrabold">Uploaded documents</h3><p className="mb-4 text-sm text-gray-500">Select View to preview each private file on this page. Links expire after 10 minutes.</p>{missing.length > 0 && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Missing document records: {missing.join(', ')}</p>}{documents.length === 0 ? <p className="text-sm text-gray-500">No document records found.</p> : <div className="space-y-2">{documents.map(doc => <div key={doc.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 px-3 py-3"><div><p className="text-sm font-semibold capitalize">{doc.document_type.replace(/-/g, ' ')}</p><p className="text-xs capitalize text-gray-500">{doc.verification_status}</p></div><button disabled={viewingDocument === doc.id} onClick={() => void openDocument(doc)} className="rounded-lg bg-[#E8F1FD] px-3 py-2 text-sm font-bold text-[#3A82E6] disabled:opacity-50">{viewingDocument === doc.id ? 'Opening...' : 'View'}</button></div>)}</div>}</section>
      </div>
      <section className="rounded-3xl border border-gray-100 bg-white p-6"><h3 className="text-xl font-extrabold">Application decision</h3>{application.status === 'pending' ? <><p className="mt-2 text-sm text-gray-500">Review the documents carefully before approving. Rejections require a reason.</p><label htmlFor="notes" className="mt-5 block text-sm font-bold text-gray-700">Review notes / rejection reason</label><textarea id="notes" value={notes} onChange={e => setNotes(e.target.value)} rows={4} placeholder="Enter feedback for this driver..." className="mt-2 w-full rounded-xl border border-gray-200 p-4 text-sm outline-none focus:border-[#3A82E6]"/><div className="mt-4 flex flex-wrap gap-3"><button disabled={busy} onClick={() => void decide('approved')} className="rounded-xl bg-green-700 px-6 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Saving...' : 'Approve driver'}</button><button disabled={busy} onClick={() => void decide('rejected')} className="rounded-xl bg-red-600 px-6 py-3 font-bold text-white disabled:opacity-50">Reject application</button></div></> : <><p className="mt-3 text-sm">This application has already been <strong>{application.status}</strong>.</p>{application.review_notes && <p className="mt-3 rounded-xl bg-gray-50 p-4 text-sm">{application.review_notes}</p>}{application.reviewed_at && <p className="mt-2 text-xs text-gray-500">Reviewed {new Date(application.reviewed_at).toLocaleString('en-NG')}</p>}</>}</section>
    </div>
    {preview && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${preview.title}`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        onClick={() => setPreview(null)}
      >
        <div
          className="flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-4 border-b border-gray-200 px-5 py-4">
            <h3 className="font-extrabold capitalize text-[#17243A]">{preview.title}</h3>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-bold text-gray-800"
            >
              Close ✕
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-gray-100 p-4 text-center">
            {preview.kind === 'image' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview.url}
                alt={`Driver document: ${preview.title}`}
                className="mx-auto max-h-[70vh] max-w-full rounded-lg object-contain"
                onError={() => setError('The image could not be displayed. Try the Open file link, or check that the file exists in Supabase Storage.')}
              />
            ) : preview.kind === 'pdf' ? (
              <iframe
                src={preview.url}
                title={`Driver document: ${preview.title}`}
                className="h-[70vh] w-full rounded-lg bg-white"
              />
            ) : (
              <p className="py-10 text-sm text-gray-600">
                This file format may not preview in your browser. Use Open file below.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4">
            <p className="text-xs text-gray-500">Secure link expires after 10 minutes.</p>
            <a
              href={preview.url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#3A82E6] px-4 py-2 text-sm font-bold text-white"
            >
              Open file in new tab
            </a>
          </div>
        </div>
      </div>
    )}
  </main>;
}

export default function DriverReviewPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-[#F7F9FC] p-10 text-gray-600">Loading driver application...</main>}>
      <DriverReviewContent />
    </Suspense>
  );
}

