import React, { useEffect, useState, useCallback } from 'react';
import { Plus, X, Send, CheckCircle2, Eye, Bookmark } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '@/lib/api';

interface StoryItem {
  id: string;
  mediaUrl: string;
  mediaType?: "image" | "video";
  caption: string | null;
  locationName: string | null;
  viewsCount?: number;
  createdAt: string;
}

interface StoryGroup {
  userId: string;
  isOwn?: boolean;
  displayName: string;
  avatarUrl: string | null;
  isVerified: boolean;
  facultyFlair: string | null;
  stories: StoryItem[];
}

interface StoryViewerItem {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  campus: string | null;
  isVerified: boolean;
  viewedAt: string;
}

interface HighlightAlbum {
  category: string;
  coverUrl: string | null;
  items: StoryItem[];
}

const HIGHLIGHT_CATEGORIES = ['☕ Cafes', '🌊 Trips', '🎓 Campus', '👗 Style'];

export function StoriesBar({ token }: { token: string | null }) {
  const { t } = useTranslation();
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [highlights, setHighlights] = useState<HighlightAlbum[]>([]);
  const [activeGroup, setActiveGroup] = useState<StoryGroup | null>(null);
  const [storyIdx, setStoryIdx] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [locationName, setLocationName] = useState('');
  const [posting, setPosting] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState<File | null>(null);
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<StoryViewerItem[]>([]);
  const [pinSaved, setPinSaved] = useState(false);

  const fetchStories = useCallback(async () => {
    if (!token) return;
    try {
      const [sRes, hRes] = await Promise.all([
        apiFetch('/api/stories', { headers: { Authorization: `Bearer ${token}` } }),
        apiFetch('/api/stories/highlights', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (sRes.ok) {
        const d = await sRes.json();
        if (Array.isArray(d)) setGroups(d);
      }
      if (hRes.ok) {
        const hd = await hRes.json();
        if (Array.isArray(hd?.albums)) setHighlights(hd.albums);
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    fetchStories();
  }, [fetchStories]);

  const currentStory = activeGroup?.stories[storyIdx];

  // Record story view when opened
  useEffect(() => {
    if (!token || !currentStory || activeGroup?.isOwn) return;
    apiFetch(`/api/stories/${currentStory.id}/view`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }, [token, currentStory?.id, activeGroup?.isOwn]);

  async function handleOpenViewers() {
    if (!token || !currentStory) return;
    setViewersOpen(true);
    try {
      const res = await apiFetch(`/api/stories/${currentStory.id}/viewers`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setViewers(Array.isArray(d?.viewers) ? d.viewers : []);
      }
    } catch {}
  }

  async function handlePinHighlight(category: string) {
    if (!token || !currentStory) return;
    try {
      const response = await apiFetch(`/api/stories/${currentStory.id}/highlight`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ category }),
      });
      if (!response.ok) throw new Error('STORY_HIGHLIGHT_FAILED');
      setPinSaved(true);
      setTimeout(() => setPinSaved(false), 1800);
      await fetchStories();
    } catch {
      window.alert(t('errors.generic'));
    }
  }

  async function handlePostStory() {
    if (!token || posting) return;
    setPosting(true);
    try {
      let mediaUrl: string | undefined;
      if (selectedMedia) {
        const mimeType = selectedMedia.type.toLowerCase();
        if (!["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "video/webm"].includes(mimeType)) {
          throw new Error(t("stories.unsupportedMedia", { defaultValue: "Choose a supported photo or video." }));
        }
        if (selectedMedia.size <= 0 || selectedMedia.size > 6 * 1024 * 1024) {
          throw new Error(t("stories.mediaSizeLimit", { defaultValue: "Choose media that is 6 MB or smaller." }));
        }
        if (mimeType.startsWith("video/")) {
          const objectUrl = URL.createObjectURL(selectedMedia);
          try {
            const duration = await new Promise<number>((resolve, reject) => {
              const video = document.createElement("video");
              video.preload = "metadata";
              video.onloadedmetadata = () => resolve(video.duration);
              video.onerror = () => reject(new Error("Could not read the selected video."));
              video.src = objectUrl;
            });
            if (duration > 30) throw new Error(t("stories.videoDurationLimit", { defaultValue: "Choose a video that is 30 seconds or shorter." }));
          } finally {
            URL.revokeObjectURL(objectUrl);
          }
        }
        const prepared = await apiFetch('/api/stories/upload-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ mimeType }),
        });
        const upload = await prepared.json().catch(() => ({}));
        if (!prepared.ok || !upload.uploadUrl || !upload.path) throw new Error(upload.message || "Could not prepare story upload.");
        const uploaded = await fetch(upload.uploadUrl, { method: "PUT", headers: { "Content-Type": mimeType }, body: selectedMedia });
        if (!uploaded.ok) throw new Error("Story upload failed. Please try again.");
        mediaUrl = upload.path;
      }
      const res = await apiFetch('/api/stories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mediaUrl, caption: caption.trim(), locationName: locationName.trim() }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || result.code || 'STORY_POST_FAILED');
      setAddOpen(false);
      setCaption('');
      setLocationName('');
      setSelectedMedia(null);
      await fetchStories();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : t('errors.generic'));
    } finally {
      setPosting(false);
    }
  }

  async function handleReply() {
    if (!token || !activeGroup || !currentStory) return;
    const res = await apiFetch(`/api/stories/${currentStory.id}/reply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messageText: replyText.trim(), giftType: 'none' }),
    }).catch(() => null);
    if (!res?.ok) return;
    const data = await res.json();
    if (data.ussdDialerUrl) {
      window.alert(t('payments.pendingReview'));
      window.location.assign(data.ussdDialerUrl);
      return;
    }
    setReplyText('');
    setActiveGroup(null);
  }

  return (
    <>
      <div className="px-4 pt-2 pb-1 flex items-center gap-3 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="shrink-0 flex flex-col items-center gap-1 cursor-pointer"
        >
          <div className="w-12 h-12 rounded-full bg-[#1A1A2E] border-2 border-dashed border-[#C9A84C]/60 flex items-center justify-center text-[#C9A84C]">
            <Plus className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-semibold text-[#A8A49E]">{t('stories.addStory')}</span>
        </button>

        {groups.map((g) => (
          <button
            key={g.userId}
            type="button"
            onClick={() => {
              setActiveGroup(g);
              setStoryIdx(0);
              setViewersOpen(false);
            }}
            className="shrink-0 flex flex-col items-center gap-1 cursor-pointer"
          >
            <div className="w-12 h-12 rounded-full p-0.5 bg-gradient-to-tr from-[#3FB950] via-[#C9A84C] to-[#FF6B6B] shadow-[0_0_10px_rgba(63,185,80,0.3)]">
              {g.avatarUrl ? (
                <img src={g.avatarUrl} alt={g.displayName} className="w-full h-full rounded-full object-cover border border-[#0D1117]" />
              ) : (
                <div className="w-full h-full rounded-full bg-[#161B22]" />
              )}
            </div>
            <span className="text-[10px] font-semibold text-[#F0EDE6] max-w-[54px] truncate">{g.displayName}</span>
          </button>
        ))}

        {/* Permanent Highlight Albums */}
        {highlights.map((alb) => (
          <button
            key={alb.category}
            type="button"
            onClick={() => {
              setActiveGroup({
                userId: 'highlight',
                isOwn: true,
                displayName: alb.category,
                avatarUrl: alb.coverUrl,
                isVerified: true,
                facultyFlair: null,
                stories: alb.items,
              });
              setStoryIdx(0);
              setViewersOpen(false);
            }}
            className="shrink-0 flex flex-col items-center gap-1 cursor-pointer"
          >
            <div className="w-12 h-12 rounded-full p-0.5 border border-[#C9A84C] bg-[#161B22]">
              {alb.coverUrl ? (
                <img src={alb.coverUrl} alt={alb.category} className="w-full h-full rounded-full object-cover" />
              ) : (
                <div className="w-full h-full rounded-full bg-[#1A1A2E]" />
              )}
            </div>
            <span className="text-[10px] font-semibold text-[#C9A84C] max-w-[56px] truncate">{alb.category}</span>
          </button>
        ))}
      </div>

      {/* Add Story Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-[#161B22] border border-[#21262D] rounded-3xl p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-[#F0EDE6]">{t('stories.addStory')}</h3>
              <button type="button" onClick={() => setAddOpen(false)} className="text-[#8B949E] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="w-full rounded-xl border border-[#21262D] bg-[#0D1117] px-3 py-3 text-xs text-[#F0EDE6] cursor-pointer">
              <span>{selectedMedia ? selectedMedia.name : t("stories.chooseMedia", { defaultValue: "Choose a photo or video" })}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                className="hidden"
                onChange={(event) => setSelectedMedia(event.target.files?.[0] ?? null)}
              />
            </label>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={t("stories.captionPlaceholder", { defaultValue: "Add a caption..." })}
              maxLength={140}
              className="w-full bg-[#0D1117] border border-[#21262D] rounded-xl px-3 py-2 text-xs text-[#F0EDE6] outline-none"
            />
            <input
              type="text"
              value={locationName}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder={t("stories.locationOptional", { defaultValue: "Optional location" })}
              maxLength={60}
              className="w-full bg-[#0D1117] border border-[#21262D] rounded-xl px-3 py-2 text-xs text-[#F0EDE6] outline-none"
            />
            <button
              type="button"
              onClick={handlePostStory}
              disabled={posting}
              className="w-full py-2.5 rounded-full bg-[#C9A84C] text-[#0D1117] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {t('stories.postCta')}
            </button>
          </div>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {activeGroup && currentStory && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col justify-between p-4">
          <div className="flex flex-col gap-2">
            <div className="flex gap-1">
              {activeGroup.stories.map((s, idx) => (
                <div key={s.id} className={`h-1 flex-1 rounded-full ${idx <= storyIdx ? 'bg-white' : 'bg-white/30'}`} />
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">{activeGroup.displayName}</span>
                {activeGroup.isVerified && <CheckCircle2 className="w-4 h-4 text-[#38BDF8]" />}
                {currentStory.locationName && (
                  <span className="text-[11px] text-[#CBD5E1]">📍 {currentStory.locationName}</span>
                )}
              </div>
              <button type="button" onClick={() => setActiveGroup(null)} className="text-white cursor-pointer">
                <X className="w-6 h-6" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 my-3 rounded-2xl overflow-hidden relative flex items-center justify-center bg-[#161B22]"
            onClick={() => {
              if (storyIdx + 1 < activeGroup.stories.length) setStoryIdx(storyIdx + 1);
              else setActiveGroup(null);
            }}
          >
            {currentStory.mediaType === "video" ? <video src={currentStory.mediaUrl} controls autoPlay playsInline onClick={(event) => event.stopPropagation()} className="w-full h-full object-contain" /> : <img src={currentStory.mediaUrl} alt="" className="w-full h-full object-cover" />}
            {currentStory.caption && (
              <div className="absolute bottom-4 inset-x-4 p-3 rounded-xl bg-black/65 text-white text-sm text-center">
                {currentStory.caption}
              </div>
            )}
          </div>

          {activeGroup.isOwn ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleOpenViewers}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#161B22] border border-[#21262D] text-white text-xs font-bold cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#38BDF8]" />
                  <span>{currentStory.viewsCount ?? 0}</span>
                </button>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {HIGHLIGHT_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handlePinHighlight(cat)}
                      className="px-2.5 py-1.5 rounded-full bg-[#1A1A2E] border border-[#C9A84C]/40 text-[#C9A84C] text-[10px] font-bold shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>{cat}</span>
                    </button>
                  ))}
                </div>
              </div>
              {pinSaved && (
                <span className="text-center text-[11px] font-bold text-[#3FB950]">✓</span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={t('stories.replyPlaceholder')}
                className="flex-1 bg-[#161B22] border border-[#21262D] rounded-full px-4 py-2.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => handleReply()}
                className="p-2.5 rounded-full bg-[#2563EB] text-white shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Who Viewed My Story Drawer */}
          {viewersOpen && (
            <div className="fixed inset-x-0 bottom-0 z-50 bg-[#161B22] border-t border-[#21262D] rounded-t-3xl p-5 max-h-[55vh] flex flex-col gap-3">
              <div className="flex items-center justify-between pb-2 border-b border-[#21262D]">
                <span className="font-serif text-sm font-bold text-[#F0EDE6] flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#38BDF8]" />
                  <span>{viewers.length}</span>
                </span>
                <button type="button" onClick={() => setViewersOpen(false)} className="text-[#8B949E] cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto flex flex-col gap-2.5">
                {viewers.map((v) => (
                  <div key={v.id} className="flex items-center gap-3">
                    {v.avatarUrl ? (
                      <img src={v.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#1A1A2E]" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-[#F0EDE6]">{v.displayName}</span>
                        {v.isVerified && <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8]" />}
                      </div>
                      {v.campus && <span className="text-[10px] text-[#8B949E]">🎓 {v.campus}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
