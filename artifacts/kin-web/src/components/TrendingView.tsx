import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Trophy, Sparkles, Flame, Share2, CheckCircle2, Heart, MessageCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '@/lib/api';

interface LeaderboardEntry {
  id: string;
  rank: number | null;
  firstName: string;
  zone: string;
  popularityScore: number;
  isSpotlight: boolean;
  isVerified: boolean;
  photoUrl: string | null;
}

const BOARD_SCOPE_LABEL_KEY = 'leaderboard.allAfrica';

export function TrendingView({
  token,
  onOpenMatch,
}: {
  token: string | null;
  onOpenMatch?: (matchId: string) => void;
}) {
  const { t } = useTranslation();
  const [spotlight, setSpotlight] = useState<LeaderboardEntry[]>([]);
  const [topPodium, setTopPodium] = useState<LeaderboardEntry[]>([]);
  const [rankings, setRankings] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [activeProfileIndex, setActiveProfileIndex] = useState(0);
  const [commentTarget, setCommentTarget] = useState<LeaderboardEntry | null>(null);
  const [commentText, setCommentText] = useState('');
  const [commenting, setCommenting] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const pointerStartX = useRef<number | null>(null);

  const fetchBoard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/leaderboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setSpotlight(Array.isArray(d.spotlight) ? d.spotlight : []);
        setTopPodium(Array.isArray(d.topPodium) ? d.topPodium : []);
        setRankings(Array.isArray(d.rankings) ? d.rankings : []);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const swipeProfiles = [...spotlight, ...topPodium, ...rankings].filter(
    (profile, index, list) => list.findIndex((candidate) => candidate.id === profile.id) === index,
  );
  const activeProfile = swipeProfiles[activeProfileIndex];

  async function handleSwipe(action: 'like' | 'pass') {
    if (!token || !activeProfile || swiping) return;
    setSwiping(true);
    try {
      const res = await apiFetch(`/api/${action === 'like' ? 'interests' : 'passes'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(
          action === 'like'
            ? { toUserId: activeProfile.id, reactionType: 'serious' }
            : { targetUserId: activeProfile.id, action: 'soft_pass' },
        ),
      });
      if (!res.ok) {
        window.alert(t('errors.generic'));
        return;
      }
      const result = await res.json();
      if (result.matchId) onOpenMatch?.(result.matchId);
      setActiveProfileIndex((index) => index + 1);
    } catch {
      window.alert(t('errors.generic'));
    } finally {
      setSwiping(false);
    }
  }

  async function sendProfileComment(event: React.FormEvent) {
    event.preventDefault();
    if (!token || !commentTarget || !commentText.trim() || commenting) return;
    setCommenting(true);
    try {
      const res = await apiFetch('/api/leaderboard/comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUserId: commentTarget.id, commentText }),
      });
      if (!res.ok) {
        window.alert(t('errors.generic'));
        return;
      }
      setCommentText('');
      setCommentTarget(null);
      window.alert(t('leaderboard.commentSent'));
    } catch {
      window.alert(t('errors.generic'));
    } finally {
      setCommenting(false);
    }
  }

  async function handleVote(targetUserId: string) {
    if (!token) return;
    setVotingId(targetUserId);
    try {
      const res = await apiFetch('/api/leaderboard/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUserId }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ussdDialerUrl) {
          window.location.assign(data.ussdDialerUrl);
          return;
        }
        await fetchBoard();
      }
    } finally {
      setVotingId(null);
    }
  }

  function handleShareWhatsApp() {
    const text = encodeURIComponent(t('leaderboard.shareText'));
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }

  const podiumOrder = [topPodium[1], topPodium[0], topPodium[2]].filter(Boolean) as LeaderboardEntry[];

  return (
    <div className="flex-1 flex flex-col p-4 gap-4 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="w-5 h-5 text-[#C9A84C]" />
          <h2 className="font-serif text-lg font-bold text-[#F0EDE6]">{t('leaderboard.mostWanted')}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="px-2.5 py-1.5 rounded-xl bg-[#3FB950]/15 border border-[#3FB950]/40 text-[#3FB950] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{t('leaderboard.shareStatus')}</span>
          </button>
        </div>
      </div>

      <p className="text-xs text-[#A8A49E]">{t(BOARD_SCOPE_LABEL_KEY)}</p>

      {/* VIP Spotlight Carousel */}
      {spotlight.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#C9A84C]">{t('leaderboard.spotlight')}</span>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {spotlight.map((s) => (
              <div key={s.id} className="shrink-0 flex flex-col items-center gap-1">
                <div className="w-14 h-14 rounded-full p-0.5 bg-gradient-to-tr from-[#C9A84C] to-[#F59E0B] shadow-lg shadow-[#C9A84C]/30">
                  {s.photoUrl ? (
                    <img src={s.photoUrl} alt={s.firstName} className="w-full h-full rounded-full object-cover" />
                  ) : (
                    <div className="w-full h-full rounded-full bg-[#161B22]" />
                  )}
                </div>
                <span className="text-[11px] font-semibold text-[#F0EDE6]">{s.firstName}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center py-12">
          <div className="w-7 h-7 border-2 border-[#C9A84C] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#C9A84C]">{t('leaderboard.mostWanted')}</span>
            {activeProfile ? (
              <article
                className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-[#21262D] bg-[#1A1A2E]"
                onPointerDown={(event) => {
                  pointerStartX.current = event.clientX;
                }}
                onPointerUp={(event) => {
                  const startX = pointerStartX.current;
                  pointerStartX.current = null;
                  if (startX === null || Math.abs(event.clientX - startX) < 80) return;
                  void handleSwipe(event.clientX > startX ? 'like' : 'pass');
                }}
              >
                {activeProfile.photoUrl ? (
                  <img src={activeProfile.photoUrl} alt={activeProfile.firstName} className="h-[420px] w-full object-cover" />
                ) : (
                  <div className="h-[420px] w-full bg-[#161B22]" />
                )}
                <div className="absolute inset-x-0 bottom-[76px] bg-gradient-to-t from-black/90 to-transparent px-5 pb-4 pt-20">
                  <h3 className="text-2xl font-bold text-white">{activeProfile.firstName}</h3>
                  <p className="text-sm text-white/80">{activeProfile.zone} · {activeProfile.popularityScore} {t('leaderboard.points')}</p>
                </div>
                <div className="flex items-center justify-around gap-3 p-3">
                  <button type="button" onClick={() => handleSwipe('pass')} disabled={swiping} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#21262D] py-3 text-sm font-bold text-[#F0EDE6] disabled:opacity-50">
                    <X className="h-4 w-4" /> {t('leaderboard.pass')}
                  </button>
                  <button type="button" onClick={() => setCommentTarget(activeProfile)} disabled={swiping} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#344054] py-3 text-sm font-bold text-[#F0EDE6] disabled:opacity-50">
                    <MessageCircle className="h-4 w-4" /> {t('leaderboard.comment')}
                  </button>
                  <button type="button" onClick={() => handleSwipe('like')} disabled={swiping} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#C9465D] py-3 text-sm font-bold text-white disabled:opacity-50">
                    <Heart className="h-4 w-4" /> {t('leaderboard.like')}
                  </button>
                </div>
              </article>
            ) : (
              <div className="rounded-2xl bg-[#1A1A2E] py-10 text-center text-sm text-[#8B949E]">{t('leaderboard.noMoreProfiles')}</div>
            )}
          </section>

          {/* Top 3 Podium */}
          {podiumOrder.length > 0 && (
            <div className="grid grid-cols-3 gap-2 items-end pt-2">
              {podiumOrder.map((p) => {
                const isFirst = p.rank === 1;
                const medal = p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : '🥉';
                return (
                  <div
                    key={p.id}
                    className={`p-2.5 rounded-2xl bg-[#1A1A2E] border flex flex-col items-center gap-1.5 ${
                      isFirst ? 'border-[#C9A84C] -mt-2 pb-3' : 'border-[#21262D]'
                    }`}
                  >
                    <span className="text-base">{medal}</span>
                    <div className={`${isFirst ? 'w-16 h-16' : 'w-12 h-12'} rounded-full overflow-hidden border-2 border-[#C9A84C]/60 bg-[#161B22]`}>
                      {p.photoUrl && <img src={p.photoUrl} alt={p.firstName} className="w-full h-full object-cover" />}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-[#F0EDE6] truncate max-w-[70px]">{p.firstName}</span>
                      {p.isVerified && <CheckCircle2 className="w-3 h-3 text-[#38BDF8] shrink-0" />}
                    </div>
                    <span className="text-[11px] font-bold text-[#C9A84C]">
                      {p.popularityScore} {t('leaderboard.points')}
                    </span>
                    <div className="flex gap-1 w-full">
                      <button
                        type="button"
                        onClick={() => handleVote(p.id)}
                        disabled={votingId === p.id}
                        className="flex-1 py-1 rounded-lg bg-[#21262D] text-[#F0EDE6] text-[10px] font-bold cursor-pointer"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Rankings 4-25 */}
          <div className="flex flex-col gap-2 pb-16">
            {rankings.map((r) => (
              <div key={r.id} className="p-3 rounded-2xl bg-[#1A1A2E] border border-[#21262D] flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-xs font-bold text-[#8B949E] w-5 text-center">#{r.rank}</span>
                  <div className="w-10 h-10 rounded-full overflow-hidden bg-[#161B22] shrink-0">
                    {r.photoUrl && <img src={r.photoUrl} alt={r.firstName} className="w-full h-full object-cover" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-bold text-[#F0EDE6] truncate">{r.firstName}</span>
                      {r.isVerified && <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />}
                    </div>
                    <span className="text-[11px] text-[#8B949E]">{r.zone} · {r.popularityScore} {t('leaderboard.points')}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleVote(r.id)}
                    disabled={votingId === r.id}
                    className="px-2.5 py-1.5 rounded-xl bg-[#21262D] text-[#F0EDE6] text-[11px] font-bold cursor-pointer"
                  >
                    {t('leaderboard.voteFree')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {commentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <form onSubmit={sendProfileComment} className="w-full max-w-md rounded-2xl border border-[#30363D] bg-[#1A1A2E] p-5">
            <h3 className="mb-3 text-lg font-bold text-[#F0EDE6]">{t('leaderboard.comment')}</h3>
            <textarea
              value={commentText}
              onChange={(event) => setCommentText(event.target.value)}
              placeholder={t('leaderboard.commentPlaceholder')}
              maxLength={200}
              rows={4}
              className="w-full resize-none rounded-xl border border-[#30363D] bg-[#0D1117] p-3 text-sm text-[#F0EDE6] outline-none focus:border-[#C9A84C]"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setCommentTarget(null)} className="rounded-xl px-4 py-2 text-sm text-[#8B949E]">{t('common.cancel')}</button>
              <button type="submit" disabled={!commentText.trim() || commenting} className="rounded-xl bg-[#C9A84C] px-4 py-2 text-sm font-bold text-[#0D1117] disabled:opacity-50">{t('leaderboard.sendComment')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
