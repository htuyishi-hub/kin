import React, { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

type Definition = { key: string; promptText: string; promptRw: string };
type Answer = { promptKey: string; answer: string };

export function ProfilePrompts({ token, language = 'en' }: { token: string | null; language?: string }) {
  const [definitions, setDefinitions] = useState<Definition[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    apiFetch('/api/profile-prompts', { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load profile prompts.');
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        setDefinitions(Array.isArray(data.definitions) ? data.definitions : []);
        setAnswers(Array.isArray(data.prompts) ? data.prompts.map((p: any) => ({ promptKey: p.promptKey, answer: p.answer })) : []);
      })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Could not load prompts.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  const update = (index: number, patch: Partial<Answer>) => setAnswers((current) => current.map((a, i) => i === index ? { ...a, ...patch } : a));
  const save = async () => {
    if (!token || saving) return;
    setSaving(true); setError('');
    try {
      const response = await apiFetch('/profile-prompts', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ prompts: answers }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not save your prompts.');
      setAnswers((data.prompts || answers).map((p: any) => ({ promptKey: p.promptKey, answer: p.answer })));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save prompts.'); }
    finally { setSaving(false); }
  };
  const used = new Set(answers.map((a) => a.promptKey).filter(Boolean));
  if (loading) return <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 text-xs text-[#B7B4AC]">Loading profile prompts…</section>;
  return (
    <section className="rounded-2xl border border-[#30363D] bg-[#161B22] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between"><div><h3 className="text-sm font-bold text-[#F7F5EF]">Profile prompts</h3><p className="text-[11px] text-[#B7B4AC]">Give people something meaningful to respond to</p></div><span className="text-xs font-bold text-[#FFC629]">{answers.length}/3</span></div>
      {answers.map((answer, index) => (
        <div key={index} className="rounded-xl bg-[#0F141B] border border-[#30363D] p-3 flex flex-col gap-2">
          <select value={answer.promptKey} onChange={(e) => update(index, { promptKey: e.target.value })} className="w-full bg-transparent text-xs font-semibold text-[#FFC629] outline-none" aria-label={`Prompt ${index + 1}`}>
            <option value="" className="bg-[#161B22]">Choose a prompt</option>
            {definitions.map((d) => <option key={d.key} value={d.key} disabled={used.has(d.key) && d.key !== answer.promptKey} className="bg-[#161B22] text-white">{language === 'rw' ? d.promptRw : d.promptText}</option>)}
          </select>
          <textarea value={answer.answer} onChange={(e) => update(index, { answer: e.target.value.slice(0, 180) })} rows={2} maxLength={180} placeholder="Write your answer…" className="w-full resize-none bg-transparent text-sm text-[#F7F5EF] placeholder:text-[#6B7280] outline-none" />
          <div className="flex items-center justify-between"><span className="text-[10px] text-[#8B949E]">{answer.answer.length}/180</span><button type="button" onClick={() => setAnswers((current) => current.filter((_, i) => i !== index))} className="text-xs text-[#FF6B6B]">Remove</button></div>
        </div>
      ))}
      {answers.length < 3 && <button type="button" onClick={() => setAnswers((current) => [...current, { promptKey: '', answer: '' }])} className="rounded-xl border border-dashed border-[#FFC629]/40 py-2.5 text-xs font-semibold text-[#FFC629]">+ Add a prompt</button>}
      {error && <p role="alert" className="text-xs text-[#FF6B6B]">{error}</p>}
      <button type="button" disabled={saving || answers.some((a) => !a.promptKey || !a.answer.trim())} onClick={() => void save()} className="rounded-xl bg-[#FFC629] text-[#101010] py-2.5 text-xs font-bold disabled:opacity-40">{saving ? 'Saving…' : 'Save prompts'}</button>
    </section>
  );
}
