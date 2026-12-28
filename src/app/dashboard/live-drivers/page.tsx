'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import 'leaflet/dist/leaflet.css';

type Location = { driver_id: string; latitude: number; longitude: number; accuracy: number | null; updated_at: string };
type Availability = { driver_id: string; is_online: boolean };
type Profile = { id: string; full_name: string; vehicle_type: string };
type Driver = Location & { name: string; vehicleType: string; fresh: boolean };
const MAX_AGE_MS = 2 * 60 * 1000;

function MapPanel({ drivers }: { drivers: Driver[] }) {
  const element = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const layerRef = useRef<import('leaflet').LayerGroup | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const [mapError, setMapError] = useState('');
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const L = await import('leaflet');
        if (cancelled || !element.current || mapRef.current) return;
        leafletRef.current = L;
        const map = L.map(element.current).setView([9.082, 8.6753], 6);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(map);
        mapRef.current = map;
        layerRef.current = L.layerGroup().addTo(map);
        setMapReady(true);
      } catch (e) {
        if (!cancelled) setMapError(e instanceof Error ? e.message : 'Unable to initialize map');
      }
    }
    void init();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!L || !map || !layer) return;
    layer.clearLayers();
    const points: [number, number][] = [];
    for (const d of drivers) {
      if (!Number.isFinite(d.latitude) || !Number.isFinite(d.longitude)) continue;
      const coords: [number, number] = [d.latitude, d.longitude];
      points.push(coords);
      const marker = L.circleMarker(coords, {
        radius: 9,
        color: d.fresh ? '#2563EB' : '#B45309',
        fillColor: d.fresh ? '#3A82E6' : '#F59E0B',
        fillOpacity: 0.9,
        weight: 2,
      }).addTo(layer);
      // DOM text nodes avoid injecting driver-supplied text as HTML.
      const popup = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = d.name;
      const detail = document.createElement('p');
      detail.textContent = `${d.vehicleType} · ${d.fresh ? 'Recent location' : 'Stale location'}`;
      const time = document.createElement('small');
      time.textContent = `Updated: ${new Date(d.updated_at).toLocaleString('en-NG')}`;
      popup.append(name, detail, time);
      marker.bindPopup(popup);
    }
    if (points.length) map.fitBounds(L.latLngBounds(points).pad(0.2), { maxZoom: 15 });
  }, [drivers, mapReady]);

  return <div className="relative overflow-hidden rounded-2xl border border-gray-200 bg-white">
    <div ref={element} className="h-[430px] w-full" aria-label="Map showing online Bri drivers" />
    {mapError && <p className="p-4 text-red-700">{mapError}</p>}
  </div>;
}

export default function LiveDriversPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [error, setError] = useState('');
  const load = useCallback(async (initial = false) => {
    if (initial) setLoading(true); else setRefreshing(true);
    setError('');
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) { router.replace('/'); return; }
      const { data: admin, error: adminError } = await supabase.from('bri_admins')
        .select('user_id').eq('user_id', auth.user.id).maybeSingle();
      if (adminError) throw adminError;
      if (!admin) { setAuthorized(false); throw new Error('Bri administrator access required.'); }
      setAuthorized(true);
      const { data: availability, error: availabilityError } = await supabase.from('driver_availability')
        .select('driver_id,is_online').eq('is_online', true);
      if (availabilityError) throw availabilityError;
      const onlineIds = ((availability ?? []) as Availability[]).map(d => d.driver_id);
      if (!onlineIds.length) { setDrivers([]); return; }
      const [applications, locations, profiles] = await Promise.all([
        supabase.from('driver_applications').select('driver_id,status').in('driver_id', onlineIds).eq('status', 'approved'),
        supabase.from('driver_locations').select('driver_id,latitude,longitude,accuracy,updated_at').in('driver_id', onlineIds),
        supabase.from('driver_profiles').select('id,full_name,vehicle_type').in('id', onlineIds),
      ]);
      if (applications.error) throw applications.error;
      if (locations.error) throw locations.error;
      if (profiles.error) throw profiles.error;
      const approved = new Set((applications.data ?? []).map(d => d.driver_id));
      const profileById = new Map(((profiles.data ?? []) as Profile[]).map(p => [p.id, p]));
      const now = Date.now();
      setDrivers(((locations.data ?? []) as Location[])
        .filter(l => approved.has(l.driver_id))
        .map(l => ({ ...l,
          name: profileById.get(l.driver_id)?.full_name || 'Driver',
          vehicleType: profileById.get(l.driver_id)?.vehicle_type || 'Vehicle',
          fresh: Number.isFinite(Date.parse(l.updated_at)) && now - Date.parse(l.updated_at) <= MAX_AGE_MS && now >= Date.parse(l.updated_at),
        })));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load driver locations');
    } finally { setLoading(false); setRefreshing(false); }
  }, [router]);

  useEffect(() => {
    void load(true);
    const interval = setInterval(() => { void load(); }, 30000);
    return () => clearInterval(interval);
  }, [load]);

  if (loading) return <main className="min-h-screen bg-[#F7F9FC] p-10 text-gray-600">Loading Bri Live Drivers Map...</main>;
  if (!authorized) return <main className="min-h-screen bg-[#F7F9FC] p-10"><p className="text-red-700">{error || 'Access denied'}</p><button onClick={() => router.push('/dashboard')} className="mt-4 text-[#3A82E6]">Back to dashboard</button></main>;
  const recent = drivers.filter(d => d.fresh).length;
  return <main className="min-h-screen bg-[#F7F9FC] text-[#0A0E17]">
    <header className="border-b border-gray-200 bg-white"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8"><h1 className="text-3xl font-extrabold text-[#3A82E6]">bri admin.</h1><button onClick={() => router.push('/dashboard')} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold">← Dashboard</button></div></header>
    <div className="mx-auto max-w-7xl space-y-6 px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-widest text-[#3A82E6]">Operations</p><h2 className="mt-2 text-3xl font-extrabold">Live Drivers Map</h2><p className="mt-2 text-sm text-gray-500">Approved drivers marked online · updates every 30 seconds</p></div><button onClick={() => void load()} disabled={refreshing} className="rounded-xl bg-[#3A82E6] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{refreshing ? 'Refreshing...' : 'Refresh locations'}</button></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">{[{label:'Drivers with locations',value:drivers.length},{label:'Recent GPS (≤ 2 min)',value:recent},{label:'Stale GPS',value:drivers.length-recent}].map(item => <div key={item.label} className="rounded-3xl border border-gray-100 bg-white p-6"><p className="text-sm text-gray-500">{item.label}</p><p className="mt-3 text-3xl font-extrabold text-[#3A82E6]">{item.value}</p></div>)}</div>
      <MapPanel drivers={drivers}/>
      <section className="rounded-3xl border border-gray-100 bg-white p-6"><h3 className="text-xl font-extrabold">Online driver locations</h3><p className="mt-2 text-sm text-gray-500">Blue markers have recent GPS updates. Amber markers are stale and should not be used for dispatch.</p><div className="mt-4 divide-y divide-gray-100">{drivers.length ? drivers.map(d => <div key={d.driver_id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="font-bold">{d.name}</p><p className="text-sm capitalize text-gray-500">{d.vehicleType} · Updated {new Date(d.updated_at).toLocaleString('en-NG')}</p></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${d.fresh ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-800'}`}>{d.fresh ? 'Recent GPS' : 'Stale GPS'}</span></div>) : <p className="py-6 text-sm text-gray-500">No approved online drivers with saved GPS coordinates.</p>}</div></section>
      <p className="text-xs text-gray-500">Foreground tracking may pause when the driver's app is backgrounded. OpenStreetMap tile requests may disclose the map area to the tile provider. This map is for authorized Bri operations only.</p>
    </div>
  </main>;
}
