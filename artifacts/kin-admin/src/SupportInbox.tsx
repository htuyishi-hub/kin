import { useCallback, useEffect, useState } from "react";
import { LockKeyhole, MessageCircle, RefreshCw, Send, ShieldAlert } from "lucide-react";
import { decryptAdminEnvelope, decryptAdminMessage, encryptAdminMessage, registerAdminSupportDevice } from "./supportCrypto";
import KinnLogo from "./KinnLogo";

type Conversation = { id: string; userId?: string; fullName?: string | null; email?: string | null; status?: string; unreadCount?: number; lastSenderRole?: string | null; lastMessageAt?: string };
type Message = { id: string; senderRole: "user" | "support"; ciphertext: string; createdAt: string };
type Props = { apiBase: string; accessToken: string; conversations: Conversation[]; onRefresh: () => void };
export default function SupportInbox({ apiBase, accessToken, conversations, onRefresh }: Props) {
  const [device, setDevice] = useState<{deviceId:string;privateKey:CryptoKey}|null>(null);
  const [deviceError, setDeviceError] = useState("");
  const [selected, setSelected] = useState<Conversation|null>(null);
  const [messages, setMessages] = useState<Array<{id:string;senderRole:string;text:string;createdAt:string}>>([]);
  const [conversationKey, setConversationKey] = useState<Uint8Array|null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useCallback(async (path:string, init:RequestInit={}) => {
    const response = await fetch(apiBase + path, { ...init, headers: { Authorization: `Bearer ${accessToken}`, "Content-Type":"application/json", ...(init.headers||{}) } });
    const data = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.message || data.error || `Request failed (${response.status})`);
    return data;
  },[apiBase,accessToken]);
  useEffect(()=>{ let active=true; registerAdminSupportDevice(apiBase,accessToken).then(value=>{if(active)setDevice(value)}).catch(e=>{if(active)setDeviceError(e instanceof Error?e.message:"Secure device registration failed.")}); return ()=>{active=false}; },[apiBase,accessToken]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      onRefresh();
      if (!selected || !conversationKey) return;
      void (async () => {
        try {
          const data = await request(`/api/admin/support/${selected.id}/messages`);
          const readable: Array<{id:string;senderRole:string;text:string;createdAt:string}> = [];
          for (const message of (data.messages || []) as Message[]) {
            try { readable.push({ id: message.id, senderRole: message.senderRole, text: await decryptAdminMessage(message.ciphertext, conversationKey), createdAt: message.createdAt }); }
            catch { readable.push({ id: message.id, senderRole: message.senderRole, text: "Unable to decrypt this message on this device.", createdAt: message.createdAt }); }
          }
          setMessages(readable);
        } catch { /* Keep the last successfully loaded conversation visible while offline. */ }
      })();
    }, 7000);
    return () => window.clearInterval(timer);
  }, [selected, conversationKey, request, onRefresh]);

  const openConversation = async (item:Conversation) => {
    if(!device) return;
    setSelected(item); setMessages([]); setConversationKey(null); setError(""); setBusy(true);
    try {
      const result = await request(`/api/admin/support/${item.id}/key-envelopes`);
      const envelope = (result.envelopes||[]).find((entry:any)=>entry.deviceId===device.deviceId);
      if(!envelope) throw new Error("No secure key was shared with this admin device yet. Ask the member to reopen KINN Help and retry.");
      const key = await decryptAdminEnvelope(envelope.wrappedKey,item.id,device.deviceId,device.privateKey);
      setConversationKey(key);
      const data = await request(`/api/admin/support/${item.id}/messages`);
      const readable=[];
      for(const message of (data.messages||[]) as Message[]) {
        try { readable.push({id:message.id,senderRole:message.senderRole,text:await decryptAdminMessage(message.ciphertext,key),createdAt:message.createdAt}); }
        catch { readable.push({id:message.id,senderRole:message.senderRole,text:"Unable to decrypt this message on this device.",createdAt:message.createdAt}); }
      }
      setMessages(readable);
      onRefresh();
    } catch(e) { setError(e instanceof Error?e.message:"Could not open this conversation."); }
    finally { setBusy(false); }
  };
  const send = async () => {
    if(!selected || !conversationKey || !draft.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const ciphertext=await encryptAdminMessage(draft.trim(),conversationKey);
      await request(`/api/admin/support/${selected.id}/messages`,{method:"POST",body:JSON.stringify({ciphertext,algorithm:"A256GCM-HKDF-SHA256-v1",clientMessageId:`admin-${Date.now()}-${Math.random().toString(36).slice(2,8)}`})});
      setDraft("");
      const data=await request(`/api/admin/support/${selected.id}/messages`);
      const readable=[];
      for(const message of (data.messages||[]) as Message[]) {
        try { readable.push({id:message.id,senderRole:message.senderRole,text:await decryptAdminMessage(message.ciphertext,conversationKey),createdAt:message.createdAt}); }
        catch { readable.push({id:message.id,senderRole:message.senderRole,text:"Unable to decrypt this message on this device.",createdAt:message.createdAt}); }
      }
      setMessages(readable); onRefresh();
    } catch(e) { setError(e instanceof Error?e.message:"Reply could not be sent."); }
    finally { setBusy(false); }
  };
  const updateStatus = async (status:string) => {
    if(!selected) return;
    try { await request(`/api/admin/support/${selected.id}/status`,{method:"POST",body:JSON.stringify({status})}); onRefresh(); }
    catch(e) { setError(e instanceof Error?e.message:"Status update failed."); }
  };
  return <section className="grid min-h-[560px] gap-4 xl:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.5fr)]">
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
      <div className="flex items-center justify-between border-b border-white/10 p-4"><div className="flex items-center gap-3"><KinnLogo size={42}/><div><h3 className="font-bold">KINN Help inbox</h3><p className="mt-1 text-xs text-white/40">{conversations.length} conversations</p></div></div><button onClick={onRefresh} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Refresh inbox"><RefreshCw className="h-4 w-4"/></button></div>
      {deviceError ? <div role="alert" className="m-3 rounded-xl border border-rose-400/20 bg-rose-400/10 p-3 text-xs text-rose-200">{deviceError}</div> : <div className="flex items-center gap-2 px-4 py-2 text-[11px] text-emerald-200"><LockKeyhole className="h-3.5 w-3.5"/> Admin device registered for encrypted replies</div>}
      <div className="max-h-[620px] overflow-y-auto">{conversations.map(item=><button key={item.id} onClick={()=>void openConversation(item)} disabled={!device} className={`block w-full border-t border-white/[0.07] p-4 text-left transition hover:bg-white/[0.05] ${selected?.id===item.id?"bg-white/[0.06]":""}`}><div className="flex items-center justify-between gap-2"><strong className="truncate text-sm">{item.fullName||"KINN member"}</strong><span className="rounded-full border border-white/10 px-2 py-1 text-[10px] text-white/60">{item.status}</span></div><p className="mt-1 truncate text-xs text-white/40">{item.email||item.userId}</p><p className="mt-2 text-[11px] text-white/45">{item.lastSenderRole==="user"?"Member sent a message":item.lastSenderRole==="support"?"KINN replied":"No messages yet"} · {item.unreadCount||0} unread</p></button>)}</div>
    </div>
    <div className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
      {selected ? <><div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 p-4"><div className="flex items-center gap-3"><KinnLogo size={34}/><div><h3 className="font-bold">{selected.fullName||"KINN member"}</h3><p className="mt-1 text-xs text-white/40">{selected.email||selected.userId}</p></div></div><div className="flex gap-2"><button onClick={()=>void updateStatus("open")} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70">Open</button><button onClick={()=>void updateStatus("resolved")} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70">Resolve</button></div></div>
      {error&&<div role="alert" className="m-3 rounded-xl bg-rose-400/10 p-3 text-xs text-rose-200">{error}</div>}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">{busy&&!messages.length?<p className="text-sm text-white/45">Opening encrypted conversation…</p>:messages.length?messages.map(message=><div key={message.id} className={`max-w-[85%] rounded-2xl border p-3 ${message.senderRole==="support"?"ml-auto border-amber-300/20 bg-amber-300/10":"border-white/10 bg-black/10"}`}><p className="whitespace-pre-wrap break-words text-sm text-white/85">{message.text}</p><time className="mt-2 block text-[10px] text-white/35">{new Date(message.createdAt).toLocaleString()}</time></div>):<div className="flex h-full flex-col items-center justify-center gap-3 text-center text-white/35"><MessageCircle className="h-8 w-8"/><p className="text-sm">No messages in this conversation yet.</p></div>}</div>
      <form className="flex items-end gap-2 border-t border-white/10 p-3" onSubmit={event=>{event.preventDefault();void send()}}><textarea value={draft} onChange={event=>setDraft(event.target.value)} maxLength={4000} rows={2} placeholder={conversationKey?"Write a secure reply…":"Open a conversation to prepare its key"} disabled={!conversationKey||busy} className="min-h-12 flex-1 resize-y rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none placeholder:text-white/30 disabled:opacity-40"/><button type="submit" disabled={!draft.trim()||!conversationKey||busy} className="rounded-xl bg-[#FFC629] p-3 text-[#101010] disabled:opacity-40" aria-label="Send secure reply"><Send className="h-4 w-4"/></button></form></> : <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-white/40"><ShieldAlert className="h-9 w-9"/><p className="text-sm">Select a member conversation to read and reply securely.</p></div>}
    </div>
  </section>;
}
