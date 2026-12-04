import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneOff, Video, Phone, X, Mic, MicOff, Camera, CameraOff } from 'lucide-react';
import { Room, RoomEvent, Track, type RemoteTrack, type LocalTrack } from 'livekit-client';
import { apiFetch } from '@/lib/api';

type CallSession = { callId: string; serverUrl: string; token: string; callType: 'audio' | 'video'; durationLimitSeconds: number; remainingSeconds?: number; paidSecondsGranted: number };

function WebLiveKitStage({ session }: { session: CallSession }) {
  const localRef = useRef<HTMLVideoElement | null>(null);
  const remoteRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const [connected, setConnected] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(session.callType === 'video');
  const [error, setError] = useState('');

  useEffect(() => {
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    const attachRemote = (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Video && remoteRef.current) track.attach(remoteRef.current);
      if (track.kind === Track.Kind.Audio && remoteAudioRef.current) track.attach(remoteAudioRef.current);
    };
    room.on(RoomEvent.TrackSubscribed, attachRemote);
    room.on(RoomEvent.LocalTrackPublished, (publication) => {
      if (publication.track && publication.source === Track.Source.Camera && localRef.current) publication.track.attach(localRef.current);
    });
    room.connect(session.serverUrl, session.token).then(async () => {
      await room.localParticipant.setMicrophoneEnabled(true);
      if (session.callType === 'video') await room.localParticipant.setCameraEnabled(true);
      const camera = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      if (camera && localRef.current) camera.attach(localRef.current);
      setConnected(true);
    }).catch((e) => setError(e instanceof Error ? e.message : 'Could not connect to the call.'));
    return () => { room.removeAllListeners(); void room.disconnect(); roomRef.current = null; };
  }, [session.serverUrl, session.token, session.callType]);

  const toggleMic = async () => {
    const next = !micOn;
    await roomRef.current?.localParticipant.setMicrophoneEnabled(next);
    setMicOn(next);
  };
  const toggleCamera = async () => {
    const next = !cameraOn;
    await roomRef.current?.localParticipant.setCameraEnabled(next);
    setCameraOn(next);
  };

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden rounded-3xl bg-[#080D12]">
      <audio ref={remoteAudioRef} autoPlay className="hidden" />
      {session.callType === 'video' ? <>
        <video ref={remoteRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover"/>
        <video ref={localRef} autoPlay playsInline muted className="absolute right-4 bottom-4 w-28 aspect-[3/4] rounded-2xl border border-white/30 bg-[#17212B] object-cover"/>
      </> : <div className="absolute inset-0 flex flex-col items-center justify-center gap-3"><div className="h-28 w-28 rounded-full border-2 border-[#FFC629] bg-[#1D2732] flex items-center justify-center text-2xl font-bold text-[#FFC629]">KINN</div><p className="text-sm text-white">Voice call</p></div>}
      {!connected && !error && <div className="absolute inset-0 flex items-center justify-center text-sm text-white">Connecting…</div>}
      {error && <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-rose-300">{error}</div>}
      <div className="absolute left-3 bottom-3 flex gap-2">
        <button type="button" onClick={() => void toggleMic()} className="rounded-full bg-black/70 p-3 text-white" aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}>{micOn ? <Mic className="h-4 w-4"/> : <MicOff className="h-4 w-4"/>}</button>
        {session.callType === 'video' && <button type="button" onClick={() => void toggleCamera()} className="rounded-full bg-black/70 p-3 text-white" aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'}>{cameraOn ? <Camera className="h-4 w-4"/> : <CameraOff className="h-4 w-4"/>}</button>}
      </div>
    </div>
  );
}

export function LiveKitCallModal({ matchId, onClose, callType = 'video' }: { matchId: string; onClose: () => void; callType?: 'audio' | 'video' }) {
  const [session, setSession] = useState<CallSession | null>(null);
  const [remaining, setRemaining] = useState(120);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [paymentPending, setPaymentPending] = useState(false);
  const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [ended, setEnded] = useState(false);

  const start = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await apiFetch('/api/calls/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId, callType }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.code === 'LIVEKIT_KEYS_REQUIRED') setError('LiveKit credentials are not configured yet.');
        else if (data.code === 'OPENING_EXCHANGE_REQUIRED') setError('Both people need to send an opening message before calls are available.');
        else if (data.code === 'CALL_TIME_REQUIRED' || data.code === 'CALL_TIME_EXPIRED') setEnded(true);
        else setError(data.message || 'Could not start the call.');
        return;
      }
      setSession(data); setRemaining(Number(data.remainingSeconds ?? data.durationLimitSeconds) || 0); setEnded(false);
    } catch { setError('Could not connect to KINN calls.'); }
    finally { setLoading(false); }
  }, [matchId, callType]);

  useEffect(() => { void start(); }, [start]);

  const refresh = useCallback(async () => {
    if (!session) return;
    try {
      const response = await apiFetch(`/api/calls/${session.callId}/status`);
      if (!response.ok) return;
      const data = await response.json();
      setRemaining(Number(data.remainingSeconds) || 0);
      if (data.status === 'ended' || Number(data.remainingSeconds) <= 0) { setSession(null); setEnded(true); }
    } catch {}
  }, [session]);

  useEffect(() => {
    if (!session) return;
    const countdown = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    const poll = window.setInterval(() => void refresh(), 5000);
    return () => { window.clearInterval(countdown); window.clearInterval(poll); };
  }, [session, refresh]);

  const buyTime = async () => {
    setBusy(true); setError('');
    try {
      const response = await apiFetch('/api/payments/initiate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productType: 'call_extension', matchId }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.code === 'CALL_EXTENSION_PRICE_REQUIRED' ? 'Call extension pricing will be configured with MoMo.' : data.message || 'Could not start payment.');
      setPaymentPending(true);
      setPendingPaymentId(typeof data.paymentId === 'string' ? data.paymentId : null);
      if (data.ussdDialerUrl) window.location.href = data.ussdDialerUrl;
    } catch (e) { setError(e instanceof Error ? e.message : 'Payment could not be started.'); }
    finally { setBusy(false); }
  };

  const confirmPayment = async () => {
    setBusy(true); setError('');
    try {
      if (!pendingPaymentId) throw new Error('No pending call payment was found.');
      const response = await apiFetch(`/api/payments/${pendingPaymentId}/status`);
      const payment = response.ok ? await response.json() : null;
      if (payment?.status !== 'completed' || !payment.fulfilled) throw new Error('Payment is not confirmed yet. Please wait and check again.');
      if (session) {
        const extend = await apiFetch(`/api/calls/${session.callId}/extend`, { method: 'POST' });
        const data = await extend.json().catch(() => ({}));
        if (!extend.ok) throw new Error(data.message || 'Could not extend the call.');
        setSession((current) => current ? { ...current, durationLimitSeconds: Number(data.durationLimitSeconds), paidSecondsGranted: current.paidSecondsGranted + Number(data.addedSeconds ?? 0) } : current);
        await refresh();
      } else {
        await start();
      }
      setPaymentPending(false);
      setPendingPaymentId(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not activate call time.'); }
    finally { setBusy(false); }
  };

  const end = async () => {
    if (session) await apiFetch(`/api/calls/${session.callId}/end`, { method: 'POST' });
    setSession(null); setEnded(true);
  };

  return (
    <div className="fixed inset-0 z-[90] bg-[#080D12] text-[#F7F5EF] flex flex-col p-4 sm:p-6">
      <header className="flex items-center justify-between pb-3"><div><h2 className="font-serif text-xl font-bold">{callType === 'video' ? 'Video date' : 'Voice date'}</h2><p className="text-[11px] text-[#8B949E]">Private call with your KINN match</p></div><button type="button" onClick={onClose} aria-label="Close call"><X className="h-5 w-5"/></button></header>
      {session ? <>
        <WebLiveKitStage session={session}/>
        <div className="py-3 text-center"><p className="text-[10px] font-bold tracking-widest text-[#8B949E]">{session.paidSecondsGranted > 0 || callType === 'audio' ? 'PAID CALL TIME' : 'FREE VIDEO TIME'}</p><p className={`font-serif text-4xl font-bold ${remaining <= 15 ? 'text-rose-400' : 'text-[#FFC629]'}`}>{Math.floor(remaining / 60).toString().padStart(2, '0')}:{(remaining % 60).toString().padStart(2, '0')}</p><p className="text-[11px] text-[#8B949E]">{callType === 'video' ? 'Two minutes free per match. Add call time to keep talking.' : 'Voice calls use paid call time.'}</p></div>
        <div className="flex justify-center gap-3 pb-2"><button type="button" onClick={buyTime} disabled={busy} className="rounded-full border border-[#FFC629] px-5 py-3 text-xs font-bold text-[#FFC629]">Add call time</button>{paymentPending && <button type="button" onClick={confirmPayment} disabled={busy} className="text-xs font-bold text-[#FFC629]">I’ve paid — check</button>}<button type="button" onClick={() => void end()} className="rounded-full bg-rose-600 px-5 py-3 text-xs font-bold text-white flex items-center gap-2"><PhoneOff className="h-4 w-4"/> End call</button></div>
      </> : <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center px-6"><div className="h-20 w-20 rounded-full border border-[#FFC629]/50 bg-[#1D2732] flex items-center justify-center">{callType === 'video' ? <Video className="h-8 w-8 text-[#FFC629]"/> : <Phone className="h-8 w-8 text-[#FFC629]"/>}</div>{loading ? <p className="text-sm text-[#B7B4AC]">Preparing your call…</p> : <><h3 className="font-serif text-xl font-bold">{ended ? 'Your free call time has ended' : 'Ready to connect?'}</h3><p className="max-w-sm text-xs leading-5 text-[#8B949E]">Start with two free minutes of video. If you both want to keep talking, add paid call time securely through KINN.</p><button type="button" onClick={() => void start()} disabled={busy} className="rounded-full bg-[#FFC629] px-6 py-3 text-xs font-bold text-[#101010]">Start call</button><button type="button" onClick={buyTime} disabled={busy} className="rounded-full border border-[#FFC629] px-6 py-3 text-xs font-bold text-[#FFC629]">Buy more call time</button>{paymentPending && <button type="button" onClick={confirmPayment} disabled={busy} className="text-xs font-bold text-[#FFC629]">I’ve paid — check payment</button>}</>}</div>}
      {error && <p role="alert" className="py-2 text-center text-xs text-rose-400">{error}</p>}
      <p className="pt-2 text-center text-[10px] text-[#66717C]">Calls are private between matched members.</p>
    </div>
  );
}
