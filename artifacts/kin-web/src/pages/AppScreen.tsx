import React, { Suspense, lazy, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation } from 'wouter';
import {
  Flame,
  MessageCircle,
  Sparkles,
  User,
  Heart,
  X,
  Star,
  GraduationCap,
  Shield,
  ShieldCheck,
  Clock,
  LogOut,
  Send,
  Globe,
  Play,
  Pause,
  Video,
  Phone,
  Volume2,
  Mic,
  Square,
  Trash2,
  Check,
  CheckCheck,
  CheckCircle2,
  AlertCircle,
  ArrowDown,
  Loader2,
  Reply,
  Edit2,
  Flag,
  Plus,
  MoreHorizontal,
  EyeOff,
  Camera,
  Users,
  RotateCcw,
  Info,
  BadgeCheck,
  MapPin,
  Briefcase,
  Share2,
  Gift,
  Dices,
  Lock,
  SlidersHorizontal,
  Inbox,
  Image as ImageIcon,
} from 'lucide-react';
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from '@workspace/i18n';
import { AccountAppealPage } from '@/components/AccountAppealPage';
import { MarriageRoom } from '@/components/MarriageRoom';
import { ProfilePrompts } from '@/components/ProfilePrompts';
import { LiveKitCallModal } from '@/components/LiveKitCallModal';
import { useAuth } from '@/contexts/AuthContext';
import { getSupabaseClient } from '@/lib/supabase';
import { encryptMessage, decryptMessage } from '@/lib/e2eeService';
import { apiFetch, API_BASE } from '@/lib/api';
const TrendingView = lazy(() => import('@/components/TrendingView').then((m) => ({ default: m.TrendingView })));
const RushModal = lazy(() => import('@/components/RushModal').then((m) => ({ default: m.RushModal })));
const StoriesBar = lazy(() => import('@/components/StoriesBar').then((m) => ({ default: m.StoriesBar })));
const SecretCrushCard = lazy(() => import('@/components/SecretCrushCard').then((m) => ({ default: m.SecretCrushCard })));
const DatingFeed = lazy(() => import('@/components/DatingFeed').then((m) => ({ default: m.DatingFeed })));
import { Trophy, Menu, Wand2, Bell } from 'lucide-react';

function formatShortName(fullName: string | null | undefined): string {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  const first = parts[0].length > 12 ? `${parts[0].slice(0, 11)}…` : parts[0];
  if (parts.length === 1) return first;
  return `${first} ${parts[1][0]}.`;
}

function getIntentBadgeLabel(intent: string | null | undefined, t: (k: string) => string): string {
  const val = (intent || '').toLowerCase().replace(/[_-]+/g, ' ');
  if (val.includes('marriage')) return t('onboarding.occupation.seriousMarriage');
  if (val === 'serious' || val.includes('long term partner')) return t('onboarding.occupation.longTerm');
  if (val.includes('long term') && val.includes('short')) return t('onboarding.occupation.longTermOpenShort');
  if (val.includes('short term') && val.includes('long')) return t('onboarding.occupation.shortTermOpenLong');
  if (val === 'casual' || val.includes('short term fun')) return t('onboarding.occupation.casualDating');
  if (val.includes('new friends')) return t('onboarding.occupation.newFriends');
  return t('onboarding.occupation.figuringItOut');
}

function getDateKey(isoDateStr: string): string {
  const d = new Date(isoDateStr);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDateDivider(isoDateStr: string, t: (key: string) => string): string {
  const d = new Date(isoDateStr);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

  const dateKey = getDateKey(isoDateStr);
  if (dateKey === todayKey) return t('matches.today');
  if (dateKey === yesterdayKey) return t('matches.yesterday');

  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatMessageTime(isoDateStr: string): string {
  const d = new Date(isoDateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

async function getVideoDurationSeconds(file: File): Promise<number> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = objectUrl;
    return await new Promise<number>((resolve, reject) => {
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => reject(new Error('Could not read this video.'));
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function compressProfileImage(file: File): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Could not read this image.'));
    });
    for (const [maxDim, quality] of [[1200, 0.8], [900, 0.68], [720, 0.56]] as const) {
      const scale = Math.min(1, maxDim / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image processing is unavailable in this browser.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size > 0 && blob.size <= 2 * 1024 * 1024) return blob;
    }
    throw new Error('Photo must be 2 MB or smaller after compression.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface Candidate {
  id: string;
  name: string;
  age: number;
  location: string;
  occupation: string;
  isVerified?: boolean;
  intent: string;
  photoUrl: string;
  photos: string[];
  bio?: string | null;
  tags?: string[];
  voiceIntroPath?: string | null;
  voiceIntroDurationMs?: number | null;
  prompts?: Array<{ promptText: string; promptRw: string; answer: string }>;
  badges?: Array<{ key: string; label: string }>;
  previewOnly?: boolean;
}

const ALL_TAGS = [
  'faith', 'family', 'career', 'education', 'business',
  'travel', 'music', 'football', 'humor', 'kindness',
  'honesty', 'ambition', 'nature', 'cooking', 'reading',
  'art', 'fitness', 'technology', 'community', 'culture',
];

const EMPTY_CANDIDATE: Candidate = {
  id: '',
  name: '',
  age: 0,
  location: '',
  occupation: '',
  intent: '',
  photoUrl: '',
  photos: [],
};

import { KinnLogo } from '@/components/KinnLogo';
import { WebNotificationSetup } from '@/components/WebNotificationSetup';

export default function AppScreen() {
  const [, setLocation] = useLocation();
  const { user, token, signOut, isLoading: authLoading } = useAuth();
  const { t } = useTranslation();
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(getCurrentLanguage());

  const [activeTab, setActiveTab] = useState<'discover' | 'social' | 'admirers' | 'matches' | 'serious' | 'profile'>('discover');
  useEffect(() => {
    if (typeof window === "undefined") return;
    const requestedTab = new URLSearchParams(window.location.search).get("tab");
    if (requestedTab === "matches") setActiveTab("matches");
    else if (requestedTab === "likes" || requestedTab === "admirers") setActiveTab("admirers");
  }, []);
  const [socialSegment, setSocialSegment] = useState<'feed' | 'trending'>('feed');
  const [rushModalOpen, setRushModalOpen] = useState(false);
  const [mainMenuOpen, setMainMenuOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [webCallOpen, setWebCallOpen] = useState(false);
  const [webCallType, setWebCallType] = useState<'audio' | 'video'>('video');
  const [admirers, setAdmirers] = useState<any[]>([]);
  const [admirersCount, setAdmirersCount] = useState(0);
  const [unreadActivityCount, setUnreadActivityCount] = useState(0);
  const [postNotifications, setPostNotifications] = useState<Array<{ id: string; type: 'like' | 'comment'; actorName: string; text?: string }>>([]);
  const [accountStatus, setAccountStatus] = useState<string | null>(null);
  const [marriageProfile, setMarriageProfile] = useState<any>(null);
  const [sentProposals, setSentProposals] = useState<any[]>([]);
  const [isAdmirersUnblurred, setIsAdmirersUnblurred] = useState(false);
  const [isUnblurringAdmirers, setIsUnblurringAdmirers] = useState(false);
  const [matchingAdmirerId, setMatchingAdmirerId] = useState<string | null>(null);
  const [deckProfiles, setDeckProfiles] = useState<Candidate[]>([]);
  const [deckLoaded, setDeckLoaded] = useState(false);
  const [webFiltersOpen, setWebFiltersOpen] = useState(false);
  const [webLanguageFilter, setWebLanguageFilter] = useState('');
  const [webInterestFilter, setWebInterestFilter] = useState('');
  const [profileIndex, setProfileIndex] = useState(0);
  const [swipeChromeVisible, setSwipeChromeVisible] = useState(false);
  const deckPointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const [actedProfileIds, setActedProfileIds] = useState<Set<string>>(new Set());
  const [cardPhotoIndex, setCardPhotoIndex] = useState(0);
  const [showProfileDetail, setShowProfileDetail] = useState(false);
  const [currentProfileVideos, setCurrentProfileVideos] = useState<any[]>([]);
  const [currentProfileVideosLoading, setCurrentProfileVideosLoading] = useState(false);
  const [swipeHistory, setSwipeHistory] = useState<Array<{ index: number; candidateId: string }>>([]);
  const [swipesRemaining, setSwipesRemaining] = useState<number>(25);
  const [outOfSwipesOpen, setOutOfSwipesOpen] = useState(false);
  const [myInviteCode, setMyInviteCode] = useState<string>('KINN');
  const [claimingBonus, setClaimingBonus] = useState(false);
  const [goldenBids, setGoldenBids] = useState(3);
  const [matchAlert, setMatchAlert] = useState<string | null>(null);

  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [bioText, setBioText] = useState('');
  const [isSavingExtras, setIsSavingExtras] = useState(false);
  const [extrasError, setExtrasError] = useState<string | null>(null);
  const [extrasSuccess, setExtrasSuccess] = useState(false);

  const [voiceIntroPath, setVoiceIntroPath] = useState<string | null>(null);
  const [voiceIntroDurationMs, setVoiceIntroDurationMs] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isSavingVoice, setIsSavingVoice] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<any>(null);
  const profileAudioRef = useRef<HTMLAudioElement | null>(null);

  const candidateAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingCandidateAudio, setPlayingCandidateAudio] = useState(false);

  type WebChatMessage = {
    id: string;
    senderId: string;
    content: string;
    createdAt: string;
    promptKey?: string | null;
    status?: 'sending' | 'sent' | 'failed';
    localPlaintext?: string;
    mediaType?: 'text' | 'voice' | 'gift' | 'game_prompt' | 'date_invite';
    mediaUrl?: string | null;
    reactions?: Record<string, string[]>;
    gameData?: { question: string; answers: Record<string, string> } | null;
    replyToId?: string | null;
    replyTo?: { id: string; senderId: string; content: string } | null;
    editedAt?: string | null;
    deletedAt?: string | null;
    deliveredAt?: string | null;
    readAt?: string | null;
  };

  const [selectedMatch, setSelectedMatch] = useState<any | null>(null);
  const [chatSection, setChatSection] = useState<'messages' | 'matches'>('messages');
  const [sendingLikeRequestId, setSendingLikeRequestId] = useState<string | null>(null);
  const [likeRequestSentIds, setLikeRequestSentIds] = useState<Set<string>>(new Set());
  const [profileSection, setProfileSection] = useState<'overview' | 'media' | 'settings' | 'edit' | 'discovery' | 'privacy' | 'preferences' | 'account' | 'preview' | 'verification' | 'membership'>('overview');
  const [managedPhotos, setManagedPhotos] = useState<any[]>([]);
  const [managedVideos, setManagedVideos] = useState<any[]>([]);
  const [managedVideosLoading, setManagedVideosLoading] = useState(false);
  const [managedVideosError, setManagedVideosError] = useState("");
  const [videoUploadBusy, setVideoUploadBusy] = useState(false);
  const [profileMediaTab, setProfileMediaTab] = useState<'photos' | 'videos'>('photos');
  const [managedPhotosLoading, setManagedPhotosLoading] = useState(false);
  const [managedPhotosError, setManagedPhotosError] = useState('');
  const [photoUploadBusy, setPhotoUploadBusy] = useState(false);
  const [photoOrderBusy, setPhotoOrderBusy] = useState(false);
  const profilePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const profileVideoInputRef = useRef<HTMLInputElement | null>(null);
  const [chatMessages, setChatMessages] = useState<WebChatMessage[]>([]);
  const openingMessages = chatMessages.filter((message) => message.promptKey === 'opening_message');
  const isOpeningStage = Boolean(selectedMatch && openingMessages.length < 2 && (!selectedMatch.firstMessageSent || openingMessages.length > 0));
  const myOpeningMessageSent = openingMessages.some((message) => message.senderId === user?.id);
  const [inputMessage, setInputMessage] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [isCompletingPhase, setIsCompletingPhase] = useState(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [showNewMessagesPill, setShowNewMessagesPill] = useState(false);
  const [wsConnected, setWsConnected] = useState(true);
  const [realMatches, setRealMatches] = useState<any[]>([]);

  // Part 2 state: replies, edits, reports, typing, read receipts
  const [replyingToMessage, setReplyingToMessage] = useState<WebChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<WebChatMessage | null>(null);
  const [reportingTarget, setReportingTarget] = useState<{ reportedUserId: string; matchId?: string } | null>(null);
  const [reportReason, setReportReason] = useState<string>('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [reportError, setReportError] = useState('');
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(false);
  const [hideFromPeople, setHideFromPeople] = useState(false);

  // Chat Playground state: gifts, question game, read peek, voice notes
  const [activeGiftOverlay, setActiveGiftOverlay] = useState<string | null>(null);
  const [gameAnswersDraft, setGameAnswersDraft] = useState<Record<string, string>>({});
  const [unlockedReadTimes, setUnlockedReadTimes] = useState<Record<string, string | null>>({});
  const [chatRecording, setChatRecording] = useState(false);
  const [playingChatVoiceId, setPlayingChatVoiceId] = useState<string | null>(null);
  const chatMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chatAudioChunksRef = useRef<Blob[]>([]);
  const chatVoiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const [wingmanLoading, setWingmanLoading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !token) setLocation('/welcome');
  }, [authLoading, token, setLocation]);

  const refreshMarriageProfile = useCallback(async () => {
    if (!token) return;
    const response = await apiFetch('/api/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error('PROFILE_FETCH_FAILED');
    const data = await response.json();
    setMarriageProfile(data);
    const nextAccountStatus = data.accountStatus ?? data.account_status ?? 'active';
    setAccountStatus(nextAccountStatus);
    setIsSelfieVerified(Boolean(data.isVerified || data.selfieStatus === 'verified'));
    setIsIncognito(Boolean(data.isIncognito));
    const photoCount = Number(data.photoCount ?? data.photo_count ?? 0);
    if (nextAccountStatus !== 'banned' && (photoCount < 2 || !data.onboardingComplete)) {
      setLocation('/onboarding/occupation');
    }
  }, [token, setLocation]);

  useEffect(() => {
    if (!token) {
      setUnreadActivityCount(0);
      return;
    }
    let active = true;
    const refreshUnreadCount = async () => {
      const countResponse = await apiFetch('/api/notifications/unread-count', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (countResponse.ok) {
        const data = await countResponse.json();
        if (active) setUnreadActivityCount(Number(data.unreadCount) || 0);
      }
      if (activeTab === 'admirers' || notifOpen) {
        const readResponse = await apiFetch('/api/notifications/read', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (readResponse.ok && active) setUnreadActivityCount(0);
      }
    };
    void refreshUnreadCount().catch((error) => console.error('Failed to refresh activity notifications', error));
    return () => {
      active = false;
    };
  }, [activeTab, notifOpen, token]);

  // Milestones 2-6 state: search reveal, photo compliments, selfie verify, incognito, date spots, PWA install
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchCount, setSearchCount] = useState(0);
  const [searchesUnmasked, setSearchesUnmasked] = useState(false);
  const [revealedSearchers, setRevealedSearchers] = useState<any[]>([]);
  const [complimentModalOpen, setComplimentModalOpen] = useState(false);
  const [complimentText, setComplimentText] = useState('');
  const [complimentSentToast, setComplimentSentToast] = useState(false);
  const [isSelfieVerified, setIsSelfieVerified] = useState(false);
  const [selfieModalOpen, setSelfieModalOpen] = useState(false);
  const [selfieCameraReady, setSelfieCameraReady] = useState(false);
  const [selfieCameraError, setSelfieCameraError] = useState<string | null>(null);
  const [isSubmittingSelfie, setIsSubmittingSelfie] = useState(false);
  const selfieVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfieStreamRef = useRef<MediaStream | null>(null);
  const selfieFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isIncognito, setIsIncognito] = useState(false);
  const [discoverySnoozedUntil, setDiscoverySnoozedUntil] = useState<string | null>(null);
  const [hiddenPeople, setHiddenPeople] = useState<Array<{ userId: string; fullName: string | null }>>([]);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyError, setPrivacyError] = useState('');
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [dateSpotName, setDateSpotName] = useState('');
  const [dateSpotArea, setDateSpotArea] = useState('');
  const [dateTimeText, setDateTimeText] = useState('');
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<any>(null);
  const [showIosPwaModal, setShowIosPwaModal] = useState(false);

  // Discover Part B state: People list
  type WebPersonItem = {
    id: string;
    firstName: string;
    age?: number | null;
    campusName?: string | null;
    faculty?: string | null;
    city?: string | null;
    district?: string | null;
    bio?: string | null;
    tags: string[];
    photoUrl?: string | null;
    isVerified: boolean;
    hasInterested: boolean;
  };

  const [people, setPeople] = useState<WebPersonItem[]>([]);
  const [isLoadingPeople, setIsLoadingPeople] = useState(false);
  const [peopleOffset, setPeopleOffset] = useState<number | null>(0);
  const [hasMorePeople, setHasMorePeople] = useState(true);
  const [dailyPeopleLimitReached, setDailyPeopleLimitReached] = useState(false);
  const [approachingPeopleIds, setApproachingPeopleIds] = useState<Set<string>>(new Set());

  // Discover Part A state: Posts feed
  type WebPostItem = {
    id: string;
    authorId: string;
    firstName: string;
    age?: number | null;
    location?: string | null;
    isVerified: boolean;
    text: string;
    photoUrls: string[];
    videoUrl?: string | null;
    createdAt: string;
    isLiked: boolean;
    isOwn: boolean;
    likeCount?: number | null;
  };

  const isPeopleEnabled =
    import.meta.env.VITE_PEOPLE_ENABLED === 'true' ||
    import.meta.env.PEOPLE_ENABLED === 'true';
  const isRequestsEnabled =
    import.meta.env.VITE_REQUESTS_ENABLED !== 'false' &&
    import.meta.env.REQUESTS_ENABLED !== 'false';

  // Discover Part C state: Wants to talk requests
  type WebTalkRequestItem = {
    id: string;
    senderId: string;
    firstName: string;
    age?: number | null;
    campusName?: string | null;
    faculty?: string | null;
    city?: string | null;
    district?: string | null;
    bio?: string | null;
    tags: string[];
    photoUrl?: string | null;
    isVerified: boolean;
    createdAt: string;
  };

  const [pendingRequests, setPendingRequests] = useState<WebTalkRequestItem[]>([]);
  const [isLoadingRequests, setIsLoadingRequests] = useState(false);
  const [isAcceptingRequest, setIsAcceptingRequest] = useState(false);
  const [isDecliningRequest, setIsDecliningRequest] = useState(false);
  const [sentRequestIds, setSentRequestIds] = useState<Set<string>>(new Set());

  const [discoverSegment, setDiscoverSegment] = useState<
    'requests' | 'forYou' | 'swipe' | 'deck' | 'feed' | 'posts' | 'people'
  >('swipe');
  useEffect(() => {
    if (activeTab === "discover" && discoverSegment === "swipe") setSwipeChromeVisible(false);
  }, [activeTab, discoverSegment]);
  const [posts, setPosts] = useState<WebPostItem[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState(false);
  const [, setPostsCursor] = useState<string | null>(null);
  const [isCreatePostModalOpen, setIsCreatePostModalOpen] = useState(false);
  const [createPostText, setCreatePostText] = useState('');
  const [createPostPhotos, setCreatePostPhotos] = useState<File[]>([]);
  const [createPostPhotoPreviews, setCreatePostPhotoPreviews] = useState<string[]>([]);
  const [isSubmittingPost, setIsSubmittingPost] = useState(false);
  const [createPostError, setCreatePostError] = useState<string | null>(null);
  const [postActionTarget, setPostActionTarget] = useState<WebPostItem | null>(null);
  const [postReportOpen, setPostReportOpen] = useState(false);
  const [postReportReason, setPostReportReason] = useState('');
  const [isSubmittingPostReport, setIsSubmittingPostReport] = useState(false);
  const [postReportError, setPostReportError] = useState('');
  const [postCommentsTarget, setPostCommentsTarget] = useState<WebPostItem | null>(null);
  const [postComments, setPostComments] = useState<Array<{ id: string; firstName: string; text: string }>>([]);
  const [postCommentsLoading, setPostCommentsLoading] = useState(false);
  const [postCommentDraft, setPostCommentDraft] = useState('');
  const [sendingPostComment, setSendingPostComment] = useState(false);

  function formatWebRelativeTime(isoDateStr: string): string {
    const d = new Date(isoDateStr);
    const now = Date.now();
    const diffSec = Math.floor((now - d.getTime()) / 1000);
    if (diffSec < 60) return 'now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d`;
  }

  const fetchWebPosts = useCallback(async (cursor?: string | null) => {
    setIsLoadingPosts(true);
    try {
      const url = cursor ? `/api/posts?limit=10&cursor=${encodeURIComponent(cursor)}` : '/api/posts?limit=10';
      const res = await apiFetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        if (!cursor) {
          setPosts(data.posts ?? []);
        } else {
          setPosts((prev) => [...prev, ...(data.posts ?? [])]);
        }
        setPostsCursor(data.nextCursor ?? null);
      }
    } catch {
      // non-fatal
    } finally {
      setIsLoadingPosts(false);
    }
  }, [token]);

  useEffect(() => {
    if ((activeTab === 'discover' || activeTab === 'social') && (discoverSegment === 'forYou' || discoverSegment === 'posts')) {
      fetchWebPosts();
    }
  }, [activeTab, discoverSegment, fetchWebPosts]);

  const fetchWebPeople = useCallback(async (offset = 0) => {
    if (!token) return;
    try {
      setIsLoadingPeople(true);
      const res = await apiFetch(`/api/people?limit=10&offset=${offset}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const incoming: WebPersonItem[] = data.people ?? [];
        if (offset === 0) {
          setPeople(incoming);
        } else {
          setPeople((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
          });
        }
        setPeopleOffset(data.nextOffset ?? null);
        setHasMorePeople(Boolean(data.hasMore));
        setDailyPeopleLimitReached(Boolean(data.dailyLimitReached));
      }
    } catch {
      // non-fatal
    } finally {
      setIsLoadingPeople(false);
    }
  }, [token]);

  useEffect(() => {
    if (activeTab === 'discover' && discoverSegment === 'people') {
      fetchWebPeople(0);
    }
  }, [activeTab, discoverSegment, fetchWebPeople]);

  const handleWebApproach = async (person: WebPersonItem) => {
    if (!token || person.hasInterested || approachingPeopleIds.has(person.id)) return;
    setApproachingPeopleIds((prev) => new Set(prev).add(person.id));
    try {
      const res = await apiFetch('/api/interests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ toUserId: person.id }),
      });
      if (res.status === 429) {
        alert(t('errors.interestDailyLimit'));
        return;
      }
      if (res.ok) {
        setPeople((prev) =>
          prev.map((p) => (p.id === person.id ? { ...p, hasInterested: true } : p))
        );
      }
    } catch {
      alert(t('errors.generic'));
    } finally {
      setApproachingPeopleIds((prev) => {
        const next = new Set(prev);
        next.delete(person.id);
        return next;
      });
    }
  };

  const fetchWebPendingRequests = useCallback(async () => {
    if (!token || !isRequestsEnabled) return;
    try {
      setIsLoadingRequests(true);
      const res = await apiFetch('/api/requests/pending', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPendingRequests(data ?? []);
      }
    } catch {
      // non-fatal
    } finally {
      setIsLoadingRequests(false);
    }
  }, [token, isRequestsEnabled]);

  useEffect(() => {
    if (
      (activeTab === 'discover' && (discoverSegment === 'requests' || discoverSegment === 'deck')) ||
      (activeTab === 'admirers' && activityFilter === 'requests')
    ) {
      fetchWebPendingRequests();
    }
  }, [activeTab, discoverSegment, activityFilter, fetchWebPendingRequests]);

  const handleAcceptTalkRequest = async (requestId: string) => {
    if (!token || isAcceptingRequest) return;
    setIsAcceptingRequest(true);
    const req = pendingRequests.find((r) => r.id === requestId);
    try {
      const res = await apiFetch(`/api/requests/${requestId}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
        setMatchAlert(req?.firstName ? t('discover.matchAlert', { name: req.firstName }) : t('matches.newMatchTitle'));
        setTimeout(() => setMatchAlert(null), 4000);
        apiFetch('/api/matches', { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => (r.ok ? r.json() : []))
          .then((data) => {
            if (Array.isArray(data)) setRealMatches(data);
          })
          .catch(() => {});
      }
    } catch {
      alert(t('errors.generic'));
    } finally {
      setIsAcceptingRequest(false);
    }
  };

  const handleDeclineTalkRequest = async (requestId: string) => {
    if (!token || isDecliningRequest) return;
    setIsDecliningRequest(true);
    try {
      const res = await apiFetch(`/api/requests/${requestId}/decline`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
      }
    } catch {
      alert(t('errors.generic'));
    } finally {
      setIsDecliningRequest(false);
    }
  };

  const handleSendTalkRequest = async (person: WebPersonItem) => {
    if (!token || sentRequestIds.has(person.id)) return;
    try {
      const res = await apiFetch('/api/requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ toUserId: person.id }),
      });
      if (res.status === 429) {
        alert(t('errors.requestDailyLimit'));
        return;
      }
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        if (err?.code === 'DUPLICATE_REQUEST') {
          alert(t('errors.requestAlreadySent'));
        } else {
          alert(t('errors.generic'));
        }
        return;
      }
      setSentRequestIds((prev) => new Set(prev).add(person.id));
    } catch {
      alert(t('errors.generic'));
    }
  };

  const handleToggleLikePost = async (postId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const newLiked = !p.isLiked;
        let newLikeCount = p.likeCount;
        if (p.isOwn && p.likeCount !== null && p.likeCount !== undefined) {
          newLikeCount = newLiked ? p.likeCount + 1 : Math.max(0, p.likeCount - 1);
        }
        return {
          ...p,
          isLiked: newLiked,
          likeCount: newLikeCount,
        };
      })
    );

    try {
      const res = await apiFetch(`/api/posts/${postId}/like`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        fetchWebPosts();
      }
    } catch {
      fetchWebPosts();
    }
  };

  const openPostComments = async (post: WebPostItem) => {
    if (!token) return;
    setPostCommentsTarget(post);
    setPostComments([]);
    setPostCommentDraft('');
    setPostCommentsLoading(true);
    try {
      const response = await apiFetch(`/api/posts/${post.id}/comments`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('COMMENTS_LOAD_FAILED');
      setPostComments(await response.json());
    } catch {
      alert(t('errors.generic'));
      setPostCommentsTarget(null);
    } finally {
      setPostCommentsLoading(false);
    }
  };

  const sendPostComment = async () => {
    if (!token || !postCommentsTarget || !postCommentDraft.trim() || sendingPostComment) return;
    setSendingPostComment(true);
    try {
      const response = await apiFetch(`/api/posts/${postCommentsTarget.id}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ text: postCommentDraft.trim() }),
      });
      if (!response.ok) throw new Error('COMMENT_SEND_FAILED');
      const comment = await response.json();
      setPostComments((previous) => [...previous, comment]);
      setPostCommentDraft('');
    } catch {
      alert(t('errors.generic'));
    } finally {
      setSendingPostComment(false);
    }
  };

  const handleHidePostAuthor = async (post: WebPostItem) => {
    try {
      await apiFetch(`/api/posts/${post.id}/hide-author`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setPosts((prev) => prev.filter((p) => p.authorId !== post.authorId));
      setPostActionTarget(null);
    } catch {
      // non-fatal
    }
  };

  const handleDeletePost = async (post: WebPostItem) => {
    try {
      const res = await apiFetch(`/api/posts/${post.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        setPostActionTarget(null);
      }
    } catch {
      // non-fatal
    }
  };

  const handleReportPost = async () => {
    if (!postActionTarget || !postReportReason) return;
    setIsSubmittingPostReport(true);
    setPostReportError('');
    try {
      const res = await apiFetch(`/api/posts/${postActionTarget.id}/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: postReportReason }),
      });
      if (!res.ok) throw new Error('Post report submission failed');
      setPostReportOpen(false);
      setPostActionTarget(null);
      setPostReportReason('');
    } catch {
      setPostReportError(t('chat.reportFailed'));
    } finally {
      setIsSubmittingPostReport(false);
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const files = Array.from(e.target.files).slice(0, 2 - createPostPhotos.length);
    const validImages = files.filter(f => f.type.startsWith('image/'));
    if (validImages.length === 0) return;

    setCreatePostPhotos(prev => [...prev, ...validImages].slice(0, 2));
    const previews = validImages.map(f => URL.createObjectURL(f));
    setCreatePostPhotoPreviews(prev => [...prev, ...previews].slice(0, 2));
  };

  const handleRemovePhoto = (idx: number) => {
    setCreatePostPhotos(prev => prev.filter((_, i) => i !== idx));
    setCreatePostPhotoPreviews(prev => prev.filter((_, i) => i !== idx));
  };

  const handleCreatePost = async () => {
    if (!createPostText.trim() || isSubmittingPost) return;
    setIsSubmittingPost(true);
    setCreatePostError(null);

    try {
      const uploadedPaths: string[] = [];

      for (const file of createPostPhotos) {
        const compressedFile = await compressProfileImage(file);

        const urlRes = await apiFetch('/api/posts/media/upload-url', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!urlRes.ok) throw new Error('Failed to get upload URL');
        const { path, token: uploadToken } = await urlRes.json();

        const { error: postPhotoUploadError } = await getSupabaseClient().storage
          .from('post-photos')
          .uploadToSignedUrl(path, uploadToken, compressedFile, { contentType: 'image/jpeg' });
        if (postPhotoUploadError) throw new Error(postPhotoUploadError.message || 'Upload failed');

        const confRes = await apiFetch('/api/posts/media/confirm', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ path }),
        });
        if (!confRes.ok) throw new Error('Confirmation failed');
        uploadedPaths.push(path);
      }

      const res = await apiFetch('/api/posts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text: createPostText.trim(),
          photoPaths: uploadedPaths,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (err.code === 'POST_CONTACT_INFO') {
          setCreatePostError(t('errors.postContactInfo'));
        } else if (err.code === 'POST_DAILY_LIMIT') {
          setCreatePostError(t('errors.postDailyLimit'));
        } else if (err.code === 'MAX_ACTIVE_POSTS') {
          setCreatePostError(t('errors.maxActivePosts'));
        } else if (err.code === 'POST_TOO_LONG') {
          setCreatePostError(t('errors.postTooLong'));
        } else {
          setCreatePostError(t('errors.generic'));
        }
        setIsSubmittingPost(false);
        return;
      }

      setCreatePostText('');
      setCreatePostPhotos([]);
      setCreatePostPhotoPreviews([]);
      setIsCreatePostModalOpen(false);
      window.alert(t('posts.pendingReview'));
      fetchWebPosts();
    } catch {
      setCreatePostError(t('errors.generic'));
    } finally {
      setIsSubmittingPost(false);
    }
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const typingTimeoutRef = useRef<any>(null);
  const lastTypingSentRef = useRef<number>(0);

  function scrollToBottom(smooth = false) {
    if (scrollContainerRef.current) {
      if (smooth) {
        scrollContainerRef.current.scrollTo({
          top: scrollContainerRef.current.scrollHeight,
          behavior: 'smooth',
        });
      } else {
        scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
      }
    }
  }

  // WebSocket for Real-time chat & phase updates
  useEffect(() => {
    if (!token || !selectedMatch?.id || String(selectedMatch.id).startsWith('demo-')) {
      return;
    }

    const wsUrl = API_BASE.replace(/^http/, 'ws') + '/ws';
    let active = true;
    let timer: any = null;

    function connectWs() {
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!active) return;
          setWsConnected(true);
          ws.send(JSON.stringify({ type: 'auth', token }));
          ws.send(JSON.stringify({ type: 'subscribe', matchId: selectedMatch.id }));
          ws.send(JSON.stringify({ type: 'delivered', matchId: selectedMatch.id }));
        };

        ws.onmessage = async (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'new_message' && data.message) {
              const incoming = data.message;
              const decrypted = await decryptMessage(incoming.content, selectedMatch.id);
              setChatMessages((prev) => {
                if (prev.some((m) => m.id === incoming.id)) return prev;
                return [
                  ...prev,
                  {
                    ...incoming,
                    content: decrypted,
                    status: 'sent',
                  },
                ];
              });
              if (!isNearBottom && incoming.senderId !== (user?.id || 'me')) {
                setShowNewMessagesPill(true);
              } else {
                setTimeout(() => scrollToBottom(true), 50);
              }
              // Mark read & acknowledge delivery for incoming message
              if (incoming.senderId !== (user?.id || 'me')) {
                apiFetch(`/api/matches/${selectedMatch.id}/read`, {
                  method: 'POST',
                  headers: { Authorization: `Bearer ${token}` },
                }).catch(() => {});
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'delivered', matchId: selectedMatch.id }));
                }
              }
            } else if (data.type === 'phase_updated' && data.match) {
              setSelectedMatch((prev: any) => ({
                ...prev,
                ...data.match,
              }));
            } else if (data.type === 'typing' && data.matchId === selectedMatch.id && data.userId !== (user?.id || 'me')) {
              setIsOtherTyping(true);
              if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
              typingTimeoutRef.current = setTimeout(() => setIsOtherTyping(false), 3500);
            } else if (data.type === 'messages_delivered' && data.matchId === selectedMatch.id) {
              setChatMessages((prev) =>
                prev.map((m) => {
                  if ((m.senderId === user?.id || m.senderId === 'me') && !m.deliveredAt) {
                    return { ...m, deliveredAt: data.deliveredAt };
                  }
                  return m;
                })
              );
            } else if (data.type === 'messages_read' && data.matchId === selectedMatch.id) {
              setChatMessages((prev) =>
                prev.map((m) => {
                  if ((m.senderId === user?.id || m.senderId === 'me') && !m.readAt) {
                    return { ...m, readAt: data.readAt, deliveredAt: m.deliveredAt || data.readAt };
                  }
                  return m;
                })
              );
            } else if (data.type === 'message_edited' && data.message && data.message.matchId === selectedMatch.id) {
              const updated = data.message;
              const decrypted = await decryptMessage(updated.content, selectedMatch.id);
              setChatMessages((prev) =>
                prev.map((m) => (m.id === updated.id ? { ...m, ...updated, content: decrypted } : m))
              );
            } else if (data.type === 'message_reaction' && data.matchId === selectedMatch.id) {
              setChatMessages((prev) =>
                prev.map((m) => (m.id === data.messageId ? { ...m, reactions: data.reactions } : m))
              );
            } else if (data.type === 'game_updated' && data.matchId === selectedMatch.id) {
              setChatMessages((prev) =>
                prev.map((m) => (m.id === data.messageId ? { ...m, gameData: data.gameData } : m))
              );
            } else if (data.type === 'chat_gift' && data.matchId === selectedMatch.id) {
              setActiveGiftOverlay(data.giftType || 'rose');
              setTimeout(() => setActiveGiftOverlay(null), 2500);
            } else if (data.type === 'message_deleted' && data.matchId === selectedMatch.id) {
              setChatMessages((prev) =>
                prev.map((m) =>
                  m.id === data.messageId
                    ? { ...m, deletedAt: data.deletedAt || new Date().toISOString(), content: '' }
                    : m
                )
              );
            }
          } catch {}
        };

        ws.onclose = () => {
          if (!active) return;
          setWsConnected(false);
          wsRef.current = null;
          timer = setTimeout(connectWs, 3000);
        };

        ws.onerror = () => {
          if (!active) return;
          setWsConnected(false);
          ws.close();
        };
      } catch {
        setWsConnected(false);
      }
    }

    connectWs();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [selectedMatch?.id, token, user?.id, isNearBottom]);

  useEffect(() => {
    if (!token) return;
    apiFetch('/api/matches', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setRealMatches(data);
        }
      })
      .catch(() => {});
  }, [token, activeTab]);

  async function handleOpenMatch(match: any) {
    setSelectedMatch(match);
    setShowNewMessagesPill(false);
    setIsNearBottom(true);
    setReplyingToMessage(null);
    setEditingMessage(null);

    if (!token || !match.id || String(match.id).startsWith('demo-')) {
      setChatMessages([
        {
          id: '1',
          senderId: match.otherUserId || 'other',
          content: match.lastMessage || 'Muraho neza! Nshimishijwe no guhura nawe.',
          createdAt: new Date().toISOString(),
          status: 'sent',
        },
      ]);
      setTimeout(() => scrollToBottom(), 50);
      return;
    }
    try {
      const res = await apiFetch(`/api/matches/${match.id}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const msgs = await res.json();
        const decryptedMsgs = await Promise.all(
          msgs.map(async (m: any) => ({
            ...m,
            content: m.deletedAt ? '' : await decryptMessage(m.content, match.id),
            status: 'sent' as const,
          }))
        );
        setChatMessages(decryptedMsgs);
        setTimeout(() => scrollToBottom(), 50);
      }
      // Acknowledge read receipt on server
      apiFetch(`/api/matches/${match.id}/read`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'delivered', matchId: match.id }));
      }
    } catch {
      // fallback
    }
  }

  async function handleOpenMatchById(matchId: string) {
    setActiveTab('matches');
    let match = realMatches.find((item: any) => item.id === matchId);
    if (!match && token) {
      const res = await apiFetch('/api/matches', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const matches = await res.json();
        if (Array.isArray(matches)) {
          setRealMatches(matches);
          match = matches.find((item: any) => item.id === matchId);
        }
      }
    }
    if (match) {
      await handleOpenMatch(match);
    } else {
      setSelectedMatch({ id: matchId });
    }
  }

  // Open the conversation targeted by a Web Push notification. Remove the
  // one-shot query parameter first so refreshes do not reopen the same chat.
  useEffect(() => {
    if (!token || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const matchId = params.get('matchId');
    if (!matchId) return;
    params.delete('matchId');
    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
    );
    void handleOpenMatchById(matchId);
  }, [token]);

  function handleStartReply(msg: WebChatMessage) {
    setEditingMessage(null);
    setReplyingToMessage(msg);
    if (textareaRef.current) textareaRef.current.focus();
  }

  function handleStartEdit(msg: WebChatMessage) {
    setReplyingToMessage(null);
    setEditingMessage(msg);
    setInputMessage(msg.content);
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.style.height = 'auto';
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
        }
      }, 10);
    }
  }

  async function handleDeleteMessage(msgId: string) {
    setChatMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, deletedAt: new Date().toISOString(), content: '' } : m))
    );
    try {
      await apiFetch(`/api/messages/${msgId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {}
  }

  async function handleSubmitReport() {
    if (!reportingTarget || !reportReason) return;
    setIsSubmittingReport(true);
    setReportError('');
    try {
      const response = await apiFetch('/api/reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          reportedUserId: reportingTarget.reportedUserId,
          ...(reportingTarget.matchId ? { matchId: reportingTarget.matchId } : {}),
          reason: reportReason,
        }),
      });
      if (!response.ok) throw new Error('Report submission failed');
      setReportSuccess(true);
      setTimeout(() => {
        setReportingTarget(null);
        setReportReason('');
        setReportSuccess(false);
        setIsSubmittingReport(false);
      }, 1500);
    } catch {
      setReportError(t('chat.reportFailed'));
      setIsSubmittingReport(false);
    }
  }

  async function handleSendMessage(textToSend?: string, retryLocalId?: string) {
    const text = (textToSend ?? inputMessage).trim();
    if (!text || !selectedMatch) return;

    if (editingMessage) {
      const msgId = editingMessage.id;
      setEditingMessage(null);
      setInputMessage('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';

      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, content: text, editedAt: new Date().toISOString() } : m
        )
      );

      try {
        const encrypted = await encryptMessage(text, selectedMatch.id);
        const res = await apiFetch(`/api/messages/${msgId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ content: encrypted }),
        });
        if (!res.ok) throw new Error('Edit failed');
        const updated = await res.json();
        setChatMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, ...updated, content: text } : m))
        );
      } catch {
        // non-fatal
      }
      return;
    }

    const currentReply = replyingToMessage;
    setReplyingToMessage(null);

    const localId = retryLocalId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const tempMsg: WebChatMessage = {
      id: localId,
      senderId: user?.id || 'me',
      content: text,
      promptKey: isOpeningStage ? 'opening_message' : null,
      localPlaintext: text,
      replyToId: currentReply?.id ?? null,
      replyTo: currentReply
        ? { id: currentReply.id, senderId: currentReply.senderId, content: currentReply.content }
        : null,
      createdAt: new Date().toISOString(),
      status: 'sending',
    };

    if (retryLocalId) {
      setChatMessages((prev) =>
        prev.map((m) => (m.id === retryLocalId ? { ...m, status: 'sending' } : m))
      );
    } else {
      setInputMessage('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
      setChatMessages((prev) => [...prev, tempMsg]);
      setTimeout(() => scrollToBottom(true), 50);
    }

    if (!token || !selectedMatch.id || String(selectedMatch.id).startsWith('demo-')) {
      setTimeout(() => {
        setChatMessages((prev) =>
          prev.map((m) => (m.id === localId ? { ...m, status: 'sent' } : m))
        );
      }, 300);
      return;
    }

    try {
      setIsSendingMessage(true);
      const encrypted = await encryptMessage(text, selectedMatch.id);
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          content: encrypted,
          replyToId: currentReply?.id ?? null,
          ...(isOpeningStage ? { promptKey: 'opening_message' } : {}),
        }),
      });

      if (!res.ok) throw new Error('Send failed');

      const savedMessage = await res.json();
      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === localId
            ? { ...m, id: savedMessage.id, promptKey: savedMessage.promptKey ?? tempMsg.promptKey, status: 'sent', replyTo: tempMsg.replyTo }
            : m
        )
      );
    } catch {
      setChatMessages((prev) =>
        prev.map((m) => (m.id === localId ? { ...m, status: 'failed' } : m))
      );
    } finally {
      setIsSendingMessage(false);
    }
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!selectedMatch?.id || !token || messageId.startsWith('local-')) return;
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/messages/react`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messageId, emoji }),
      });
      if (res.ok) {
        const data = await res.json();
        setChatMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions } : m))
        );
      }
    } catch {}
  }

  async function handleSendGamePrompt() {
    if (!selectedMatch?.id || !token) return;
    const questions = [
      t('playground.icebreaker1'),
      t('playground.icebreaker2'),
      t('playground.icebreaker3'),
    ];
    const question = questions[Math.floor(Math.random() * questions.length)];
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          content: question,
          mediaType: 'game_prompt',
          gameData: { question, answers: {} },
        }),
      });
      if (res.ok) {
        const saved = await res.json();
        setChatMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, { ...saved, status: 'sent' }]));
      }
    } catch {}
  }

  async function handleSubmitGameAnswer(messageId: string) {
    const answer = (gameAnswersDraft[messageId] || '').trim();
    if (!answer || !selectedMatch?.id || !token) return;
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/game/answer`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ messageId, answer }),
      });
      if (res.ok) {
        const data = await res.json();
        setGameAnswersDraft((prev) => ({ ...prev, [messageId]: '' }));
        setChatMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, gameData: data.gameData } : m))
        );
      }
    } catch {}
  }

  async function handleReviveMatch() {
    if (!selectedMatch?.id || !token) return;
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/revive`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ussdDialerUrl) {
          window.alert(t('payments.pendingReview'));
          window.location.assign(data.ussdDialerUrl);
          return;
        }
        setSelectedMatch((prev: any) => ({ ...prev, expiresAt: data.expiresAt, isRevived: true, status: 'active' }));
      }
    } catch {}
  }

  async function handlePeekReadReceipt() {
    if (!selectedMatch?.id || !token) return;
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/read-peek`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ussdDialerUrl) {
          window.alert(t('payments.pendingReview'));
          window.location.assign(data.ussdDialerUrl);
          return;
        }
        if (data.readTimes) {
          setUnlockedReadTimes(data.readTimes);
        }
      }
    } catch {}
  }

  async function handleToggleChatVoiceRecord() {
    if (!selectedMatch?.id || !token) return;
    if (chatRecording && chatMediaRecorderRef.current) {
      chatMediaRecorderRef.current.stop();
      setChatRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chatAudioChunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chatAudioChunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        try {
          const blob = new Blob(chatAudioChunksRef.current, { type: 'audio/webm' });
          if (blob.size === 0) throw new Error('VOICE_RECORDING_EMPTY');

          const uploadRes = await apiFetch('/api/media/voice-upload', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ matchId: selectedMatch.id, ext: 'webm' }),
          });
          if (!uploadRes.ok) throw new Error('VOICE_UPLOAD_URL_FAILED');
          const { uploadUrl, path } = await uploadRes.json();
          if (typeof uploadUrl !== 'string' || typeof path !== 'string') {
            throw new Error('VOICE_UPLOAD_URL_INVALID');
          }

          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'audio/webm' },
            body: blob,
          });
          if (!putRes.ok) throw new Error('VOICE_UPLOAD_FAILED');

          const msgRes = await apiFetch(`/api/matches/${selectedMatch.id}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              content: t('playground.recordVoice'),
              mediaType: 'voice',
              mediaUrl: path,
            }),
          });
          if (!msgRes.ok) throw new Error('VOICE_MESSAGE_SEND_FAILED');
          const saved = await msgRes.json();
          setChatMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, { ...saved, status: 'sent' }]));
        } catch {
          window.alert(t('errors.generic'));
        }
      };
      chatMediaRecorderRef.current = mr;
      mr.start();
      setChatRecording(true);
      setTimeout(() => {
        if (chatMediaRecorderRef.current?.state === 'recording') {
          chatMediaRecorderRef.current.stop();
          setChatRecording(false);
        }
      }, 60000);
    } catch {}
  }

  async function handlePlayChatVoice(msgId: string, mediaUrl?: string | null) {
    if (!mediaUrl) return;
    if (playingChatVoiceId === msgId && chatVoiceAudioRef.current) {
      chatVoiceAudioRef.current.pause();
      setPlayingChatVoiceId(null);
      return;
    }
    let playUrl = mediaUrl;
    if (!mediaUrl.startsWith('http') && !mediaUrl.startsWith('data:') && token) {
      try {
        const res = await apiFetch(`/api/media/chat-voice/url?path=${encodeURIComponent(mediaUrl)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const d = await res.json();
          if (d.url) playUrl = d.url;
        }
      } catch {}
    }
    if (!chatVoiceAudioRef.current) {
      chatVoiceAudioRef.current = new Audio();
    }
    chatVoiceAudioRef.current.src = playUrl;
    chatVoiceAudioRef.current.onended = () => setPlayingChatVoiceId(null);
    chatVoiceAudioRef.current.play().catch(() => {});
    setPlayingChatVoiceId(msgId);
  }

  const fetchAdmirers = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiFetch('/api/likes/received', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAdmirers(Array.isArray(data.admirers) ? data.admirers : []);
        setAdmirersCount(data.count ?? 0);
        setIsAdmirersUnblurred(Boolean(data.isUnblurred));
      }
    } catch {}
  }, [token]);

  useEffect(() => {
    fetchAdmirers();
  }, [fetchAdmirers, activeTab]);

  async function handleUnblurAdmirers() {
    if (!token) return;
    setIsUnblurringAdmirers(true);
    try {
      const res = await apiFetch('/api/likes/unblur', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const payment = await res.json();
        if (payment.ussdDialerUrl) {
          window.alert(t('payments.pendingReview'));
          window.location.assign(payment.ussdDialerUrl);
        }
      } else {
        window.alert(t('errors.generic'));
      }
    } catch {
      window.alert(t('errors.generic'));
    } finally {
      setIsUnblurringAdmirers(false);
    }
  }

  async function handleSendLikeMatchRequest(admirerId: string) {
    if (!token || sendingLikeRequestId) return;
    setSendingLikeRequestId(admirerId);
    try {
      const res = await apiFetch('/api/requests', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ toUserId: admirerId }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Could not send match request.');
      setLikeRequestSentIds((current) => new Set(current).add(admirerId));
    } catch (error) { window.alert(error instanceof Error ? error.message : 'Could not send match request.'); }
    finally { setSendingLikeRequestId(null); }
  }

  async function handleInstantMatch(admirerId: string) {
    if (!token) return;
    setMatchingAdmirerId(admirerId);
    try {
      const res = await apiFetch('/api/likes/instant-match', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ admirerId }),
      });
      if (res.ok) {
        const data = await res.json();
        await fetchAdmirers();
        if (data.matchId) {
          await handleOpenMatchById(data.matchId);
        }
      }
    } finally {
      setMatchingAdmirerId(null);
    }
  }

  useEffect(() => {
    const handler = (e: any) => {
      e.preventDefault();
      setDeferredPwaPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    if (!token) return;
    apiFetch('/api/interests/sent', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data)) setSentProposals(data);
      })
      .catch(() => {});
    apiFetch('/api/notifications/searches', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setSearchCount(d.count ?? 0);
          setSearchesUnmasked(Boolean(d.isUnmasked));
          if (Array.isArray(d.searchers)) setRevealedSearchers(d.searchers);
        }
      })
      .catch(() => {});

    refreshMarriageProfile()
      .catch(() => {});
  }, [token, refreshMarriageProfile]);

  async function handleSearchName(q: string) {
    setSearchQuery(q);
    if (!token || q.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    try {
      const res = await apiFetch(`/api/people/search?q=${encodeURIComponent(q.trim())}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        setSearchResults(Array.isArray(d.results) ? d.results : []);
      }
    } catch {}
  }

  async function handleRevealSearches() {
    if (!token) return;
    try {
      const res = await apiFetch('/api/notifications/searches/reveal', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const d = await res.json();
        if (d.ussdDialerUrl) {
          window.location.assign(d.ussdDialerUrl);
          window.alert(t('payments.pendingReview'));
          return;
        }
        setSearchesUnmasked(true);
        if (Array.isArray(d.searchers)) setRevealedSearchers(d.searchers);
      }
    } catch {}
  }

  async function handleSendPhotoCompliment() {
    if (!token || !complimentText.trim() || !currentProfile.id) return;
    const photos = currentProfile.photos?.length ? currentProfile.photos : [currentProfile.photoUrl];
    const activePhoto = photos[cardPhotoIndex] || currentProfile.photoUrl;
    try {
      const res = await apiFetch('/api/photos/compliment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          targetProfileId: currentProfile.id,
          photoUrl: activePhoto,
          commentText: complimentText.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ussdDialerUrl) {
          window.location.assign(data.ussdDialerUrl);
          window.alert(t('payments.pendingReview'));
          return;
        }
        setComplimentText('');
        setComplimentModalOpen(false);
        setComplimentSentToast(true);
        setTimeout(() => setComplimentSentToast(false), 2000);
      }
    } catch {}
  }

  function stopSelfieCamera() {
    selfieStreamRef.current?.getTracks().forEach((track) => track.stop());
    selfieStreamRef.current = null;
    if (selfieVideoRef.current) selfieVideoRef.current.srcObject = null;
    setSelfieCameraReady(false);
  }

  async function openSelfieCamera() {
    setSelfieCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setSelfieCameraError('Live camera is unavailable here. Use the phone camera option below.');
      selfieFileInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } },
      });
      selfieStreamRef.current = stream;
      if (selfieVideoRef.current) {
        selfieVideoRef.current.srcObject = stream;
        await selfieVideoRef.current.play();
      }
      setSelfieCameraReady(true);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setSelfieCameraError(name === 'NotAllowedError'
        ? 'Camera permission was denied. Allow camera access in browser settings, or use the phone camera option below.'
        : 'Could not open the camera. Check camera availability or use the phone camera option below.');
    }
  }

  async function submitSelfieBlob(blob: Blob) {
    if (!token) return;
    setIsSubmittingSelfie(true);
    setSelfieCameraError(null);
    try {
      const uploadUrlRes = await apiFetch('/api/me/verify-selfie/upload-url', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!uploadUrlRes.ok) {
        const detail = await uploadUrlRes.json().catch(() => ({}));
        throw new Error(detail.error || 'SELFIE_UPLOAD_URL_FAILED');
      }
      const { uploadUrl, path } = await uploadUrlRes.json();
      const uploadRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/jpeg' },
        body: blob,
      });
      if (!uploadRes.ok) throw new Error('SELFIE_UPLOAD_FAILED');
      const submitRes = await apiFetch('/api/me/verify-selfie', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ path }),
      });
      if (!submitRes.ok) {
        const detail = await submitRes.json().catch(() => ({}));
        throw new Error(detail.error || 'SELFIE_SUBMISSION_FAILED');
      }
      setIsSelfieVerified(false);
      stopSelfieCamera();
      setSelfieModalOpen(false);
      window.alert('Your selfie was submitted. Verification is pending review.');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      setSelfieCameraError(message === 'profile_setup_required'
        ? 'Complete your name, date of birth, phone number and profile photo before verifying.'
        : message === 'storage_not_configured'
          ? 'Selfie verification is temporarily unavailable. Please try again later.'
          : 'We could not submit your selfie. Please try again.');
    } finally {
      setIsSubmittingSelfie(false);
    }
  }

  async function captureAndSubmitSelfie() {
    const video = selfieVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setSelfieCameraError('The camera is not ready yet. Please wait and try again.');
      return;
    }
    const size = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 800;
    const context = canvas.getContext('2d');
    if (!context) {
      setSelfieCameraError('Could not capture the camera image. Please try again.');
      return;
    }
    context.drawImage(video, (video.videoWidth-size)/2, (video.videoHeight-size)/2, size, size, 0, 0, 800, 800);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
    if (!blob || blob.size > 500 * 1024) {
      setSelfieCameraError('Could not prepare the selfie or image is too large. Please try again.');
      return;
    }
    await submitSelfieBlob(blob);
  }

  async function handleSelfieFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      const size = Math.min(bitmap.width, bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 800;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('CANVAS_UNAVAILABLE');
      context.drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 800, 800);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
      if (!blob || blob.size > 500 * 1024) throw new Error('IMAGE_TOO_LARGE');
      await submitSelfieBlob(blob);
    } catch {
      setSelfieCameraError('Could not use that photo. Please capture a new selfie.');
    } finally {
      event.target.value = '';
    }
  }

  useEffect(() => () => {
    selfieStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);


  const orderedManagedPhotos = [...managedPhotos].sort((a: any, b: any) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) || Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0));

  useEffect(() => {
    if (token && activeTab === 'profile') {
      void refreshManagedPhotos();
      void refreshManagedVideos();
    }
  }, [token, activeTab]);

  async function refreshManagedPhotos() {
    if (!token) return;
    setManagedPhotosLoading(true); setManagedPhotosError('');
    try {
      const response = await apiFetch('/api/me/photos', { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Could not load your photos.');
      const rows = await response.json();
      const photos = await Promise.all((Array.isArray(rows) ? rows : []).map(async (photo: any) => {
        try {
          const signed = await apiFetch(`/api/media/photo/${encodeURIComponent(photo.id)}/url`, { headers: { Authorization: `Bearer ${token}` } });
          const data = signed.ok ? await signed.json() : {};
          return { ...photo, previewUrl: data.url || photo.publicUrl || '' };
        } catch { return { ...photo, previewUrl: photo.publicUrl || '' }; }
      }));
      setManagedPhotos(photos);
    } catch (error) { setManagedPhotosError(error instanceof Error ? error.message : 'Could not load your photos.'); }
    finally { setManagedPhotosLoading(false); }
  }


  async function refreshManagedVideos() {
    if (!token) return;
    setManagedVideosLoading(true);
    setManagedVideosError("");
    try {
      const response = await apiFetch('/api/media/videos/me', { headers: { Authorization: "Bearer " + token } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not load your videos.');
      setManagedVideos(Array.isArray(data.videos) ? data.videos : []);
    } catch (error) {
      setManagedVideosError(error instanceof Error ? error.message : 'Could not load your videos.');
    } finally {
      setManagedVideosLoading(false);
    }
  }

  async function refreshProfileVideoUrl(videoId: string) {
    if (!token) return;
    try {
      const response = await apiFetch(`/api/media/video/${encodeURIComponent(videoId)}/url`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.url) return;
      setManagedVideos((current) => current.map((video: any) => video.id === videoId ? { ...video, url: data.url } : video));
    } catch {}
  }

  async function refreshCandidateVideoUrl(videoId: string) {
    if (!token) return;
    try {
      const response = await apiFetch(`/api/media/video/${encodeURIComponent(videoId)}/url`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.url) {
        setCurrentProfileVideos((current) => current.map((video: any) => video.id === videoId ? { ...video, url: data.url } : video));
      }
    } catch {}
  }

  async function handleProfileVideoUpload(file?: File) {
    if (!file || !token) return;
    const allowedTypes = ['video/mp4', 'video/quicktime', 'video/webm'];
    if (!allowedTypes.includes(file.type)) { setManagedVideosError('Choose an MP4, MOV or WebM video.'); return; }
    if (file.size > 6 * 1024 * 1024) { setManagedVideosError('Video must be 6 MB or smaller.'); return; }
    if (managedVideos.length >= 6) { setManagedVideosError('You can upload up to six videos.'); return; }
    setVideoUploadBusy(true);
    setManagedVideosError('');
    try {
      const durationSeconds = await getVideoDurationSeconds(file);
      if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 30) {
        throw new Error('Choose a video that is 30 seconds or shorter.');
      }
      const request = await apiFetch('/api/media/video/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: "Bearer " + token },
        body: JSON.stringify({ mimeType: file.type }),
      });
      const upload = await request.json().catch(() => ({}));
      if (!request.ok) throw new Error(upload.message || 'Could not start video upload.');
      const { error: videoUploadError } = await getSupabaseClient().storage
        .from('profile-videos')
        .uploadToSignedUrl(upload.path, upload.token, file, { contentType: file.type });
      if (videoUploadError) throw new Error(videoUploadError.message || 'Video upload failed. Please try again.');
      const confirm = await apiFetch('/api/media/video/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: "Bearer " + token },
        body: JSON.stringify({ path: upload.path, mimeType: file.type, caption: '' }),
      });
      const result = await confirm.json().catch(() => ({}));
      if (!confirm.ok) throw new Error(result.message || 'Could not finalize the uploaded video.');
      await refreshManagedVideos();
    } catch (error) {
      setManagedVideosError(error instanceof Error ? error.message : 'Video upload failed.');
    } finally {
      setVideoUploadBusy(false);
      if (profileVideoInputRef.current) profileVideoInputRef.current.value = '';
    }
  }

  async function handleDeleteProfileVideo(videoId: string) {
    if (!token || !window.confirm('Delete this video permanently?')) return;
    setManagedVideosError('');
    try {
      const response = await apiFetch('/api/media/video/' + encodeURIComponent(videoId), {
        method: 'DELETE',
        headers: { Authorization: "Bearer " + token },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not delete this video.');
      setManagedVideos((current) => current.filter((video: any) => video.id !== videoId));
    } catch (error) {
      setManagedVideosError(error instanceof Error ? error.message : 'Could not delete this video.');
    }
  }

  async function handleProfilePhotoUpload(file?: File) {
    if (!file || !token) return;
    if (!file.type.startsWith('image/')) { setManagedPhotosError('Choose an image file.'); return; }
    setPhotoUploadBusy(true); setManagedPhotosError('');
    try {
      const compressedFile = await compressProfileImage(file);
      const usedSlots = new Set(managedPhotos.map((photo: any) => Number(photo.sortOrder ?? 0)));
      let slotIndex = 0;
      while (usedSlots.has(slotIndex) && slotIndex < 6) slotIndex += 1;
      if (slotIndex >= 6) throw new Error('You can upload up to six photos.');
      const request = await apiFetch('/api/media/photo/upload-url', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ slotIndex }) });
      const upload = await request.json().catch(() => ({}));
      if (!request.ok) throw new Error(upload.message || 'Could not start photo upload.');
      const { error: photoUploadError } = await getSupabaseClient().storage
        .from('profile-photos')
        .uploadToSignedUrl(upload.path, upload.token, compressedFile, { contentType: 'image/jpeg' });
      if (photoUploadError) throw new Error(photoUploadError.message || 'Photo upload failed. Please try again.');
      const confirm = await apiFetch('/api/media/photo/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ path: upload.path, slotIndex: upload.slotIndex }) });
      const result = await confirm.json().catch(() => ({}));
      if (!confirm.ok) throw new Error(result.message || 'Could not save the uploaded photo.');
      await refreshManagedPhotos();
    } catch (error) { setManagedPhotosError(error instanceof Error ? error.message : 'Photo upload failed.'); }
    finally { setPhotoUploadBusy(false); if (profilePhotoInputRef.current) profilePhotoInputRef.current.value = ''; }
  }

  async function handleDeleteProfilePhoto(photoId: string) {
    if (!token || !window.confirm('Delete this photo permanently?')) return;
    setManagedPhotosError('');
    try {
      const response = await apiFetch(`/api/me/photos/${encodeURIComponent(photoId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not delete this photo.');
      await refreshManagedPhotos();
    } catch (error) { setManagedPhotosError(error instanceof Error ? error.message : 'Could not delete this photo.'); }
  }

  async function handleMoveProfilePhoto(photoId: string, direction: -1 | 1) {
    if (!token || photoOrderBusy) return;
    const current = [...orderedManagedPhotos];
    const index = current.findIndex((photo: any) => photo.id === photoId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return;
    [current[index], current[nextIndex]] = [current[nextIndex], current[index]];
    setPhotoOrderBusy(true);
    setManagedPhotosError('');
    try {
      const response = await apiFetch('/api/me/photos/reorder', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ photoIds: current.map((photo: any) => photo.id) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not reorder your photos.');
      await refreshManagedPhotos();
    } catch (error) {
      setManagedPhotosError(error instanceof Error ? error.message : 'Could not reorder your photos.');
    } finally {
      setPhotoOrderBusy(false);
    }
  }

  async function handleSetPrimaryProfilePhoto(photoId: string) {
    if (!token) return;
    setManagedPhotosError('');
    try {
      const response = await apiFetch(`/api/me/photos/${encodeURIComponent(photoId)}/primary`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not set the primary photo.');
      await refreshManagedPhotos();
    } catch (error) {
      setManagedPhotosError(error instanceof Error ? error.message : 'Could not set the primary photo.');
    }
  }

  async function handleToggleIncognito() {
    if (!token || privacyBusy) return;
    const next = !isIncognito;
    setPrivacyBusy(true);
    setPrivacyError('');
    try {
      const response = await apiFetch('/api/me/privacy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isIncognito: next }),
      });
      if (!response.ok) throw new Error('Could not save incognito setting.');
      setIsIncognito(next);
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not save incognito setting.');
    } finally {
      setPrivacyBusy(false);
    }
  }

  const [blockedContacts, setBlockedContacts] = useState<{ id: string; blockedPhone: string }[]>([]);
  const [blockPhoneInput, setBlockPhoneInput] = useState('');
  const [blockingPhone, setBlockingPhone] = useState(false);
  const [photoCompliments, setPhotoCompliments] = useState<{ id: string; senderId?: string; senderFirstName: string; commentText: string; giftType?: string }[]>([]);
  const [activityFilter, setActivityFilter] = useState<'requests' | 'all' | 'likes' | 'golden' | 'compliments' | 'searches' | 'posts'>('requests');

  useEffect(() => {
    if (!token) return;
    apiFetch('/api/contacts/blocked', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.contacts)) setBlockedContacts(d.contacts);
      })
      .catch(() => {});
    apiFetch('/api/photos/compliments', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d)) setPhotoCompliments(d);
      })
      .catch(() => {});
    apiFetch('/api/posts/notifications', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (Array.isArray(d)) setPostNotifications(d); })
      .catch(() => {});
  }, [token]);

  async function handleBlockPhone() {
    if (!token || !blockPhoneInput.trim()) return;
    setBlockingPhone(true);
    try {
      const res = await apiFetch('/api/contacts/block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phoneNumber: blockPhoneInput.trim() }),
      });
      if (res.ok) {
        const d = await res.json();
        setBlockedContacts(Array.isArray(d.contacts) ? d.contacts : []);
        setBlockPhoneInput('');
      }
    } finally {
      setBlockingPhone(false);
    }
  }

  async function handleUnblockPhone(id: string) {
    if (!token) return;
    setBlockedContacts((prev) => prev.filter((c) => c.id !== id));
    await apiFetch(`/api/contacts/block/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }

  const [bulkPasteText, setBulkPasteText] = useState('');
  const [isFreeTonight, setIsFreeTonight] = useState(false);
  const [passportCity, setPassportCity] = useState<string | null>(null);
  const [passportDestination, setPassportDestination] = useState('');

  async function handleToggleFreeTonight() {
    if (!token || privacyBusy) return;
    const next = !isFreeTonight;
    setPrivacyBusy(true);
    setPrivacyError('');
    try {
      const response = await apiFetch('/api/me/free-tonight', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isFreeTonight: next }),
      });
      if (!response.ok) throw new Error('Could not save Free Tonight setting.');
      setIsFreeTonight(next);
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not save Free Tonight setting.');
    } finally {
      setPrivacyBusy(false);
    }
  }

  async function handleActivatePassport(city: string) {
    if (!token) return;
    const res = await apiFetch('/api/me/passport', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ city }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.ussdDialerUrl) {
        window.location.assign(data.ussdDialerUrl);
        window.alert(t('payments.pendingReview'));
      } else {
        setPassportCity(city);
      }
    }
  }

  const [pendingLocation, setPendingLocation] = useState<{
    detectedNeighborhood: string;
    latitude: number;
    longitude: number;
    isTravelShift?: boolean;
  } | null>(null);
  const [locationUnsupported, setLocationUnsupported] = useState(false);

  async function handleConfirmLocation() {
    if (!token || !pendingLocation) return;
    const res = await apiFetch('/api/me/location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        latitude: pendingLocation.latitude,
        longitude: pendingLocation.longitude,
        confirm: true,
      }),
    });
    if (res.ok) {
      setPendingLocation(null);
    }
  }

  useEffect(() => {
    if (!token || typeof navigator === 'undefined' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await apiFetch('/api/me/location', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          });
          if (res.status === 403) {
            setLocationUnsupported(true);
            return;
          }
          if (res.ok) {
            const d = await res.json();
            if (d.requiresConfirmation && d.detectedNeighborhood) {
              setPendingLocation({
                detectedNeighborhood: d.detectedNeighborhood,
                latitude: d.latitude,
                longitude: d.longitude,
                isTravelShift: Boolean(d.isTravelShift),
              });
            }
          }
        } catch {}
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [token]);

  const [liveLocationActive, setLiveLocationActive] = useState(false);
  const [liveEta, setLiveEta] = useState<{ distanceMeters: number; etaMinutes: number } | null>(null);

  useEffect(() => {
    if (!token || !selectedMatch?.id) {
      setLiveEta(null);
      setLiveLocationActive(false);
      return;
    }
    const fetchLoc = () => {
      apiFetch(`/api/matches/${selectedMatch.id}/location`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          setLiveLocationActive(Boolean(d.myLocation));
          if (typeof d.distanceMeters === 'number' && typeof d.etaMinutes === 'number') {
            setLiveEta({ distanceMeters: d.distanceMeters, etaMinutes: d.etaMinutes });
          } else {
            setLiveEta(null);
          }
        })
        .catch(() => {});
    };
    fetchLoc();
    const id = setInterval(fetchLoc, 5000);
    return () => clearInterval(id);
  }, [token, selectedMatch?.id]);

  function handleShareLiveLocation() {
    if (!token || !selectedMatch?.id || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await apiFetch(`/api/matches/${selectedMatch.id}/location/share`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        });
        if (res.ok) setLiveLocationActive(true);
      },
      () => {},
      { enableHighAccuracy: true }
    );
  }

  async function handleStopLiveLocation() {
    if (!token || !selectedMatch?.id) return;
    setLiveLocationActive(false);
    await apiFetch(`/api/matches/${selectedMatch.id}/location/stop`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }

  function handleTriggerSos() {
    const partnerName = selectedMatch?.otherUserName || 'kinn Member';
    const dispatch = (lat: number | string, lon: number | string) => {
      const text = encodeURIComponent(t('location.sosMessage', { name: partnerName, lat, lon }));
      window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => dispatch(pos.coords.latitude, pos.coords.longitude),
        () => dispatch(-1.9536, 30.0905),
        { enableHighAccuracy: true, timeout: 4000 }
      );
    } else {
      dispatch(-1.9536, 30.0905);
    }
  }

  async function submitBulkPhones(rawNumbers: string[]) {
    if (!token || rawNumbers.length === 0) return;
    setBlockingPhone(true);
    try {
      const res = await apiFetch('/api/contacts/block-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phoneNumbers: rawNumbers }),
      });
      if (res.ok) {
        const listRes = await apiFetch('/api/contacts/blocked', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (listRes.ok) {
          const d = await listRes.json();
          if (Array.isArray(d.contacts)) setBlockedContacts(d.contacts);
        }
        setBulkPasteText('');
      }
    } finally {
      setBlockingPhone(false);
    }
  }

  async function handlePickContactsWeb() {
    const nav = navigator as any;
    if ('contacts' in nav && 'ContactsManager' in window) {
      try {
        const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
        const tels: string[] = [];
        for (const c of picked || []) {
          if (Array.isArray(c.tel)) tels.push(...c.tel);
        }
        await submitBulkPhones(tels);
      } catch {}
    }
  }

  async function handleBulkBlockPaste() {
    const parts = bulkPasteText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    await submitBulkPhones(parts);
  }

  async function handleSendDateInvite() {
    if (!selectedMatch?.id || !token || !dateSpotName.trim()) return;
    setDateModalOpen(false);
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/date-invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          spotName: dateSpotName.trim(),
          spotArea: dateSpotArea.trim(),
          proposedTime: dateTimeText.trim() || t('dates.timePlaceholder'),
        }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.message) {
          setChatMessages((prev) => (prev.some((m) => m.id === d.message.id) ? prev : [...prev, { ...d.message, status: 'sent' }]));
        }
        setDateSpotName('');
        setDateSpotArea('');
        setDateTimeText('');
      }
    } catch {}
  }

  async function handleRespondDateInvite(messageId: string, inviteId: string, action: 'accept' | 'decline') {
    if (!selectedMatch?.id || !token) return;
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/date-invite/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ inviteId, action }),
      });
      if (res.ok) {
        const status = action === 'accept' ? 'accepted' : 'declined';
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === messageId && m.gameData
              ? { ...m, gameData: { ...m.gameData, answers: { ...m.gameData.answers, status } } }
              : m
          )
        );
      }
    } catch {}
  }

  async function handleInstallPwa() {
    if (deferredPwaPrompt) {
      deferredPwaPrompt.prompt();
      await deferredPwaPrompt.userChoice.catch(() => {});
      setDeferredPwaPrompt(null);
    } else {
      setShowIosPwaModal(true);
    }
  }

  async function handleCompletePhase() {
    if (!token || !selectedMatch?.id || selectedMatch?.myPhaseComplete || isCompletingPhase) return;
    setIsCompletingPhase(true);
    try {
      const res = await apiFetch(`/api/matches/${selectedMatch.id}/phase-complete`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const updated = await res.json();
        setSelectedMatch((prev: any) => ({
          ...prev,
          ...updated,
          myPhaseComplete: true,
        }));
      }
    } catch {
      // non-fatal
    } finally {
      setIsCompletingPhase(false);
    }
  }

  const webChatItems = useMemo(() => {
    if (chatMessages.length === 0) return [];

    const sorted = [...chatMessages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const items: Array<
      | { type: 'divider'; id: string; text: string }
      | { type: 'message'; id: string; msg: WebChatMessage; isLastInGroup: boolean; timeText: string }
    > = [];

    let lastDateKey = '';

    for (let i = 0; i < sorted.length; i++) {
      const m = sorted[i];
      const dateKey = getDateKey(m.createdAt);

      if (dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        items.push({
          type: 'divider',
          id: `divider-${dateKey}-${i}`,
          text: formatDateDivider(m.createdAt, t),
        });
      }

      const next = sorted[i + 1];
      const isLastInGroup =
        !next ||
        next.senderId !== m.senderId ||
        Math.abs(new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime()) > 120000 ||
        getDateKey(next.createdAt) !== dateKey;

      items.push({
        type: 'message',
        id: m.id,
        msg: m,
        isLastInGroup,
        timeText: formatMessageTime(m.createdAt),
      });
    }

    return items;
  }, [chatMessages, t]);

  useEffect(() => {
    if (!token) return;
    apiFetch('/api/me', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          if (Array.isArray(data.tags)) setSelectedTags(data.tags);
          if (typeof data.bio === 'string') setBioText(data.bio);
          if (typeof data.voiceIntroPath === 'string') setVoiceIntroPath(data.voiceIntroPath);
          if (typeof data.voiceIntroDurationMs === 'number') setVoiceIntroDurationMs(data.voiceIntroDurationMs);
          if (typeof data.readReceiptsEnabled === 'boolean') setReadReceiptsEnabled(data.readReceiptsEnabled);
          if (typeof data.hideFromPeople === 'boolean') setHideFromPeople(data.hideFromPeople);
          if (typeof data.discoverySnoozedUntil === 'string') setDiscoverySnoozedUntil(data.discoverySnoozedUntil);
          else setDiscoverySnoozedUntil(null);
          if (typeof data.isIncognito === 'boolean') setIsIncognito(data.isIncognito);
        }
      })
      .catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!token || activeTab !== 'profile' || profileSection !== 'privacy') return;
    apiFetch('/api/me/hidden', { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => response.ok ? response.json() : [])
      .then((rows) => setHiddenPeople(Array.isArray(rows) ? rows : []))
      .catch(() => setHiddenPeople([]));
  }, [token, activeTab, profileSection]);

  async function handleHideDiscoveredPerson(targetUserId: string) {
    if (!token) return;
    const confirmed = window.confirm('Hide this person from your discovery? You will no longer see each other in new discovery, but existing matches and chats are kept.');
    if (!confirmed) return;
    try {
      const response = await apiFetch('/api/me/hide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUserId }),
      });
      if (!response.ok) throw new Error('Could not hide this person.');
      setPeople((current) => current.filter((person) => person.id !== targetUserId));
      setHiddenPeople((current) => current.some((person) => person.userId === targetUserId) ? current : [...current, { userId: targetUserId, fullName: 'KINN member' }]);
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not hide this person.');
    }
  }

  async function handleDiscoverySnooze(durationHours: number | null) {
    if (!token) return;
    setPrivacyBusy(true); setPrivacyError('');
    try {
      const response = await apiFetch('/api/me/snooze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ durationHours }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not update discovery snooze.');
      setDiscoverySnoozedUntil(data.discoverySnoozedUntil || null);
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not update discovery snooze.');
    } finally { setPrivacyBusy(false); }
  }

  async function handleUnhidePerson(targetUserId: string) {
    if (!token) return;
    setPrivacyBusy(true); setPrivacyError('');
    try {
      const response = await apiFetch(`/api/me/hidden/${encodeURIComponent(targetUserId)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Could not unhide this person.');
      setHiddenPeople((current) => current.filter((person) => person.userId !== targetUserId));
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not unhide this person.');
    } finally { setPrivacyBusy(false); }
  }

  async function handleToggleReadReceipts() {
    if (!token || privacyBusy) return;
    const nextVal = !readReceiptsEnabled;
    setPrivacyBusy(true);
    setPrivacyError('');
    try {
      const response = await apiFetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ readReceiptsEnabled: nextVal }),
      });
      if (!response.ok) throw new Error('Could not save read receipt setting.');
      setReadReceiptsEnabled(nextVal);
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not save read receipt setting.');
    } finally {
      setPrivacyBusy(false);
    }
  }

  async function handleToggleHideFromPeople() {
    if (!token || privacyBusy) return;
    const nextVal = !hideFromPeople;
    setPrivacyBusy(true);
    setPrivacyError('');
    try {
      const response = await apiFetch('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ hideFromPeople: nextVal }),
      });
      if (!response.ok) throw new Error('Could not save People visibility setting.');
      setHideFromPeople(nextVal);
    } catch (error) {
      setPrivacyError(error instanceof Error ? error.message : 'Could not save People visibility setting.');
    } finally {
      setPrivacyBusy(false);
    }
  }

  function toggleTag(tag: string) {
    setExtrasError(null);
    setExtrasSuccess(false);
    if (selectedTags.includes(tag)) {
      setSelectedTags((prev) => prev.filter((t) => t !== tag));
    } else {
      if (selectedTags.length >= 5) {
        setExtrasError(t('errors.tagsLimitExceeded'));
        return;
      }
      setSelectedTags((prev) => [...prev, tag]);
    }
  }

  async function handleSaveExtras() {
    setExtrasError(null);
    setExtrasSuccess(false);
    setIsSavingExtras(true);
    try {
      const res = await apiFetch('/api/me/profile-extras', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          bio: bioText.trim() || null,
          tags: selectedTags,
        }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {}
      if (!res.ok) {
        if (data?.code === 'BIO_CONTACT_INFO') {
          setExtrasError(t('errors.bioContactInfo'));
        } else if (data?.code === 'TOO_MANY_EDITS') {
          setExtrasError(t('errors.tooManyEdits'));
        } else if (data?.code === 'TAGS_LIMIT_EXCEEDED') {
          setExtrasError(t('errors.tagsLimitExceeded'));
        } else {
          setExtrasError(t('errors.generic'));
        }
      } else {
        setExtrasSuccess(true);
        setTimeout(() => setExtrasSuccess(false), 2000);
      }
    } catch {
      setExtrasError(t('errors.generic'));
    } finally {
      setIsSavingExtras(false);
    }
  }

  async function handleClearExtras() {
    setExtrasError(null);
    setExtrasSuccess(false);
    setBioText('');
    setSelectedTags([]);
    setIsSavingExtras(true);
    try {
      await apiFetch('/api/me/profile-extras', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          bio: null,
          tags: [],
        }),
      });
      setExtrasSuccess(true);
      setTimeout(() => setExtrasSuccess(false), 2000);
    } catch {
      setExtrasError(t('errors.generic'));
    } finally {
      setIsSavingExtras(false);
    }
  }

  async function handleStartRecording() {
    setVoiceError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceError(t('errors.micPermission'));
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const durMs = Math.max(1000, recordSeconds * 1000);
        await handleSaveVoice(audioBlob, durMs);
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 29) {
            handleStopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setVoiceError(t('errors.micPermission'));
    }
  }

  function handleStopRecording() {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }

  const webVoiceUrlCache = useRef<Map<string, { url: string; expiresAt: number }>>(new Map());

  async function getWebVoiceSignedUrl(userIdOrPath: string, forceRefresh = false): Promise<string | null> {
    if (!userIdOrPath) return null;
    if (userIdOrPath.startsWith('http://') || userIdOrPath.startsWith('https://')) {
      return userIdOrPath;
    }
    const cached = webVoiceUrlCache.current.get(userIdOrPath);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    try {
      const target = userIdOrPath.includes('/') ? userIdOrPath.split('/')[1] || userIdOrPath : userIdOrPath;
      const res = await apiFetch(`/api/media/voice/${encodeURIComponent(target)}/url`, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) {
        webVoiceUrlCache.current.delete(userIdOrPath);
        return null;
      }
      const data = await res.json();
      if (data?.url) {
        webVoiceUrlCache.current.set(userIdOrPath, {
          url: data.url,
          expiresAt: Date.now() + Math.max(30, (data.expiresIn || 300) - 30) * 1000,
        });
        return data.url;
      }
    } catch (err) {
      console.warn('Failed to get voice signed URL:', err);
    }
    return null;
  }

  async function handleSaveVoice(blob: Blob, durationMs: number) {
    setIsSavingVoice(true);
    setVoiceError(null);
    try {
      // 1. Get signed upload URL from server
      const urlRes = await apiFetch('/api/media/voice/upload-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!urlRes.ok) {
        setVoiceError(t('errors.generic'));
        return;
      }

      const { uploadUrl, path } = await urlRes.json();

      // 2. Upload audio binary directly to signed URL
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': blob.type || 'audio/m4a',
        },
        body: blob,
      });

      if (!putRes.ok) {
        setVoiceError(t('errors.generic'));
        return;
      }

      // 3. Confirm with server (server validates duration 1-20s using music-metadata)
      const confirmRes = await apiFetch('/api/media/voice/confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ path }),
      });

      let data: any = null;
      try {
        data = await confirmRes.json();
      } catch {}
      if (!confirmRes.ok) {
        if (data?.code === 'VOICE_INTRO_TOO_LONG') {
          setVoiceError(t('errors.voiceTooLong'));
        } else if (data?.code === 'VOICE_INTRO_TOO_SHORT') {
          setVoiceError(t('errors.voiceTooShort'));
        } else {
          setVoiceError(t('errors.generic'));
        }
      } else {
        setVoiceIntroPath(data?.voiceIntroPath || path);
        setVoiceIntroDurationMs(data?.durationMs || durationMs);
      }
    } catch {
      setVoiceError(t('errors.generic'));
    } finally {
      setIsSavingVoice(false);
    }
  }

  async function handleDeleteVoice() {
    setVoiceError(null);
    setIsSavingVoice(true);
    try {
      const res = await apiFetch('/api/media/voice', {
        method: 'DELETE',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (res.ok) {
        setVoiceIntroPath(null);
        setVoiceIntroDurationMs(null);
        if (profileAudioRef.current) {
          profileAudioRef.current.pause();
          setIsPlayingVoice(false);
        }
      } else {
        setVoiceError(t('errors.generic'));
      }
    } catch {
      setVoiceError(t('errors.generic'));
    } finally {
      setIsSavingVoice(false);
    }
  }

  async function toggleProfileVoicePlay() {
    if (!voiceIntroPath) return;
    if (isPlayingVoice) {
      if (profileAudioRef.current) {
        profileAudioRef.current.pause();
      }
      setIsPlayingVoice(false);
    } else {
      let playUrl = await getWebVoiceSignedUrl('me');
      if (!playUrl) {
        playUrl = voiceIntroPath.startsWith('http') ? voiceIntroPath : null;
      }
      if (!playUrl) return;

      if (!profileAudioRef.current) {
        profileAudioRef.current = new Audio(playUrl);
        profileAudioRef.current.onended = () => setIsPlayingVoice(false);
        profileAudioRef.current.onerror = async () => {
          const refreshed = await getWebVoiceSignedUrl('me', true);
          if (refreshed && profileAudioRef.current) {
            profileAudioRef.current.src = refreshed;
            profileAudioRef.current.play().catch(() => {});
          }
        };
      } else {
        profileAudioRef.current.src = playUrl;
      }
      profileAudioRef.current.play().catch(() => {});
      setIsPlayingVoice(true);
    }
  }

  async function toggleCandidateVoice(path: string) {
    if (playingCandidateAudio) {
      if (candidateAudioRef.current) {
        candidateAudioRef.current.pause();
      }
      setPlayingCandidateAudio(false);
    } else {
      let playUrl = await getWebVoiceSignedUrl(path);
      if (!playUrl) {
        playUrl = path.startsWith('http') ? path : null;
      }
      if (!playUrl) return;

      if (!candidateAudioRef.current) {
        candidateAudioRef.current = new Audio(playUrl);
        candidateAudioRef.current.onended = () => setPlayingCandidateAudio(false);
        candidateAudioRef.current.onerror = async () => {
          const refreshed = await getWebVoiceSignedUrl(path, true);
          if (refreshed && candidateAudioRef.current) {
            candidateAudioRef.current.src = refreshed;
            candidateAudioRef.current.play().catch(() => {});
          }
        };
      } else {
        candidateAudioRef.current.src = playUrl;
      }
      candidateAudioRef.current.play().catch(() => {});
      setPlayingCandidateAudio(true);
    }
  }

  useEffect(() => {
    if (!token) return;
    setDeckLoaded(false);
    const params = new URLSearchParams();
    if (webLanguageFilter) params.set('language', webLanguageFilter);
    if (webInterestFilter) params.set('interest', webInterestFilter);
    const query = params.toString();
    apiFetch(`/api/match-queue${query ? `?${query}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data)) {
          const mapped: Candidate[] = data.filter((c: any) => {
            const photos = Array.isArray(c.photos) ? c.photos : [];
            return photos.some((photo: unknown) => typeof photo === 'string' && photo.trim().length > 0) ||
              (typeof c.primaryPhotoPath === 'string' && c.primaryPhotoPath.trim().length > 0);
          }).map((c: any) => {
            const photos: string[] = Array.isArray(c.photos) && c.photos.length > 0
              ? c.photos
              : c.primaryPhotoPath
                ? [c.primaryPhotoPath]
                : [];
            return {
              id: c.id,
              name: c.firstName || 'kinn Member',
              age: c.age ?? 24,
              location: c.location || c.campusName || c.city || t('location.yourArea'),
              occupation: c.occupation || '',
              isVerified: Boolean(c.isVerified),
              intent: c.primaryIntent || c.intent_class || 'Still figuring it out',
              photoUrl: photos[0] || '',
              photos,
              bio: c.bio ?? null,
              tags: Array.isArray(c.tags) ? c.tags : [],
              voiceIntroPath: c.voiceIntroPath ?? null,
              voiceIntroDurationMs: c.voiceIntroDurationMs ?? null,
              prompts: Array.isArray(c.prompts) ? c.prompts : [],
              badges: Array.isArray(c.badges) ? c.badges : [],
            };
          });
          setDeckProfiles((prev) => {
            const previewsById = new Map(prev.filter((profile) => profile.previewOnly).map((profile) => [profile.id, profile]));
            const mappedIds = new Set(mapped.map((profile) => profile.id));
            // A relationship preview always wins over an actionable deck entry.
            const active = mapped.map((profile) => previewsById.get(profile.id) ?? profile);
            const remainingPreviews = [...previewsById.values()].filter((profile) => !mappedIds.has(profile.id));
            const extras = remainingPreviews;
            return active.length > 1
              ? [active[0]!, ...extras, ...active.slice(1)]
              : [...active, ...extras];
          });
          setActedProfileIds(new Set());
          setProfileIndex(0);
          setCardPhotoIndex(0);
          setDeckLoaded(true);
        } else {
          setDeckProfiles([]);
          setActedProfileIds(new Set());
          setDeckLoaded(true);
        }
      })
      .catch(() => setDeckLoaded(true));

    // Keep already-liked and matched members available as photo-only previews.
    // The API applies profile visibility, blocking, reporting, and privacy rules.
    apiFetch('/api/likes/discover-previews', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const previews: Candidate[] = (Array.isArray(data?.previews) ? data.previews : [])
          .filter((preview: any) => preview?.id && preview?.photoUrl)
          .map((preview: any) => ({
            id: preview.id,
            name: preview.displayName || 'KINN member',
            age: typeof preview.age === 'number' ? preview.age : 24,
            location: preview.relationship === 'connected' ? 'Connected' : 'Previously liked',
            occupation: '',
            intent: 'Photo preview',
            photoUrl: preview.photoUrl,
            photos: Array.isArray(preview.photos) && preview.photos.length ? preview.photos : [preview.photoUrl],
            previewOnly: true,
          }));
        if (previews.length) setDeckProfiles((prev) => {
          const previewsById = new Map(previews.map((profile) => [profile.id, profile]));
          const existingIds = new Set(prev.map((profile) => profile.id));
          // Replace any actionable copy with its relationship-safe, browse-only version.
          const merged = prev.map((profile) => previewsById.get(profile.id) ?? profile);
          const newPreviews = previews.filter((profile) => !existingIds.has(profile.id));
          return merged.length > 1
            ? [merged[0]!, ...newPreviews, ...merged.slice(1)]
            : [...merged, ...newPreviews];
        });
      })
      .catch(() => {});

    apiFetch('/api/swipes/status', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((status) => {
        if (status && typeof status.remaining === 'number') {
          setSwipesRemaining(status.remaining);
        }
        if (status?.inviteCode) {
          setMyInviteCode(status.inviteCode);
        }
      })
      .catch(() => {});
  }, [token, webLanguageFilter, webInterestFilter]);

  const currentProfile = deckProfiles.length > 0 ? deckProfiles[profileIndex % deckProfiles.length] : EMPTY_CANDIDATE;
  const swipeableProfiles = deckProfiles.filter((profile) => !profile.previewOnly);
  const allDeckProfilesActed = swipeableProfiles.length > 0 && swipeableProfiles.every((profile) => actedProfileIds.has(profile.id));
  const currentProfileIsPreviewOnly = Boolean(currentProfile.previewOnly);
  const isBrowseOnly = swipesRemaining <= 0 || allDeckProfilesActed || currentProfileIsPreviewOnly;

  useEffect(() => {
    setCardPhotoIndex(0);
    setShowProfileDetail(false);
  }, [profileIndex, currentProfile?.id]);

  useEffect(() => {
    if (!showProfileDetail || !token || !currentProfile?.id) {
      setCurrentProfileVideos([]);
      return;
    }
    let active = true;
    setCurrentProfileVideosLoading(true);
    apiFetch(`/api/media/videos/${encodeURIComponent(currentProfile.id)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => response.ok ? response.json() : { videos: [] })
      .then((data) => { if (active) setCurrentProfileVideos(Array.isArray(data?.videos) ? data.videos : []); })
      .catch(() => { if (active) setCurrentProfileVideos([]); })
      .finally(() => { if (active) setCurrentProfileVideosLoading(false); });
    return () => { active = false; };
  }, [showProfileDetail, token, currentProfile?.id]);

  async function handleLanguageSelect(lang: SupportedLanguage) {
    await changeLanguage(lang);
    setCurrentLang(lang);
    try {
      localStorage.setItem('kin_language', lang);
    } catch {}
    if (user?.id) {
      try {
        const supabase = getSupabaseClient();
        await supabase.from('profiles').update({ language: lang }).eq('id', user.id);
      } catch {}
    }
  }

  async function handleSwipe(action: 'pass' | 'like' | 'bid') {
    if (deckProfiles.length === 0 || allDeckProfilesActed || currentProfileIsPreviewOnly || actedProfileIds.has(currentProfile.id)) return;
    if (swipesRemaining <= 0) {
      setOutOfSwipesOpen(true);
      return;
    }

    if (candidateAudioRef.current) {
      candidateAudioRef.current.pause();
    }
    setPlayingCandidateAudio(false);

    if (action === 'bid' && goldenBids <= 0) return;

    if (token && !['1', '2', '3'].includes(currentProfile.id)) {
      try {
        const endpoint = action === 'pass' ? '/api/passes' : '/api/interests';
        const payload =
          action === 'pass'
            ? { targetUserId: currentProfile.id, action: 'soft_pass' }
            : { toUserId: currentProfile.id, reactionType: 'serious', isGoldenBid: action === 'bid' };

        const res = await apiFetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (res.status === 429) {
          setSwipesRemaining(0);
          setOutOfSwipesOpen(true);
          return;
        }
      } catch {}
    }

    setSwipesRemaining((prev) => Math.max(0, prev - 1));
    setActedProfileIds((prev) => new Set(prev).add(currentProfile.id));
    setSwipeHistory((prev) => [...prev.slice(-9), { index: profileIndex, candidateId: currentProfile.id }]);

    if (action === 'bid') {
      setGoldenBids((prev) => prev - 1);
      setMatchAlert(t('discover.goldenBidAlert', { name: currentProfile.name }));
    } else if (action === 'like') {
      setMatchAlert(t('discover.matchAlert', { name: currentProfile.name }));
    }

    setTimeout(() => {
      setMatchAlert(null);
      setProfileIndex((prev) => prev + 1);
    }, action === 'pass' ? 150 : 900);
  }

  function handleDeckPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('button, a, input, textarea, select')) return;
    deckPointerStartRef.current = { x: event.clientX, y: event.clientY };
  }

  function handleDeckPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = deckPointerStartRef.current;
    deckPointerStartRef.current = null;
    if (!start || deckProfiles.length === 0 || currentProfileIsPreviewOnly || allDeckProfilesActed) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const threshold = 72;
    if (dx > threshold && Math.abs(dx) > Math.abs(dy)) void handleSwipe('like');
    else if (dx < -threshold && Math.abs(dx) > Math.abs(dy)) void handleSwipe('pass');
    else if (dy > threshold && Math.abs(dy) > Math.abs(dx)) void handleSwipe('pass');
  }

  async function handleRewind() {
    if (swipeHistory.length === 0) return;
    const last = swipeHistory[swipeHistory.length - 1];
    setSwipeHistory((prev) => prev.slice(0, -1));
    setProfileIndex(last.index);
    setActedProfileIds((prev) => { const next = new Set(prev); next.delete(last.candidateId); return next; });
    setCardPhotoIndex(0);
    setMatchAlert(null);

    if (token && !['1', '2', '3'].includes(last.candidateId)) {
      try {
        const res = await apiFetch('/api/swipes/rewind', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetUserId: last.candidateId }),
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.remaining === 'number') setSwipesRemaining(data.remaining);
        }
      } catch {}
    }
  }

  async function handleClaimWhatsAppBonus() {
    const inviteLink = `https://kinn.ink/invite/${myInviteCode || 'KINN'}`;
    const text = encodeURIComponent(t('discover.whatsappInviteText', { link: inviteLink }));
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');

    setClaimingBonus(true);
    try {
      if (token) {
        const res = await apiFetch('/api/swipes/whatsapp-bonus', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.remaining === 'number') {
            setSwipesRemaining(data.remaining);
          } else {
            setSwipesRemaining((prev) => prev + 30);
          }
        } else {
          setSwipesRemaining((prev) => prev + 30);
        }
      } else {
        setSwipesRemaining((prev) => prev + 30);
      }
      setOutOfSwipesOpen(false);
    } finally {
      setClaimingBonus(false);
    }
  }

  const [accountActionBusy, setAccountActionBusy] = useState(false);
  const [accountActionError, setAccountActionError] = useState('');

  async function handleToggleProfilePause() {
    if (!token || accountActionBusy) return;
    const nextPaused = !Boolean(marriageProfile?.profilePaused);
    setAccountActionBusy(true);
    setAccountActionError('');
    try {
      const response = await apiFetch('/api/me/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ paused: nextPaused }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Could not update profile visibility.');
      setMarriageProfile((current: any) => current ? { ...current, profilePaused: nextPaused } : current);
    } catch (error) {
      setAccountActionError(error instanceof Error ? error.message : 'Could not update profile visibility.');
    } finally {
      setAccountActionBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    setLocation('/');
  }

  const profileCompletionItems = [
    { label: 'Name and basic details', complete: Boolean(marriageProfile?.fullName && marriageProfile?.dateOfBirth && marriageProfile?.gender) },
    { label: 'Profile photos (at least 2)', complete: Number(marriageProfile?.photoCount ?? managedPhotos.length) >= 2 },
    { label: 'Bio', complete: Boolean(marriageProfile?.bio?.trim()) },
    { label: 'Interests', complete: Array.isArray(marriageProfile?.tags) && marriageProfile.tags.length > 0 },
    { label: 'Relationship intention', complete: Boolean(marriageProfile?.primaryIntent) },
    { label: 'Languages', complete: Array.isArray(marriageProfile?.languages) && marriageProfile.languages.length > 0 },
    { label: 'Voice introduction', complete: Boolean(marriageProfile?.voiceIntroPath || marriageProfile?.voiceBioUrl) },
    { label: 'Lifestyle answers', complete: Boolean(marriageProfile?.lifestyleDrinking || marriageProfile?.lifestyleSmoking || marriageProfile?.lifestyleExercise || marriageProfile?.lifestylePets) },
  ];
  const completedProfileItems = profileCompletionItems.filter((item) => item.complete).length;
  const profileCompletionPercent = Math.round((completedProfileItems / profileCompletionItems.length) * 100);

  if (authLoading || !token) {
    return <div className="min-h-screen flex items-center justify-center bg-[#101010] text-[#B7B4AC]">Loading KINN…</div>;
  }

  if (accountStatus === 'banned') {
    return <AccountAppealPage token={token} onSignOut={() => void handleSignOut()} />;
  }

  return (
    <div className="flex-1 flex flex-col justify-between bg-[#101010] text-[#F7F5EF] select-none relative overflow-hidden">
      <WebNotificationSetup />
      {/* App Top Bar (hidden during active chat so chat header sits at top: 0) */}
      {!(activeTab === 'matches' && selectedMatch) && (
        <div className="px-4 h-[52px] border-b border-[#353535] flex items-center justify-between bg-[#101010]/95 z-20 shrink-0">
          <div className="flex items-center gap-2">
            <KinnLogo size={22} />
            <span className="font-serif text-xl font-bold text-[#F7F5EF] tracking-tight">kinn</span>
            <span className="hidden sm:inline text-[9px] font-bold uppercase tracking-[.16em] text-[#FFC629]">{t('brand.africanFocused')}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={t('activity.title')}
              className="relative w-9 h-9 rounded-full bg-[#1D1D1D] border border-[#353535] text-[#F7F5EF] flex items-center justify-center hover:border-[#FFC629] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadActivityCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF6B6B] text-[#101010] text-[10px] font-bold flex items-center justify-center">
                  {unreadActivityCount > 99 ? '99+' : unreadActivityCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setMainMenuOpen(true)}
              aria-label={t('chatMenu.menu')}
              className="w-9 h-9 rounded-full bg-[#1D1D1D] border border-[#353535] text-[#F7F5EF] flex items-center justify-center hover:border-[#FFC629] transition-colors cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Tab Views */}
      <div className="flex-1 flex flex-col relative overflow-y-auto">
        {/* TAB 1: DISCOVER SWIPE DECK OR POSTS FEED */}
        {(activeTab === 'discover' || activeTab === 'social') && (
          <div className="flex-1 flex flex-col justify-between relative overflow-hidden">
            {locationUnsupported && (
              <div className="mx-4 mt-2 px-3.5 py-2 rounded-xl bg-[#FF6B6B]/15 border border-[#FF6B6B]/50 text-xs font-bold text-[#FF6B6B] shrink-0">
                🚫 {t('location.unsupported')}
              </div>
            )}
            {pendingLocation && !locationUnsupported && (
              <div className="mx-4 mt-2 px-3.5 py-2 rounded-xl bg-[#161B22] border border-[#38BDF8]/40 flex items-center justify-between gap-2 shrink-0">
                <span className="text-xs font-semibold text-[#F7F5EF] truncate">
                  📍 {pendingLocation.detectedNeighborhood}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleConfirmLocation}
                    className="px-2.5 py-1 rounded-lg bg-[#38BDF8] text-[#101010] text-[11px] font-bold cursor-pointer"
                  >
                    {pendingLocation.isTravelShift ? t('location.updateLocation') : t('location.confirmCta')}
                  </button>
                  {pendingLocation.isTravelShift && (
                    <button
                      type="button"
                      onClick={() => setPendingLocation(null)}
                      className="px-2 py-1 rounded-lg bg-[#353535] text-[#B7B4AC] text-[11px] font-bold cursor-pointer"
                    >
                      {t('location.keepCurrent')}
                    </button>
                  )}
                </div>
              </div>
            )}
            {activeTab === 'social' && (
              <>
                <div className="px-5 pt-4 pb-3 border-b border-[#353535] bg-[#101010] shrink-0">
                  <div className="font-serif text-[25px] leading-none font-bold tracking-[0.08em] text-[#FFC629]">KINN</div>
                  <p className="mt-1 text-[11px] text-[#B7B4AC]">Your people. Your moments.</p>
                </div>
                <Suspense fallback={null}>
                  <StoriesBar token={token} />
                </Suspense>
                {socialSegment === 'trending' && (
                  <div className="flex-1 min-h-0 overflow-y-auto">
                    <div className="px-4 py-3 border-b border-[#353535] bg-[#101010] flex items-center justify-between">
                      <span className="text-sm font-bold text-[#F7F5EF]">Trending</span>
                      <button type="button" onClick={() => setSocialSegment('feed')} className="text-xs font-semibold text-[#FFC629]">Back to Community</button>
                    </div>
                    <Suspense fallback={null}><TrendingView token={token} onOpenMatch={handleOpenMatchById} /></Suspense>
                  </div>
                )}
              </>
            )}
            {/* Segmented Control */}
            {activeTab === 'discover' && <div className="px-4 py-2 border-b border-[#353535] bg-[#101010]/80 flex gap-2 shrink-0">
              <button type="button" onClick={() => setWebFiltersOpen(true)} className="shrink-0 rounded-lg border border-[#FFC629]/40 px-3 py-2 text-xs font-bold text-[#FFC629] flex items-center gap-1.5"><SlidersHorizontal className="w-3.5 h-3.5"/> Filters</button>
              <button
                onClick={() => setDiscoverSegment('requests')}
                className={`flex-1 px-2 py-2 text-xs text-center font-semibold rounded-lg transition-colors cursor-pointer ${
                  discoverSegment === 'requests'
                    ? 'bg-[#1D1D1D] text-[#FFC629] border border-[#FFC629]/40'
                    : 'text-[#B7B4AC] hover:text-[#F7F5EF]'
                }`}
              >
                {t('discover.requestsTab')}
              </button>
              <button
                onClick={() => setDiscoverSegment('forYou')}
                className={`flex-1 px-2 py-2 text-xs text-center font-semibold rounded-lg transition-colors cursor-pointer ${
                  discoverSegment === 'forYou'
                    ? 'bg-[#1D1D1D] text-[#FFC629] border border-[#FFC629]/40'
                    : 'text-[#B7B4AC] hover:text-[#F7F5EF]'
                }`}
              >
                {t('discover.forYouTab')}
              </button>
              <button
                onClick={() => setDiscoverSegment('swipe')}
                className={`flex-1 px-2 py-2 text-xs text-center font-semibold rounded-lg transition-colors cursor-pointer ${
                  discoverSegment === 'swipe'
                    ? 'bg-[#1D1D1D] text-[#FFC629] border border-[#FFC629]/40'
                    : 'text-[#B7B4AC] hover:text-[#F7F5EF]'
                }`}
              >
                {t('discover.swipeTab')}
              </button>
            </div>}

            {discoverSegment === 'requests' && activeTab === 'discover' && isLoadingRequests ? (
              <div className="flex-1 flex justify-center items-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#FFC629]" />
              </div>
            ) : discoverSegment === 'feed' ? (
              <Suspense fallback={null}>
                <DatingFeed
                  token={token}
                  onCompliment={() => setComplimentModalOpen(true)}
                  onReport={(userId) => {
                    setReportReason('');
                    setReportError('');
                    setReportSuccess(false);
                    setReportingTarget({ reportedUserId: userId });
                  }}
                  onMatched={(mId) => {
                    setActiveTab('matches');
                    if (mId) setSelectedMatch({ id: mId } as any);
                  }}
                />
              </Suspense>
            ) : ((activeTab === 'social' && socialSegment === 'feed') || (activeTab === 'discover' && (discoverSegment === 'forYou' || discoverSegment === 'posts'))) ? (
              <div className="flex-1 flex flex-col overflow-hidden bg-[#101010]">
                <div className="px-4 py-3 border-b border-[#353535] bg-[#101010] flex items-center justify-between shrink-0">
                  <span className="text-sm font-bold text-[#F7F5EF]">{t('posts.title')}</span>
                  <button
                    type="button"
                    onClick={() => setIsCreatePostModalOpen(true)}
                    className="flex items-center gap-1.5 bg-[#FFC629] text-[#101010] font-bold px-3 py-2 rounded-full hover:bg-[#FFC629]/90 transition-colors cursor-pointer text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('posts.createPost')}</span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto">
                  {isLoadingPosts ? (
                    <div className="py-20 flex justify-center items-center">
                      <Loader2 className="w-6 h-6 animate-spin text-[#FFC629]" />
                    </div>
                  ) : posts.length === 0 ? (
                    <div className="py-20 flex flex-col items-center justify-center text-center gap-3 px-6">
                      <p className="text-[#B7B4AC] font-medium text-sm">{t('posts.noPosts')}</p>
                      <button
                        type="button"
                        onClick={() => setIsCreatePostModalOpen(true)}
                        className="flex items-center gap-1.5 bg-[#FFC629] text-[#101010] font-bold px-4 py-2 rounded-full hover:bg-[#FFC629]/90 transition-colors cursor-pointer text-xs"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{t('posts.createPost')}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#353535]">
                      {posts.map((post) => (
                        <article key={post.id} className="bg-[#101010]">
                          <div className="px-4 pt-4 pb-2 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-sm text-[#F7F5EF] truncate">
                                  {post.firstName}{post.age ? `, ${post.age}` : ''}
                                </span>
                                {post.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-[#FFC629] shrink-0" />}
                              </div>
                              {post.location && <p className="mt-0.5 text-[11px] text-[#B7B4AC] truncate">{post.location}</p>}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-[#B7B4AC]">{formatWebRelativeTime(post.createdAt)}</span>
                              <div className="relative">
                                <button
                                  type="button"
                                  aria-label={t('chatMenu.menu')}
                                  onClick={() => setPostActionTarget(postActionTarget?.id === post.id ? null : post)}
                                  className="p-1.5 text-[#B7B4AC] hover:text-[#F7F5EF] rounded-full transition-colors cursor-pointer"
                                >
                                  <MoreHorizontal className="w-5 h-5" />
                                </button>
                                {postActionTarget?.id === post.id && (
                                  <div className="absolute right-0 top-full mt-1 w-40 bg-[#1D1D1D] border border-[#353535] rounded-xl shadow-xl z-30 py-1 overflow-hidden">
                                    {post.isOwn ? (
                                      <button
                                        type="button"
                                        onClick={() => handleDeletePost(post)}
                                        className="w-full px-3 py-2 text-left text-xs text-red-400 hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>{t('posts.delete')}</span>
                                      </button>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPostReportReason('');
                                            setPostReportError('');
                                            setPostReportOpen(true);
                                          }}
                                          className="w-full px-3 py-2 text-left text-xs text-[#F7F5EF] hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                                        >
                                          <Flag className="w-3.5 h-3.5" />
                                          <span>{t('posts.report')}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleHidePostAuthor(post)}
                                          className="w-full px-3 py-2 text-left text-xs text-[#F7F5EF] hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                                        >
                                          <EyeOff className="w-3.5 h-3.5" />
                                          <span>{t('posts.hideAuthor')}</span>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {!!post.text && (
                            <p className="px-4 pb-3 text-sm text-[#F7F5EF] leading-relaxed whitespace-pre-wrap break-words">
                              {post.text}
                            </p>
                          )}

                          {post.videoUrl ? (
                            <video
                              src={post.videoUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full max-h-[620px] min-h-[280px] object-contain bg-black"
                            />
                          ) : post.photoUrls?.length > 0 ? (
                            <div className="flex w-full overflow-x-auto snap-x snap-mandatory bg-black">
                              {post.photoUrls.map((url, index) => (
                                <div key={`${post.id}-${index}`} className="min-w-full w-full snap-center">
                                  <img
                                    src={url}
                                    alt={`Post photo ${index + 1}`}
                                    loading="lazy"
                                    className="w-full h-[min(70vh,620px)] object-cover"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : null}

                          <div className="px-4 py-3 flex items-center gap-5">
                            <button
                              type="button"
                              onClick={() => handleToggleLikePost(post.id)}
                              aria-pressed={post.isLiked}
                              className="inline-flex items-center gap-2 text-sm text-[#B7B4AC] hover:text-[#FFC629] transition-colors cursor-pointer"
                            >
                              <Heart className={`w-5 h-5 ${post.isLiked ? 'fill-[#FFC629] text-[#FFC629]' : ''}`} />
                              {post.isOwn && typeof post.likeCount === 'number' && post.likeCount > 0 && (
                                <span className="font-semibold text-xs text-[#F7F5EF]">{post.likeCount}</span>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openPostComments(post)}
                              className="inline-flex items-center gap-2 text-sm text-[#B7B4AC] hover:text-[#FFC629] transition-colors cursor-pointer"
                            >
                              <MessageCircle className="w-5 h-5" />
                              <span className="text-xs">{t('posts.comments')}</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : discoverSegment === 'people' && isPeopleEnabled ? (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Notice bar */}
                <div className="px-4 py-2 bg-[#161B22] border-b border-[#353535] flex items-center justify-between text-xs text-[#B7B4AC] shrink-0">
                  <span className="text-[11px]">🛡️ {t('posts.webCaptureNotice')}</span>
                </div>

                {/* People list */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {isLoadingPeople && people.length === 0 ? (
                    <div className="flex justify-center py-12">
                      <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-[#2563EB]" />
                    </div>
                  ) : people.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center text-[#B7B4AC] space-y-2">
                      <Users className="w-10 h-10 text-[#6F6B63]" />
                      <p className="text-sm font-semibold">{t('people.emptyTitle')}</p>
                    </div>
                  ) : (
                    people.map((person) => {
                      const locationStr =
                        person.campusName || person.faculty
                          ? [person.faculty, person.campusName].filter(Boolean).join(' · ')
                          : [person.city, person.district].filter(Boolean).join(' · ');

                      const isApproaching = approachingPeopleIds.has(person.id);

                      return (
                        <div
                          key={person.id}
                          className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex flex-col gap-3 shadow-sm"
                        >
                          {/* Card Header: Avatar, Name, Location */}
                          <div className="flex items-center gap-3">
                            {person.photoUrl ? (
                              <img
                                src={person.photoUrl}
                                alt={person.firstName}
                                className="w-12 h-12 rounded-full object-cover bg-[#292929] shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-full bg-[#292929] flex items-center justify-center shrink-0">
                                <User className="w-6 h-6 text-[#B7B4AC]" />
                              </div>
                            )}

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-base text-[#F7F5EF] truncate">
                                  {person.firstName}
                                  {person.age ? `, ${person.age}` : ''}
                                </span>
                                {person.isVerified && (
                                  <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                                )}
                              </div>
                              {locationStr && (
                                <p className="text-xs text-[#B7B4AC] truncate">{locationStr}</p>
                              )}
                            </div>
                          </div>

                          {/* Bio */}
                          {person.bio && (
                            <p className="text-sm text-[#F7F5EF] leading-relaxed break-words whitespace-pre-wrap">
                              {person.bio}
                            </p>
                          )}

                          {/* Tags */}
                          {Array.isArray(person.tags) && person.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {person.tags.map((tag, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 bg-[#292929] text-[11px] text-[#B7B4AC] rounded-md font-medium"
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Action Buttons: Approach, Request and Hide */}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleHideDiscoveredPerson(person.id)}
                              className="px-3 py-2.5 rounded-xl border border-[#30363D] text-[#B7B4AC] text-xs font-semibold hover:border-[#E94057] hover:text-[#E94057]"
                            >
                              Hide
                            </button>
                            <button
                              onClick={() => handleWebApproach(person)}
                              disabled={person.hasInterested || isApproaching}
                              className={`flex-1 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                                person.hasInterested
                                  ? 'bg-[#292929] text-[#B7B4AC] border border-[#353535] cursor-not-allowed'
                                  : 'bg-[#2563EB] text-[#F7F5EF] hover:bg-[#1D4ED8]'
                              }`}
                            >
                              {isApproaching ? (
                                <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-white" />
                              ) : person.hasInterested ? (
                                <>
                                  <Check className="w-4 h-4" />
                                  <span>{t('people.approached')}</span>
                                </>
                              ) : (
                                <>
                                  <Heart className="w-4 h-4" />
                                  <span>{t('people.approach')}</span>
                                </>
                              )}
                            </button>

                            {isRequestsEnabled && (
                              <button
                                onClick={() => handleSendTalkRequest(person)}
                                disabled={sentRequestIds.has(person.id)}
                                className={`flex-1 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                                  sentRequestIds.has(person.id)
                                    ? 'bg-[#292929] text-[#B7B4AC] border border-[#353535] cursor-not-allowed'
                                    : 'bg-[#FFC629]/15 border border-[#FFC629] text-[#FFC629] hover:bg-[#FFC629]/25'
                                }`}
                              >
                                {sentRequestIds.has(person.id) ? (
                                  <>
                                    <Check className="w-4 h-4" />
                                    <span>{t('requests.requestSent')}</span>
                                  </>
                                ) : (
                                  <>
                                    <MessageCircle className="w-4 h-4" />
                                    <span>{t('requests.sendRequest')}</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {/* Load More Button */}
                  {hasMorePeople && !dailyPeopleLimitReached && people.length > 0 && (
                    <div className="flex justify-center pt-2 pb-4">
                      <button
                        onClick={() => peopleOffset !== null && fetchWebPeople(peopleOffset)}
                        disabled={isLoadingPeople}
                        className="px-4 py-2 bg-[#1D1D1D] border border-[#353535] rounded-xl text-xs font-semibold text-[#B7B4AC] hover:text-[#F7F5EF] transition-colors cursor-pointer"
                      >
                        {isLoadingPeople ? (
                          <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-[#2563EB]" />
                        ) : (
                          'Load more'
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : discoverSegment === 'requests' && isRequestsEnabled && pendingRequests.length > 0 ? (
              <div className="fixed inset-0 z-[100] bg-[#101010] flex flex-col overflow-hidden">
                {swipeChromeVisible ? (
                  <div className="shrink-0 h-14 px-4 flex items-center justify-between bg-[#101010]/95 border-b border-white/10">
                    <button type="button" onClick={() => { setSwipeChromeVisible(false); setDiscoverSegment('forYou'); }} aria-label="Exit immersive swipe" className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center"><X className="w-5 h-5" /></button>
                    <button type="button" onClick={() => setSwipeChromeVisible(false)} aria-label="Hide swipe controls" className="text-xs font-semibold tracking-wide text-white/70">KINN</button>
                    <button type="button" onClick={() => setWebFiltersOpen(true)} aria-label="Open filters" className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center"><SlidersHorizontal className="w-4 h-4" /></button>
                  </div>
                ) : (
                  <button type="button" aria-label="Show swipe controls" onClick={() => setSwipeChromeVisible(true)} className="absolute inset-x-0 top-0 z-40 h-16 bg-transparent" />
                )}
                {isBrowseOnly && deckProfiles.length > 0 && <div className="absolute top-16 left-4 right-4 z-30 rounded-xl bg-black/65 px-3 py-2 text-center text-xs text-white/85 pointer-events-none">{swipesRemaining <= 0 ? "Today's actions are used. You can still browse profile photos." : "You’ve reached the end of the swipe queue. Keep browsing available photos."}</div>}
                {/* Match Toast Notification */}
                {matchAlert && (
                  <div className="absolute top-4 left-4 right-4 z-30 p-3 bg-[#3FB950] text-[#101010] rounded-xl font-bold text-center text-xs shadow-xl animate-bounce">
                    🎉 {matchAlert}
                  </div>
                )}

                {/* Pending Talk Request Card */}
                <div className="w-full flex-1 rounded-3xl bg-[#1D1D1D] border-2 border-[#FFC629]/60 overflow-hidden flex flex-col relative shadow-2xl">
                  {/* Photo Area */}
                  <div className="relative h-64 w-full bg-[#292929] overflow-hidden">
                    {pendingRequests[0].photoUrl ? (
                      <img
                        src={pendingRequests[0].photoUrl}
                        alt={pendingRequests[0].firstName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#292929]">
                        <User className="w-16 h-16 text-[#B7B4AC]" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1D1D1D] via-transparent to-black/30" />

                    {/* Badge: Wants to talk */}
                    <div className="absolute top-3 left-3 flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#101010]/85 border border-[#FFC629] text-[#FFC629] text-xs font-bold shadow">
                      <Sparkles className="w-3.5 h-3.5 text-[#FFC629]" />
                      <span>{t('requests.badge')}</span>
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-xl font-bold text-[#F7F5EF]">
                          {pendingRequests[0].firstName}
                          {pendingRequests[0].age ? `, ${pendingRequests[0].age}` : ''}
                        </h2>
                        {pendingRequests[0].isVerified && (
                          <CheckCircle2 className="w-5 h-5 text-[#2563EB]" />
                        )}
                      </div>

                      {(pendingRequests[0].campusName || pendingRequests[0].faculty || pendingRequests[0].city) && (
                        <p className="text-xs text-[#B7B4AC] mt-1">
                          {[pendingRequests[0].faculty, pendingRequests[0].campusName, pendingRequests[0].city].filter(Boolean).join(' · ')}
                        </p>
                      )}

                      {pendingRequests[0].bio && (
                        <p className="text-sm text-[#F7F5EF] mt-3 leading-relaxed">
                          {pendingRequests[0].bio}
                        </p>
                      )}

                      {Array.isArray(pendingRequests[0].tags) && pendingRequests[0].tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {pendingRequests[0].tags.map((tag, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 bg-[#292929] text-[11px] text-[#B7B4AC] rounded-md font-medium"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Action Buttons: Decline and Accept */}
                    <div className="flex items-center gap-3 pt-4 border-t border-[#353535]">
                      <button
                        onClick={() => handleDeclineTalkRequest(pendingRequests[0].id)}
                        disabled={isDecliningRequest || isAcceptingRequest}
                        className="flex-1 py-3 bg-[#E5534B]/15 border border-[#E5534B] text-[#E5534B] rounded-2xl font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#E5534B]/25 transition-colors cursor-pointer"
                      >
                        {isDecliningRequest ? (
                          <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-[#E5534B]" />
                        ) : (
                          <>
                            <X className="w-4 h-4" />
                            <span>{t('requests.decline')}</span>
                          </>
                        )}
                      </button>

                      <button
                        onClick={() => handleAcceptTalkRequest(pendingRequests[0].id)}
                        disabled={isDecliningRequest || isAcceptingRequest}
                        className="flex-1 py-3 bg-[#2563EB] text-[#F7F5EF] rounded-2xl font-bold text-xs flex items-center justify-center gap-2 hover:bg-[#1D4ED8] transition-colors cursor-pointer shadow-lg"
                      >
                        {isAcceptingRequest ? (
                          <div className="animate-spin rounded-full h-4 w-4 border-t-2 border-white" />
                        ) : (
                          <>
                            <Heart className="w-4 h-4" />
                            <span>{t('requests.accept')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : discoverSegment === 'requests' ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <MessageCircle className="w-9 h-9 text-[#8B949E]" />
                <p className="text-sm font-semibold text-[#B7B4AC]">{t('requests.emptyTitle')}</p>
                <button
                  type="button"
                  onClick={() => { setSwipeChromeVisible(false); setDiscoverSegment('swipe'); }}
                  className="px-4 py-2 rounded-full bg-[#1D1D1D] border border-[#FFC629]/50 text-xs font-bold text-[#FFC629] cursor-pointer"
                >
                  {t('discover.swipeTab')}
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col px-4 py-3 justify-between relative">
                {/* Match Toast Notification */}
                {matchAlert && (
                  <div className="absolute top-4 left-4 right-4 z-30 p-3 bg-[#3FB950] text-[#101010] rounded-xl font-bold text-center text-xs shadow-xl animate-bounce">
                    🎉 {matchAlert}
                  </div>
                )}

                {/* Profile Card */}
                {(() => {
                  if (deckProfiles.length === 0) return <div className="flex-1 min-h-0 flex items-center justify-center px-8 text-center text-sm text-white/65">No member photos are available to browse right now.</div>;
                  const photos = currentProfile.photos?.length ? currentProfile.photos : [currentProfile.photoUrl];
                  const activePhoto = photos[cardPhotoIndex] || currentProfile.photoUrl;
                  return (
                    <div
                      onPointerDown={handleDeckPointerDown}
                      onPointerUp={handleDeckPointerUp}
                      onPointerCancel={() => { deckPointerStartRef.current = null; }}
                      className="w-full flex-1 rounded-none bg-[#1D1D1D] border-0 overflow-hidden flex flex-col relative shadow-none min-h-0 touch-none select-none"
                    >
                      {/* Full-bleed Photo Area with Story Tapping */}
                      <div className="relative flex-1 w-full bg-[#292929] overflow-hidden">
                        <img
                          src={activePhoto}
                          alt={currentProfile.name}
                          className="w-full h-full object-cover transition-opacity duration-200"
                        />

                        {/* Segmented Progress Bars at Top */}
                        {photos.length > 1 && (
                          <div className="absolute top-2.5 left-3 right-3 z-20 flex gap-1.5">
                            {photos.map((_, idx) => (
                              <div
                                key={idx}
                                className={`h-1 flex-1 rounded-full transition-colors ${
                                  idx === cardPhotoIndex ? 'bg-white shadow' : 'bg-white/35'
                                }`}
                              />
                            ))}
                          </div>
                        )}

                        {/* Left / Right Tap Zones */}
                        <div className="absolute inset-0 z-10 flex">
                          <button
                            type="button"
                            aria-label="Previous photo"
                            onClick={() =>
                              setCardPhotoIndex((prev) => (prev > 0 ? prev - 1 : photos.length - 1))
                            }
                            className="w-1/2 h-full cursor-pointer bg-transparent focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Next photo"
                            onClick={() =>
                              setCardPhotoIndex((prev) => (prev + 1) % photos.length)
                            }
                            className="w-1/2 h-full cursor-pointer bg-transparent focus:outline-none"
                          />
                        </div>

                        {/* Top Badges */}
                        <div className={`absolute top-6 left-3 right-3 z-20 flex items-center justify-between pointer-events-none transition-opacity ${swipeChromeVisible ? 'opacity-100' : 'opacity-0'}`}>
                          <div className="flex flex-wrap gap-1.5">
                          </div>
                          <div className="flex items-center gap-1.5 pointer-events-auto">
                            <span className="bg-[#101010]/80 backdrop-blur-sm text-[#F7F5EF] text-[10px] font-semibold px-2.5 py-0.5 rounded-full border border-[#353535]">
                              {getIntentBadgeLabel(currentProfile.intent, t)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const url = `https://kinn.ink/p/${currentProfile.id}`;
                                if (navigator.share) navigator.share({ url }).catch(() => {});
                                else window.open(`https://wa.me/?text=${encodeURIComponent(url)}`, '_blank', 'noopener,noreferrer');
                              }}
                              title={t('deck.shareProfile')}
                              aria-label={t('deck.shareProfile')}
                              className="w-8 h-8 rounded-full bg-[#101010]/80 border border-white/20 text-[#F7F5EF] flex items-center justify-center hover:border-[#FFC629] transition-colors cursor-pointer"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowProfileDetail(true)}
                              title={t('discover.fullProfile')}
                              aria-label={t('discover.fullProfile')}
                              className="w-8 h-8 rounded-full bg-[#101010]/80 border border-white/20 text-[#F7F5EF] flex items-center justify-center hover:border-[#FFC629] transition-colors cursor-pointer"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Dark Bottom Gradient + Rich Info Overlay (TikTok-style bottom-left) */}
                        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#101010] via-[#101010]/85 to-transparent pt-16 pb-4 pl-4 pr-4 flex flex-col gap-1.5 pointer-events-none">
                          <div className="flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h2 className="text-2xl font-bold font-serif text-[#F7F5EF] truncate">
                                  {currentProfile.name}, {currentProfile.age}
                                </h2>
                                {currentProfile.isVerified && (
                                  <BadgeCheck className="w-5 h-5 text-[#38BDF8] shrink-0" />
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#CBD5E1] mt-0.5">
                                <span className="flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" />
                                  {currentProfile.location}
                                </span>
                                {currentProfile.occupation && (
                                  <span className="flex items-center gap-1">
                                    <Briefcase className="w-3.5 h-3.5 text-[#FFC629]" />
                                    {currentProfile.occupation}
                                  </span>
                                )}
                              </div>
                              {((currentProfile as any).facultyFlair || ((currentProfile as any).vibeScore ?? 0) > 0) && (
                                <div className="flex flex-wrap gap-1.5 mt-1">
                                  {(currentProfile as any).facultyFlair && (
                                    <span className="bg-[#2563EB]/25 border border-[#38BDF8]/40 text-[#38BDF8] text-[10px] font-bold px-2 py-0.5 rounded-full">
                                      {(currentProfile as any).facultyFlair}
                                    </span>
                                  )}
                                  {((currentProfile as any).vibeScore ?? 0) > 0 && (
                                    <span className="bg-[#3FB950]/20 border border-[#3FB950]/40 text-[#3FB950] text-[10px] font-bold px-2 py-0.5 rounded-full">
                                      {t('vibe.matchScore', { score: (currentProfile as any).vibeScore })}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Passion Pill Tags */}
                          {currentProfile.tags && currentProfile.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-1">
                              {currentProfile.tags.slice(0, 4).map((tag) => (
                                <span
                                  key={tag}
                                  className="bg-white/12 backdrop-blur-sm text-[#F7F5EF] text-[10px] font-semibold px-2.5 py-0.5 rounded-full border border-white/15"
                                >
                                  #{t(`tags.${tag}`, { defaultValue: tag })}
                                </span>
                              ))}
                            </div>
                          )}

                          {/* Voice Intro Pill */}
                          {swipeChromeVisible && currentProfile.voiceIntroPath && (
                            <button
                              type="button"
                              onClick={() => toggleCandidateVoice(currentProfile.voiceIntroPath!)}
                              className="pointer-events-auto self-start flex items-center gap-1.5 bg-[#101010]/90 hover:bg-[#101010] border border-[#FFC629]/40 px-2.5 py-1 rounded-full text-xs font-medium text-[#FFC629] transition-colors cursor-pointer mt-1"
                            >
                              {playingCandidateAudio ? (
                                <Pause className="w-3.5 h-3.5 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current" />
                              )}
                              <Volume2 className="w-3.5 h-3.5 text-[#B7B4AC]" />
                              <span>
                                {t('profile.voiceDuration', {
                                  seconds: Math.max(1, Math.round((currentProfile.voiceIntroDurationMs || 5000) / 1000)),
                                })}
                              </span>
                            </button>
                          )}

                          {/* Bio Snippet */}
                          {!!currentProfile.badges?.length && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {currentProfile.badges.map((badge) => <span key={badge.key} className={`rounded-full px-2 py-1 text-[9px] font-bold ${badge.key === 'marriage' ? 'bg-[#FFC629]/15 text-[#FFC629]' : 'bg-[#38BDF8]/15 text-[#7DD3FC]'}`}>{badge.label}</span>)}
                            </div>
                          )}
                          {currentProfile.bio && (
                            <p className="text-xs text-[#CBD5E1] line-clamp-2 mt-0.5">
                              {currentProfile.bio}
                            </p>
                          )}
                          {currentProfile.prompts?.[0] && (
                            <div className="mt-2 rounded-xl border-l-[3px] border-[#FFC629] bg-black/55 px-3 py-2">
                              <p className="text-[10px] font-bold text-[#FFC629]">{currentLang === 'rw' ? currentProfile.prompts[0].promptRw : currentProfile.prompts[0].promptText}</p>
                              <p className="mt-1 text-xs text-[#F7F5EF] line-clamp-2">{currentProfile.prompts[0].answer}</p>
                            </div>
                          )}
                        </div>


                      </div>
                    </div>
                  );
                })()}

                {/* Primary profile actions */}
                {swipeChromeVisible && deckProfiles.length > 0 && !isBrowseOnly && <div className="shrink-0 flex items-center justify-center gap-2.5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#101010]">
                  <button
                    type="button"
                    onClick={handleRewind}
                    disabled={swipeHistory.length === 0}
                    title={t('discover.rewind')}
                    aria-label={t('discover.rewind')}
                    className="w-10 h-10 rounded-full bg-[#1D1D1D] border border-[#353535] text-[#FFC629] flex items-center justify-center hover:border-[#FFC629] active:scale-95 transition-all shadow-md disabled:opacity-35 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwipe('pass')}
                    disabled={actedProfileIds.has(currentProfile.id) || allDeckProfilesActed}
                    title={t('discover.pass')}
                    aria-label={t('discover.pass')}
                    className="w-12 h-12 rounded-full bg-[#1D1D1D] border border-[#353535] text-[#FF6B6B] flex items-center justify-center hover:border-[#FF6B6B] active:scale-95 transition-all shadow-md cursor-pointer"
                  >
                    <X className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setComplimentModalOpen(true)}
                    disabled={actedProfileIds.has(currentProfile.id) || allDeckProfilesActed}
                    title={t('compliment.title')}
                    aria-label={t('compliment.title')}
                    className="w-10 h-10 rounded-full bg-[#1D1D1D] border border-[#FFC629]/60 text-[#FFC629] flex items-center justify-center hover:border-[#FFC629] active:scale-95 transition-all shadow-md cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwipe('like')}
                    disabled={actedProfileIds.has(currentProfile.id) || allDeckProfilesActed}
                    title={t('discover.like')}
                    aria-label={t('discover.like')}
                    className="w-14 h-14 rounded-full bg-[#FFC629] text-[#101010] flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-lg cursor-pointer"
                  >
                    <Heart className="w-6 h-6 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwipe('bid')}
                    disabled={goldenBids <= 0 || actedProfileIds.has(currentProfile.id) || allDeckProfilesActed}
                    title={t('discover.superLike')}
                    aria-label={t('discover.superLike')}
                    className="w-10 h-10 rounded-full bg-[#1D1D1D] border border-[#FFC629]/60 text-[#FFC629] flex items-center justify-center hover:border-[#FFC629] active:scale-95 transition-all shadow-md disabled:opacity-40 cursor-pointer"
                  >
                    <Star className="w-4 h-4 fill-current" />
                  </button>
                </div>}
                {swipeChromeVisible && deckProfiles.length > 0 && isBrowseOnly && <div className="shrink-0 flex items-center justify-center gap-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#101010]">
                  <button type="button" onClick={() => setProfileIndex((prev) => (prev - 1 + deckProfiles.length) % deckProfiles.length)} className="rounded-full border border-white/25 px-5 py-2.5 text-sm font-semibold text-white">← Previous</button>
                  <button type="button" onClick={() => setProfileIndex((prev) => (prev + 1) % deckProfiles.length)} className="rounded-full border border-[#FFC629]/60 px-5 py-2.5 text-sm font-semibold text-[#FFC629]">Next →</button>
                </div>}

                {/* Full Profile Details Slide-Up Modal */}
                {showProfileDetail && (
                  <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
                    <div className="w-full max-w-md bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col gap-3 max-h-[80vh] overflow-y-auto shadow-2xl">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <h3 className="font-serif text-xl font-bold text-[#F7F5EF]">
                            {currentProfile.name}, {currentProfile.age}
                          </h3>
                          {currentProfile.isVerified && (
                            <BadgeCheck className="w-5 h-5 text-[#38BDF8]" />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowProfileDetail(false)}
                          className="p-1.5 rounded-full bg-[#353535] text-[#B7B4AC] hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <span className="bg-[#101010] text-[#F7F5EF] text-xs font-semibold px-3 py-1 rounded-full border border-[#353535]">
                          {getIntentBadgeLabel(currentProfile.intent, t)}
                        </span>
                      </div>
                      <div className="text-xs text-[#CBD5E1] space-y-1">
                        <p className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#38BDF8]" />
                          {currentProfile.location}
                        </p>
                        {currentProfile.occupation && (
                          <p className="flex items-center gap-1.5">
                            <Briefcase className="w-3.5 h-3.5 text-[#FFC629]" />
                            {currentProfile.occupation}
                          </p>
                        )}
                      </div>
                      {currentProfile.bio && (
                        <p className="text-sm text-[#F7F5EF] leading-relaxed bg-[#101010] p-3 rounded-xl border border-[#353535]">
                          {currentProfile.bio}
                        </p>
                      )}
                      {currentProfile.tags && currentProfile.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {currentProfile.tags.map((tag) => (
                            <span
                              key={tag}
                              className="bg-[#1D1D1D] text-[#CBD5E1] text-xs px-2.5 py-1 rounded-full border border-[#353535]"
                            >
                              #{t(`tags.${tag}`, { defaultValue: tag })}
                            </span>
                          ))}
                        </div>
                      )}
                      {currentProfileVideosLoading && <p className="text-xs text-[#B7B4AC]">Loading profile videos…</p>}
                      {currentProfileVideos.length > 0 && (
                        <div className="flex flex-col gap-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#B7B4AC]">Profile videos</p>
                          {currentProfileVideos.map((video: any) => (
                            <div key={video.id} className="rounded-xl overflow-hidden border border-[#353535] bg-[#101010]">
                              {video.url ? (
                                <video
                                  src={video.url}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  className="w-full aspect-video bg-black"
                                  onError={(event) => {
                                    const element = event.currentTarget;
                                    if (element.dataset.urlRefreshAttempted === "true") return;
                                    element.dataset.urlRefreshAttempted = "true";
                                    void refreshCandidateVideoUrl(video.id);
                                  }}
                                />
                              ) : <p className="p-3 text-xs text-[#B7B4AC]">Video preview unavailable.</p>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Out of Swipes Modal */}
                {outOfSwipesOpen && (
                  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="w-full max-w-sm bg-[#161B22] border border-[#353535] rounded-3xl p-6 flex flex-col items-center text-center gap-4 shadow-2xl">
                      <div className="w-14 h-14 rounded-full bg-[#2563EB]/20 border border-[#2563EB] flex items-center justify-center text-[#38BDF8]">
                        <Flame className="w-7 h-7" />
                      </div>
                      <h3 className="font-serif text-xl font-bold text-[#F7F5EF]">
                        {t('discover.outOfSwipesTitle')}
                      </h3>
                      <button
                        type="button"
                        onClick={handleClaimWhatsAppBonus}
                        disabled={claimingBonus}
                        className="w-full py-3.5 px-4 bg-[#25D366] text-[#101010] rounded-2xl font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer shadow-lg"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>{t('discover.inviteWhatsAppButton')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOutOfSwipesOpen(false)}
                        className="text-xs text-[#8B949E] hover:text-[#F7F5EF] cursor-pointer"
                      >
                        {t('chat.cancel')}
                      </button>
                    </div>
                  </div>
                )}
          </div>
        )}
      </div>
    )}

        {/* TAB 2: MATCHES & 3-PHASE CHAT */}
        {activeTab === 'matches' && (
          <div className={selectedMatch ? 'flex-1 flex flex-col min-h-0' : 'flex-1 flex flex-col px-4 pt-2 pb-4 gap-3'}>
            {!selectedMatch && <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[#161B22] p-1 border border-[#353535]">
              <button type="button" onClick={() => setChatSection('messages')} className={`rounded-xl py-2.5 text-sm font-semibold ${chatSection === 'messages' ? 'bg-[#E94057] text-white' : 'text-[#B7B4AC]'}`}>Messages</button>
              <button type="button" onClick={() => setChatSection('matches')} className={`rounded-xl py-2.5 text-sm font-semibold ${chatSection === 'matches' ? 'bg-[#E94057] text-white' : 'text-[#B7B4AC]'}`}>Matches</button>
            </div>}
            {selectedMatch ? (
              /* Active Conversation View */
              <div className="flex-1 flex flex-col min-h-0 relative">
                {/* Chat Header */}
                <div className="h-[52px] min-h-[52px] px-3 flex items-center justify-between gap-2 border-b border-[#353535] bg-[#101010] shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedMatch(null)}
                      className="text-sm font-medium text-[#FF6B6B] hover:opacity-80 transition-opacity cursor-pointer p-1 shrink-0"
                    >
                      ←
                    </button>
                    <div className="w-9 h-9 rounded-full bg-[#1D1D1D] border border-[#2563EB] overflow-hidden flex items-center justify-center shrink-0">
                      {selectedMatch.otherUserPrimaryPhoto || selectedMatch.photoUrl ? (
                        <img
                          src={selectedMatch.otherUserPrimaryPhoto || selectedMatch.photoUrl}
                          alt="Match"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <User className="w-5 h-5 text-[#B7B4AC]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3 className="truncate max-w-[130px] sm:max-w-[200px] font-semibold text-base text-[#F7F5EF] leading-tight">
                          {formatShortName(selectedMatch.otherUserName || selectedMatch.name)}
                        </h3>
                        {(selectedMatch.streakCount ?? 0) > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30 shrink-0">
                            {t('playground.streakDays', { count: selectedMatch.streakCount })}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {isOtherTyping ? (
                          <span className="text-[11px] font-semibold text-emerald-400 animate-pulse flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                            {t('chat.typing')}
                          </span>
                        ) : selectedMatch.otherUserLastActive &&
                          Date.now() - new Date(selectedMatch.otherUserLastActive).getTime() < 15 * 60 * 1000 ? (
                          <span className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                            <span>🟢</span>
                            <span>{t('chatMenu.online')}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#8B949E]">
                            {t('chatMenu.activeRecently')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {liveEta && (
                      <span className="px-2.5 py-1 rounded-full bg-[#2563EB]/20 border border-[#38BDF8]/40 text-[#38BDF8] text-[10px] font-bold">
                        📍 {liveEta.distanceMeters}m
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setChatMenuOpen(true)}
                      title={t('chatMenu.menu')}
                      aria-label={t('chatMenu.menu')}
                      className="p-2 rounded-full border border-[#353535] bg-[#1D1D1D] text-[#F7F5EF] hover:border-[#FFC629] transition-all cursor-pointer"
                    >
                      <Menu className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Prominent LiveKit call actions */}
                <div className="grid grid-cols-2 gap-2 px-3 py-3 border-b border-[#353535] bg-[#101010] shrink-0">
                  <button
                    type="button"
                    onClick={() => { setWebCallType("audio"); setWebCallOpen(true); }}
                    aria-label="Start a voice call"
                    className="min-h-11 rounded-xl border border-[#FFC629]/50 bg-[#FFC629]/10 px-3 py-2.5 text-[#FFC629] hover:bg-[#FFC629]/20 transition-colors cursor-pointer flex items-center justify-center gap-2 text-sm font-semibold"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Voice call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setWebCallType("video"); setWebCallOpen(true); }}
                    aria-label="Start a video call"
                    className="min-h-11 rounded-xl bg-[#FFC629] px-3 py-2.5 text-[#101010] hover:bg-[#FFD45A] transition-colors cursor-pointer flex items-center justify-center gap-2 text-sm font-bold"
                  >
                    <Video className="w-4 h-4" />
                    <span>Video call</span>
                  </button>
                </div>

                {/* Connection Status Line */}
                {!wsConnected && (
                  <div className="flex items-center justify-center gap-1.5 py-1 bg-[#161B22] border-b border-[#353535] text-[11px] text-[#B7B4AC]">
                    <Loader2 className="w-3 h-3 animate-spin text-[#2563EB]" />
                    <span>{t('matches.reconnecting')}</span>
                  </div>
                )}

                {/* Messages List Area */}
                <div className="flex-1 relative flex flex-col min-h-0">
                  <div
                    ref={scrollContainerRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                      setIsNearBottom(near);
                      if (near) setShowNewMessagesPill(false);
                    }}
                    className="flex-1 flex flex-col px-3 py-3 overflow-y-auto scroll-smooth"
                  >
                    {chatMessages.length === 0 ? (
                      <div className="my-auto flex flex-col items-center justify-center py-12 gap-3 text-center">
                        <MessageCircle className="w-10 h-10 text-[#6F6B63]" />
                        <span className="text-sm font-semibold text-[#B7B4AC]">{t('matches.noMessages')}</span>
                      </div>
                    ) : (
                      webChatItems.map((item) => {
                        if (item.type === 'divider') {
                          return (
                            <div key={item.id} className="flex justify-center my-3">
                              <span className="px-3 py-1 rounded-full bg-[#161B22] border border-[#353535] text-[11px] font-semibold text-[#8B949E]">
                                {item.text}
                              </span>
                            </div>
                          );
                        }
                        const msg = item.msg;
                        const isMe = msg.senderId === user?.id || msg.senderId === 'me';
                        const isDeleted = Boolean(msg.deletedAt);
                        const canEdit = isMe && !isDeleted && (Date.now() - new Date(msg.createdAt).getTime() <= 15 * 60 * 1000);
                        const partnerPhoto = selectedMatch?.otherUserPrimaryPhoto || selectedMatch?.photoUrl;

                        return (
                          <div
                            key={item.id}
                            className={`group relative flex flex-col ${isMe ? 'items-end' : 'items-start'} ${
                              item.isLastInGroup ? 'mb-2.5' : 'mb-0.5'
                            }`}
                          >
                            <div className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'} w-full`}>
                              {!isMe && (
                                <div className="w-8 h-8 shrink-0 flex items-center justify-center">
                                  {item.isLastInGroup && (
                                    partnerPhoto ? (
                                      <img
                                        src={partnerPhoto}
                                        alt={selectedMatch?.otherUserName || 'Partner'}
                                        className="w-8 h-8 rounded-full object-cover border border-[#353535]"
                                      />
                                    ) : (
                                      <div className="w-8 h-8 rounded-full bg-[#1D1D1D] border border-[#353535] flex items-center justify-center text-xs font-bold text-[#B7B4AC]">
                                        {(selectedMatch?.otherUserName || 'K').charAt(0)}
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                            {isDeleted ? (
                              <div className="px-3.5 py-1.5 rounded-2xl text-xs italic bg-[#161B22] border border-[#353535] text-[#8B949E] flex items-center gap-1.5">
                                <Trash2 className="w-3 h-3 text-[#6E7681]" />
                                <span>{t('chat.deletedMessage')}</span>
                              </div>
                            ) : (
                              <div
                                className="relative group/bubble max-w-[78%]"
                                onDoubleClick={() => handleToggleReaction(msg.id, '❤️')}
                              >
                                {msg.mediaType === 'gift' ? (
                                  <div className="px-5 py-3 rounded-2xl bg-gradient-to-br from-[#FFC629]/25 to-[#2563EB]/25 border border-[#FFC629]/50 text-center shadow-lg">
                                    <div className="text-3xl mb-1">
                                      {msg.mediaUrl === 'crown' ? '👑' : msg.mediaUrl === 'champagne' ? '🥂' : '🌹'}
                                    </div>
                                    <div className="text-xs font-bold text-[#F7F5EF]">{msg.content}</div>
                                  </div>
                                ) : msg.mediaType === 'voice' ? (
                                  <button
                                    type="button"
                                    onClick={() => handlePlayChatVoice(msg.id, msg.mediaUrl)}
                                    className={`px-4 py-2.5 rounded-2xl flex items-center gap-2.5 text-xs font-semibold cursor-pointer ${
                                      isMe
                                        ? 'bg-[#2563EB] text-[#F7F5EF]'
                                        : 'bg-[#1D1D1D] border border-[#353535] text-[#F7F5EF]'
                                    }`}
                                  >
                                    {playingChatVoiceId === msg.id ? (
                                      <Pause className="w-4 h-4 fill-current" />
                                    ) : (
                                      <Play className="w-4 h-4 fill-current" />
                                    )}
                                    <Volume2 className="w-4 h-4 opacity-80" />
                                    <span>{t('playground.recordVoice')}</span>
                                  </button>
                                ) : msg.mediaType === 'date_invite' && msg.gameData ? (
                                  (() => {
                                    const status = msg.gameData.answers?.status || 'pending';
                                    const inviteId = msg.gameData.answers?.inviteId || msg.mediaUrl || '';
                                    return (
                                      <div className="px-4 py-3 rounded-2xl bg-[#161B22] border border-[#38BDF8]/50 text-[#F7F5EF] space-y-2 min-w-[220px]">
                                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#38BDF8] uppercase tracking-wider">
                                          <MapPin className="w-3.5 h-3.5" />
                                          <span>{t('dates.title')}</span>
                                        </div>
                                        <p className="text-sm font-semibold">{msg.gameData.question}</p>
                                        {status === 'pending' && !isMe ? (
                                          <div className="flex items-center gap-2 pt-1">
                                            <button
                                              type="button"
                                              onClick={() => handleRespondDateInvite(msg.id, inviteId, 'accept')}
                                              className="flex-1 py-1.5 rounded-lg bg-[#3FB950] text-[#101010] text-xs font-bold cursor-pointer"
                                            >
                                              {t('dates.accept')}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleRespondDateInvite(msg.id, inviteId, 'decline')}
                                              className="px-3 py-1.5 rounded-lg bg-[#353535] text-[#B7B4AC] text-xs font-bold cursor-pointer"
                                            >
                                              {t('dates.decline')}
                                            </button>
                                          </div>
                                        ) : (
                                          <div className="flex flex-col gap-1.5">
                                            <span className={`inline-block text-[11px] font-bold ${status === 'accepted' ? 'text-[#3FB950]' : 'text-[#8B949E]'}`}>
                                              {status === 'accepted' ? t('dates.accepted') : status === 'declined' ? t('dates.declined') : '...'}
                                            </span>
                                            {status === 'accepted' && (
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  const text = encodeURIComponent(
                                                    t('safety.shareDateText', {
                                                      name: selectedMatch?.otherUserName || 'kinn Member',
                                                      spot: msg.gameData?.question || '',
                                                      time: '',
                                                      link: `https://kinn.ink/p/${selectedMatch?.otherUserId || ''}`,
                                                    })
                                                  );
                                                  window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
                                                }}
                                                className="px-2.5 py-1 rounded-lg bg-[#2563EB]/20 border border-[#38BDF8]/40 text-[#38BDF8] text-[10px] font-bold text-left cursor-pointer"
                                              >
                                                {t('safety.shareDateBestie')}
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : msg.mediaType === 'game_prompt' && msg.gameData ? (
                                  (() => {
                                    const answers = msg.gameData.answers || {};
                                    const myAns = user?.id ? answers[user.id] : undefined;
                                    const otherId = selectedMatch?.otherUserId;
                                    const otherAns = otherId ? answers[otherId] : Object.entries(answers).find(([k]) => k !== user?.id)?.[1];
                                    const bothAnswered = Boolean(myAns && otherAns);
                                    return (
                                      <div className="px-4 py-3 rounded-2xl bg-[#161B22] border border-[#FFC629]/50 text-[#F7F5EF] space-y-2 min-w-[220px]">
                                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#FFC629] uppercase tracking-wider">
                                          <Dices className="w-3.5 h-3.5" />
                                          <span>{t('playground.questionGame')}</span>
                                        </div>
                                        <p className={`text-sm font-semibold ${!bothAnswered ? 'blur-[3px] select-none' : ''}`}>
                                          {msg.gameData.question}
                                        </p>
                                        {bothAnswered ? (
                                          <div className="space-y-1.5 pt-1 border-t border-[#353535] text-xs">
                                            <p><span className="text-[#38BDF8] font-bold">You:</span> {myAns}</p>
                                            <p><span className="text-[#FFC629] font-bold">{selectedMatch?.otherUserName?.split(' ')[0] || 'Match'}:</span> {otherAns}</p>
                                          </div>
                                        ) : myAns ? (
                                          <p className="text-[11px] text-[#8B949E]">{t('playground.waitingPartnerAnswer')}</p>
                                        ) : (
                                          <div className="flex items-center gap-1.5 pt-1">
                                            <input
                                              type="text"
                                              value={gameAnswersDraft[msg.id] || ''}
                                              onChange={(e) => setGameAnswersDraft((prev) => ({ ...prev, [msg.id]: e.target.value }))}
                                              placeholder={t('playground.yourAnswer')}
                                              className="flex-1 bg-[#101010] border border-[#353535] rounded-lg px-2.5 py-1.5 text-xs text-[#F7F5EF] outline-none"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleSubmitGameAnswer(msg.id)}
                                              className="px-2.5 py-1.5 rounded-lg bg-[#FFC629] text-[#101010] text-xs font-bold cursor-pointer"
                                            >
                                              {t('playground.submitAnswer')}
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })()
                                ) : (
                                  <div
                                    className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words whitespace-pre-wrap ${
                                      isMe
                                        ? 'bg-[#2563EB] text-[#F7F5EF] rounded-br-xs'
                                        : 'bg-[#1D1D1D] border border-[#353535] text-[#F7F5EF] rounded-bl-xs'
                                    }`}
                                  >
                                    {msg.replyTo && (
                                      <div className="text-[11px] bg-black/25 border-l-2 border-[#93C5FD] pl-2 py-1 mb-2 rounded-r text-[#CBD5E1] truncate">
                                        <span className="font-semibold block text-[10px] text-[#BFDBFE]">
                                          {msg.replyTo.senderId === user?.id || msg.replyTo.senderId === 'me'
                                            ? t('chat.replyingTo')
                                            : t('chat.reply')}
                                        </span>
                                        <span className="truncate block opacity-90">{msg.replyTo.content || t('chat.deletedMessage')}</span>
                                      </div>
                                    )}
                                    {msg.content}
                                  </div>
                                )}

                                {/* Reaction Pills */}
                                {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                                  <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                                    {Object.entries(msg.reactions).map(([emoji, users]) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => handleToggleReaction(msg.id, emoji)}
                                        className={`px-1.5 py-0.5 rounded-full text-[11px] border flex items-center gap-1 cursor-pointer ${
                                          user?.id && users.includes(user.id)
                                            ? 'bg-[#2563EB]/25 border-[#2563EB] text-white'
                                            : 'bg-[#161B22] border-[#353535] text-[#CBD5E1]'
                                        }`}
                                      >
                                        <span>{emoji}</span>
                                        {users.length > 1 && <span className="text-[10px]">{users.length}</span>}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {/* Hover action buttons + reaction picker */}
                                <div
                                  className={`absolute top-1/2 -translate-y-1/2 ${
                                    isMe ? '-left-36' : '-right-36'
                                  } hidden group-hover/bubble:flex items-center gap-0.5 bg-[#161B22] border border-[#353535] rounded-full px-1.5 py-0.5 shadow-md z-10`}
                                >
                                  {['❤️', '😂', '🔥', '😮', '👏'].map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => handleToggleReaction(msg.id, emoji)}
                                      className="p-0.5 text-xs hover:scale-125 transition-transform cursor-pointer"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => handleStartReply(msg)}
                                    title={t('chat.reply')}
                                    className="p-1 hover:text-[#2563EB] text-[#8B949E] transition-colors cursor-pointer"
                                  >
                                    <Reply className="w-3.5 h-3.5" />
                                  </button>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => handleStartEdit(msg)}
                                      title={t('chat.edit')}
                                      className="p-1 hover:text-[#FFC629] text-[#8B949E] transition-colors cursor-pointer"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {isMe && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteMessage(msg.id)}
                                      title={t('chat.delete')}
                                      className="p-1 hover:text-[#FF6B6B] text-[#8B949E] transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                            </div>

                            {item.isLastInGroup && (
                              <div className={`flex items-center gap-1.5 mt-1 px-1 text-[10px] text-[#8B949E] ${!isMe ? 'ml-10' : ''}`}>
                                <span>{item.timeText}</span>
                                {msg.editedAt && (
                                  <span className="italic text-[9px] text-[#6E7681]">({t('chat.edited')})</span>
                                )}
                                {isMe && (
                                  <span className="flex items-center gap-1">
                                    {msg.status === 'sending' ? (
                                      <Clock className="w-2.5 h-2.5 text-[#8B949E]" />
                                    ) : msg.status === 'failed' ? (
                                      <button
                                        type="button"
                                        onClick={() => handleSendMessage(msg.localPlaintext || msg.content, msg.id)}
                                        title={t('chat.retry')}
                                        className="text-red-400 hover:text-red-300 cursor-pointer"
                                      >
                                        <AlertCircle className="w-3 h-3 text-red-400" />
                                      </button>
                                    ) : msg.readAt || unlockedReadTimes[msg.id] ? (
                                      <span title={t('chat.read')} className="flex items-center gap-1">
                                        <CheckCheck className="w-3.5 h-3.5 text-[#22C55E]" />
                                        {unlockedReadTimes[msg.id] && (
                                          <span className="text-[9px] text-[#22C55E]">
                                            {t('playground.seenAt', { time: formatMessageTime(unlockedReadTimes[msg.id]!) })}
                                          </span>
                                        )}
                                      </span>
                                    ) : msg.deliveredAt ? (
                                      <button
                                        type="button"
                                        onClick={handlePeekReadReceipt}
                                        title={t('playground.peekReadTime')}
                                        className="cursor-pointer hover:opacity-80"
                                      >
                                        <CheckCheck className="w-3.5 h-3.5 text-[#8B949E]" />
                                      </button>
                                    ) : (
                                      <span title={t('chat.sent')}><Check className="w-3 h-3 text-[#8B949E]" /></span>
                                    )}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* New Messages Pill */}
                  {showNewMessagesPill && (
                    <button
                      type="button"
                      onClick={() => {
                        scrollToBottom(true);
                        setShowNewMessagesPill(false);
                      }}
                      className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-[#2563EB] text-[#F7F5EF] text-xs font-semibold px-3.5 py-1.5 rounded-full shadow-lg flex items-center gap-1.5 hover:bg-[#1A4DB8] transition-all cursor-pointer z-20"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                      <span>{t('matches.newMessages')}</span>
                    </button>
                  )}
                </div>

                {/* Replying banner */}
                {replyingToMessage && (
                  <div className="flex items-center justify-between px-3 py-1.5 bg-[#161B22] border-l-4 border-[#2563EB] rounded-lg text-xs text-[#CBD5E1] mx-1 mb-1">
                    <div className="flex flex-col truncate pr-2">
                      <span className="font-semibold text-[11px] text-[#60A5FA]">{t('chat.replyingTo')}</span>
                      <span className="truncate text-[11px] text-[#8B949E]">{replyingToMessage.content}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingToMessage(null)}
                      className="p-1 text-[#8B949E] hover:text-[#F7F5EF] cursor-pointer"
                      title={t('chat.cancel')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Editing banner */}
                {editingMessage && (
                  <div className="flex items-center justify-between px-3 py-1.5 bg-[#161B22] border-l-4 border-[#FFC629] rounded-lg text-xs text-[#CBD5E1] mx-1 mb-1">
                    <div className="flex items-center gap-1.5 truncate">
                      <Edit2 className="w-3.5 h-3.5 text-[#FFC629]" />
                      <span className="font-semibold text-[11px] text-[#FFC629]">{t('chat.editing')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMessage(null);
                        setInputMessage('');
                        if (textareaRef.current) textareaRef.current.style.height = 'auto';
                      }}
                      className="p-1 text-[#8B949E] hover:text-[#F7F5EF] cursor-pointer"
                      title={t('chat.cancel')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Icebreaker Roulette (when no messages yet) */}
                {chatMessages.length === 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-2 px-1">
                    {[t('playground.icebreaker1'), t('playground.icebreaker2'), t('playground.icebreaker3')].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSendMessage(prompt)}
                        className="shrink-0 px-3 py-1.5 rounded-full bg-[#1D1D1D] border border-[#2563EB]/40 text-xs font-medium text-[#F7F5EF] hover:border-[#2563EB] transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                {/* Gift Celebration Overlay */}
                {activeGiftOverlay && (
                  <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center">
                    <div className="text-7xl animate-bounce drop-shadow-2xl">
                      {activeGiftOverlay === 'crown' ? '👑' : activeGiftOverlay === 'champagne' ? '🥂' : '🌹'}
                    </div>
                  </div>
                )}

                {isOpeningStage && !myOpeningMessageSent && (
                  <div className="mb-2 rounded-xl border border-[#2563EB]/30 bg-[#2563EB]/10 px-3 py-2.5">
                    <p className="text-xs font-semibold text-[#60A5FA]">
                      {openingMessages.length === 0 ? t('matches.startConversation') : t('matches.yourTurnToOpen')}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#B7B4AC]">
                      {openingMessages.length === 0 ? t('matches.openingMessageHint') : t('matches.openingReplyHint')}
                    </p>
                  </div>
                )}

                {/* Expired Match Revive Banner OR Message Input Bar */}
                {selectedMatch?.expiresAt && new Date(selectedMatch.expiresAt).getTime() < Date.now() && !selectedMatch?.isRevived ? (
                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#353535]">
                    <span className="text-xs font-semibold text-[#FF6B6B]">
                      {t('playground.matchExpired')}
                    </span>
                    <button
                      type="button"
                      onClick={handleReviveMatch}
                      className="px-4 py-2 rounded-full bg-[#FFC629] text-[#101010] text-xs font-bold hover:opacity-90 cursor-pointer"
                    >
                      {t('playground.reviveMatch')}
                    </button>
                  </div>
                ) : isOpeningStage && myOpeningMessageSent ? (
                  <div className="pt-3 border-t border-[#353535] text-center text-xs text-[#8B949E]">
                    {t('matches.waitingOpeningReply', { name: selectedMatch.otherUserName?.split(' ')[0] || 'your match' })}
                  </div>
                ) : (
                  <div className="flex items-end gap-2 pt-2 border-t border-[#353535]">
                    <button
                      type="button"
                      onClick={handleToggleChatVoiceRecord}
                      className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer shrink-0 mb-0.5 ${
                        chatRecording
                          ? 'bg-[#EF4444]/20 border-[#EF4444] text-[#EF4444] animate-pulse'
                          : 'bg-[#1D1D1D] border-[#353535] text-[#38BDF8] hover:border-[#38BDF8]'
                      }`}
                      title={chatRecording ? t('playground.recording') : t('playground.recordVoice')}
                    >
                      {chatRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      disabled={wingmanLoading}
                      onClick={async () => {
                        if (!token || !selectedMatch || wingmanLoading) return;
                        setWingmanLoading(true);
                        try {
                          const lastMsg = chatMessages[chatMessages.length - 1]?.content || '';
                          const res = await apiFetch('/api/ai/wingman', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                            body: JSON.stringify({
                              matchId: selectedMatch.id,
                              partnerName: selectedMatch.otherUserName || selectedMatch.name,
                              lastMessage: lastMsg,
                              language: currentLang,
                            }),
                          });
                          if (res.ok) {
                            const data = await res.json();
                            if (data?.suggestion) setInputMessage(data.suggestion);
                          }
                        } catch {}
                        setWingmanLoading(false);
                      }}
                      className="w-9 h-9 rounded-full bg-[#1D1D1D] border border-[#353535] text-[#A855F7] flex items-center justify-center hover:border-[#A855F7] transition-colors cursor-pointer shrink-0 mb-0.5 disabled:opacity-50"
                      title={t('chatMenu.wingman')}
                      aria-label={t('chatMenu.wingman')}
                    >
                      {wingmanLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                    </button>
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      placeholder={isOpeningStage ? t('matches.openingMessagePlaceholder') : t('matches.typeMessage')}
                      value={inputMessage}
                      maxLength={1000}
                      onChange={(e) => {
                        setInputMessage(e.target.value);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;

                        const now = Date.now();
                        if (selectedMatch?.id && now - lastTypingSentRef.current > 3000 && wsRef.current?.readyState === WebSocket.OPEN) {
                          lastTypingSentRef.current = now;
                          wsRef.current.send(JSON.stringify({ type: 'typing', matchId: selectedMatch.id }));
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (inputMessage.trim() && !isSendingMessage) {
                            handleSendMessage();
                          }
                        }
                      }}
                      className="flex-1 bg-[#1D1D1D] border border-[#353535] focus:border-[#2563EB] rounded-2xl px-3.5 py-2 text-sm text-[#F7F5EF] placeholder-[#6F6B63] outline-none resize-none max-h-[120px] leading-relaxed"
                    />
                    <button
                      type="button"
                      onClick={() => handleSendMessage()}
                      disabled={isSendingMessage || !inputMessage.trim()}
                      className="w-9 h-9 rounded-full bg-[#2563EB] text-[#F7F5EF] flex items-center justify-center hover:bg-[#1A4DB8] transition-colors disabled:opacity-40 cursor-pointer shrink-0 mb-0.5"
                      aria-label={t('matches.send')}
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Report User Modal */}
                {reportingTarget && (
                  <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
                    <div className="bg-[#1D1D1D] border border-[#353535] rounded-2xl p-5 max-w-sm w-full flex flex-col gap-4 shadow-xl">
                      <div className="flex items-center justify-between">
                        <h3 className="font-serif text-base font-bold text-[#F7F5EF] flex items-center gap-2">
                          <Flag className="w-4 h-4 text-[#FF6B6B]" />
                          <span>{t('chat.report')}</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => setReportingTarget(null)}
                          className="text-[#8B949E] hover:text-[#F7F5EF] cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {reportSuccess ? (
                        <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
                          <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                          <span className="text-sm font-semibold text-[#F7F5EF]">{t('chat.reportSubmitted')}</span>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-col gap-2">
                            <span className="text-xs font-semibold text-[#8B949E]">{t('chat.selectReason')}</span>
                            {(['harassment', 'wrong_intent', 'fake_profile', 'other'] as const).map((r) => {
                              const labelKey = r === 'harassment' ? 'chat.reasonHarassment'
                                : r === 'wrong_intent' ? 'chat.reasonInappropriate'
                                : r === 'fake_profile' ? 'chat.reasonFake'
                                : 'chat.reasonOther';
                              return (
                                <button
                                  key={r}
                                  type="button"
                                  onClick={() => {
                                    setReportReason(r);
                                    setReportError('');
                                  }}
                                  className={`py-2 px-3 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${
                                    reportReason === r
                                      ? 'border-[#2563EB] bg-[#2563EB]/15 text-[#F7F5EF]'
                                      : 'border-[#353535] bg-[#101010] text-[#8B949E] hover:text-[#F7F5EF]'
                                  }`}
                                >
                                  {t(labelKey)}
                                </button>
                              );
                            })}
                          </div>

                          {reportError && <p role="alert" className="text-xs text-[#FF8A8A]">{reportError}</p>}
                          <div className="flex items-center gap-2 mt-2">
                            <button
                              type="button"
                              onClick={() => setReportingTarget(null)}
                              className="flex-1 py-2 px-3 border border-[#353535] text-[#8B949E] hover:text-[#F7F5EF] rounded-xl text-xs font-semibold cursor-pointer"
                            >
                              {t('chat.cancel')}
                            </button>
                            <button
                              type="button"
                              onClick={handleSubmitReport}
                              disabled={isSubmittingReport || !reportReason}
                              className="flex-1 py-2 px-3 bg-[#FF6B6B] hover:bg-[#FF5252] text-white rounded-xl text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              {isSubmittingReport && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>{t('chat.report')}</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Match List */
              <>
                <h2 className="font-serif text-lg font-bold text-[#F7F5EF]">
                  {t('matches.guidedChatTitle')}
                </h2>

                {realMatches.filter((matchItem: any) => chatSection === 'messages' && !Boolean(matchItem.lastMessage || matchItem.lastMessageAt || Number(matchItem.unreadCount) > 0)).length === realMatches.length && (
                  <div className="rounded-2xl border border-dashed border-[#30363D] p-8 text-center text-sm text-[#B7B4AC]">
                    {chatSection === 'messages' ? 'No conversations yet. Open a match to start chatting.' : 'No matches yet. Discover people and connect.'}
                  </div>
                )}
                {realMatches.filter((matchItem: any) => chatSection === 'matches' || Boolean(matchItem.lastMessage || matchItem.lastMessageAt || Number(matchItem.unreadCount) > 0)).map((matchItem: any) => {
                  const hoursLeft = matchItem.expiresAt
                    ? Math.max(0, Math.round((new Date(matchItem.expiresAt).getTime() - Date.now()) / 3600000))
                    : null;
                  return (
                    <div
                      key={matchItem.id}
                      onClick={() => handleOpenMatch(matchItem)}
                      className="p-3.5 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex items-center gap-3.5 hover:border-[#2563EB]/50 transition-colors cursor-pointer"
                    >
                      <div className="w-12 h-12 rounded-full overflow-hidden bg-[#292929] border border-[#2563EB] flex items-center justify-center shrink-0">
                        {matchItem.otherUserPrimaryPhoto || matchItem.photoUrl ? (
                          <img
                            src={matchItem.otherUserPrimaryPhoto || matchItem.photoUrl}
                            alt="Match"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-6 h-6 text-[#B7B4AC]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-sm text-[#F7F5EF] truncate">
                            {matchItem.otherUserName || matchItem.name}
                            {matchItem.otherUserAge ? `, ${matchItem.otherUserAge}` : ''}
                          </h3>
                          <span className="text-[10px] text-[#B7B4AC] shrink-0 font-mono">
                            {hoursLeft === null ? t('matches.conversationOpen') : t('matches.hoursLeft', { count: hoursLeft })}
                          </span>
                        </div>
                        <p className="text-xs text-[#B7B4AC] truncate mt-0.5">
                          {matchItem.lastMessage || '...'}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="text-[9px] font-bold bg-[#2563EB]/20 text-[#2563EB] px-2 py-0.5 rounded">
                            {t('matches.phase', { phase: matchItem.conversationPhase || 1 })}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}

        {/* TAB: ACTIVITY FEED (LIKES, COMPLIMENTS, DRINKS & SEARCHES) */}
        {activeTab === 'admirers' && (
          <div className="flex-1 flex flex-col p-4 gap-4 overflow-y-auto relative">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#FFC629]" />
                <h2 className="font-serif text-lg font-bold text-[#F7F5EF]">
                  {t('activity.title')}
                </h2>
                {unreadActivityCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#FF6B6B]/20 text-[#FF6B6B] text-xs font-bold">
                    {unreadActivityCount > 99 ? '99+' : unreadActivityCount}
                  </span>
                )}
              </div>
              {isAdmirersUnblurred && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#3FB950]/15 border border-[#3FB950]/40 text-[#3FB950] text-[10px] font-bold">
                  {t('admirers.unblurredBadge')}
                </span>
              )}
            </div>

            {/* Activity Filter Pills */}
            <div className="flex gap-2 overflow-x-auto pb-1 shrink-0">
              {(
                [
                  { key: 'requests', label: t('discover.requestsTab') },
                  { key: 'all', label: t('activity.all') },
                  { key: 'likes', label: t('activity.likes') },
                  { key: 'golden', label: t('discover.goldenBid') },
                  { key: 'compliments', label: t('activity.compliments') },
                  { key: 'searches', label: t('activity.searches') },
                  { key: 'posts', label: t('activity.posts') },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setActivityFilter(pill.key)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    activityFilter === pill.key
                      ? 'bg-[#FFC629] text-[#101010] border-[#FFC629]'
                      : 'bg-[#1D1D1D] text-[#B7B4AC] border-[#353535]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {activityFilter === 'requests' && (
              <section className="flex flex-col gap-3">
                {isLoadingRequests ? (
                  <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[#FFC629]" /></div>
                ) : pendingRequests.length === 0 ? (
                  <div className="py-14 flex flex-col items-center gap-3 text-center">
                    <Inbox className="w-10 h-10 text-[#6F6B63]" />
                    <span className="text-sm font-semibold text-[#B7B4AC]">{t('requests.emptyTitle')}</span>
                    <span className="text-xs text-[#8B949E]">New people who want to connect will appear here.</span>
                  </div>
                ) : pendingRequests.map((request) => (
                  <article key={request.id} className="rounded-2xl border border-[#353535] bg-[#1D1D1D] p-3 flex gap-3">
                    {request.photoUrl ? <img src={request.photoUrl} alt="" className="h-20 w-20 rounded-xl object-cover" /> : <div className="h-20 w-20 rounded-xl bg-[#292929] flex items-center justify-center"><User className="w-7 h-7 text-[#6F6B63]" /></div>}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1"><span className="font-bold text-sm text-[#F7F5EF]">{request.firstName}{request.age ? `, ${request.age}` : ''}</span>{request.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-[#FFC629]" />}</div>
                      <p className="text-[11px] text-[#8B949E] mt-0.5">{request.campusName || request.city || request.district || ''}</p>
                      {request.bio && <p className="text-xs text-[#B7B4AC] mt-1 line-clamp-2">{request.bio}</p>}
                      <div className="flex gap-2 mt-2">
                        <button type="button" onClick={() => void handleAcceptTalkRequest(request.id)} disabled={isAcceptingRequest || isDecliningRequest} className="flex-1 rounded-full bg-[#FFC629] text-[#101010] py-2 text-xs font-bold disabled:opacity-50">{isAcceptingRequest ? '…' : 'Accept'}</button>
                        <button type="button" onClick={() => void handleDeclineTalkRequest(request.id)} disabled={isAcceptingRequest || isDecliningRequest} className="rounded-full border border-[#4A4540] text-[#B7B4AC] px-4 py-2 text-xs font-semibold disabled:opacity-50">{isDecliningRequest ? '…' : 'Decline'}</button>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            )}

            {/* Secret Crush Matcher (Confidential 3 Slots) */}
            {activityFilter === 'all' && (
              <Suspense fallback={null}>
                <SecretCrushCard
                  token={token}
                  onMatched={(mId) => {
                    setActiveTab('matches');
                    if (mId) setSelectedMatch({ id: mId } as any);
                  }}
                />
              </Suspense>
            )}

            {(activityFilter === 'all' || activityFilter === 'likes') && sentProposals.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#FFC629]">{t('activity.sentProposals')}</h3>
                {sentProposals.map((proposal) => {
                  const statusKey = {
                    unseen: 'proposalUnseen',
                    seen: 'proposalSeen',
                    rejected: 'proposalRejected',
                    not_recently_active: 'proposalInactive',
                    matched: 'proposalMatched',
                  }[proposal.status as string] ?? 'proposalUnseen';
                  return (
                    <button
                      key={proposal.id}
                      type="button"
                      onClick={() => proposal.matchId && void handleOpenMatchById(proposal.matchId)}
                      disabled={!proposal.matchId}
                      className="flex items-center gap-3 rounded-xl border border-[#353535] bg-[#1D1D1D] p-2.5 text-left disabled:cursor-default"
                    >
                      {proposal.photoUrl ? (
                        <img src={proposal.photoUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                      ) : (
                        <div className="h-10 w-10 rounded-full bg-[#292929]" />
                      )}
                      <span className="flex-1 text-sm font-semibold text-[#F7F5EF]">{proposal.firstName}</span>
                      <span className={`text-xs ${proposal.status === 'rejected' ? 'text-[#FF6B6B]' : 'text-[#8B949E]'}`}>
                        {t(`activity.${statusKey}`)}
                      </span>
                    </button>
                  );
                })}
              </section>
            )}

            {(activityFilter === 'all' || activityFilter === 'posts') && postNotifications.length > 0 && (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#FFC629]">{t('activity.posts')}</h3>
                {postNotifications.map((item) => (
                  <div key={item.id} className="rounded-xl border border-[#353535] bg-[#1D1D1D] p-3 flex items-center gap-3">
                    {item.type === 'like' ? <Heart className="w-4 h-4 text-[#FFC629]" /> : <MessageCircle className="w-4 h-4 text-[#FFC629]" />}
                    <p className="text-xs text-[#F7F5EF] flex-1">{item.type === 'like' ? t('activity.postLike', { name: item.actorName }) : t('activity.postComment', { name: item.actorName, comment: item.text ?? '' })}</p>
                  </div>
                ))}
              </section>
            )}
            {activityFilter === 'posts' && postNotifications.length === 0 && (
              <div className="py-14 flex flex-col items-center gap-3 text-center"><ImageIcon className="w-10 h-10 text-[#6F6B63]" /><span className="text-sm font-semibold text-[#B7B4AC]">{t('activity.posts')}</span><span className="text-xs text-[#8B949E]">Likes and comments on our posts will appear here.</span></div>
            )}

            {/* Received Photo Compliments & Virtual Drinks */}
            {(activityFilter === 'all' || activityFilter === 'compliments') && photoCompliments.length > 0 && (
              <div className="flex flex-col gap-2">
                {photoCompliments.map((c) => {
                  const isDrink = c.giftType === 'coffee' || c.giftType === 'cocktail';
                  return (
                    <div key={c.id} className="p-3.5 rounded-2xl bg-[#FFC629]/10 border border-[#FFC629]/40 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-[#FFC629]">
                            {isDrink ? (c.giftType === 'cocktail' ? '🍸' : '☕') : '💬'} {c.senderFirstName}
                          </span>
                          {isDrink && (
                            <span className="text-[10px] font-semibold text-[#38BDF8]">{t('activity.gift')}</span>
                          )}
                        </div>
                        <p className="text-xs text-[#F7F5EF] italic truncate mt-0.5">"{c.commentText}"</p>
                      </div>
                      {c.senderId && (
                        <button
                          type="button"
                          onClick={() => handleInstantMatch(c.senderId!)}
                          className="px-3 py-1.5 rounded-full bg-[#3FB950] text-[#101010] text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          {t('activity.matchReply')}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Free name search and search visibility */}
            {(activityFilter === 'all' || activityFilter === 'searches') && (
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchName(e.target.value)}
                  placeholder={t('search.placeholder')}
                  className="w-full bg-[#1D1D1D] border border-[#353535] focus:border-[#2563EB] rounded-xl px-3.5 py-2 text-xs text-[#F7F5EF] placeholder-[#6F6B63] outline-none"
                />
                {searchResults.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {searchResults.map((r) => (
                      <div key={r.id} className="shrink-0 px-3 py-1.5 rounded-xl bg-[#1D1D1D] border border-[#353535] text-xs text-[#F7F5EF] flex items-center gap-1.5">
                        <span className="font-semibold">{r.firstName}</span>
                        <span className="text-[10px] text-[#8B949E]">{r.campus}</span>
                      </div>
                    ))}
                  </div>
                )}
                {searchCount > 0 && (
                  <div className="p-3 rounded-2xl bg-[#161B22] border border-[#FFC629]/40 flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-[#F7F5EF]">
                        🔎 {t('search.searchedYouCount', { count: searchCount })}
                      </span>
                      {searchesUnmasked && revealedSearchers.length > 0 && (
                        <span className="text-[11px] text-[#38BDF8] mt-0.5">
                          {revealedSearchers.map((s) => s.firstName).join(', ')}
                        </span>
                      )}
                    </div>
                    {!searchesUnmasked && (
                      <button
                        type="button"
                        onClick={handleRevealSearches}
                        className="px-3 py-1.5 rounded-full bg-[#FFC629] text-[#101010] text-[11px] font-bold cursor-pointer shrink-0"
                      >
                        {t('search.revealCta')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {(activityFilter === 'all' || activityFilter === 'likes' || activityFilter === 'golden') && ((activityFilter === 'golden' ? admirers.filter((adm) => adm.isGoldenBid) : admirers).length === 0 ? (
              <div className="my-auto flex flex-col items-center justify-center py-14 gap-3 text-center">
                <Heart className="w-10 h-10 text-[#6F6B63]" />
                <span className="text-sm font-semibold text-[#B7B4AC]">{t('admirers.emptyTitle')}</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 pb-20">
                {(activityFilter === 'golden' ? admirers.filter((adm) => adm.isGoldenBid) : admirers).map((adm) => (
                  <div
                    key={adm.id}
                    className="rounded-2xl bg-[#1D1D1D] border border-[#353535] overflow-hidden flex flex-col relative shadow-lg"
                  >
                    <div className="relative h-44 w-full bg-[#292929] overflow-hidden">
                      {adm.photoUrl ? (
                        <img
                          src={adm.photoUrl}
                          alt={adm.displayName || t('admirers.secretAdmirer')}
                          className={`w-full h-full object-cover transition-all ${
                            !isAdmirersUnblurred ? 'blur-lg scale-110' : ''
                          }`}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <User className="w-10 h-10 text-[#6F6B63]" />
                        </div>
                      )}
                      {!isAdmirersUnblurred && (
                        <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                          <div className="w-10 h-10 rounded-full bg-[#101010]/80 border border-[#FFC629] flex items-center justify-center text-[#FFC629]">
                            <Lock className="w-4 h-4" />
                          </div>
                        </div>
                      )}
                      <div className="absolute top-2 left-2 right-2 flex justify-between">
                        <span className="bg-[#101010]/80 text-[#F7F5EF] text-[9px] font-semibold px-2 py-0.5 rounded-full">
                          {getIntentBadgeLabel(adm.primaryIntent, t)}
                        </span>
                      </div>
                    </div>

                    <div className="p-2.5 flex flex-col gap-1.5">
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold text-[#F7F5EF] truncate">
                          {isAdmirersUnblurred
                            ? `${adm.displayName || t('admirers.secretAdmirer')}${adm.age ? `, ${adm.age}` : ''}`
                            : t('admirers.secretAdmirer')}
                        </span>
                        {adm.isVerified && <BadgeCheck className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />}
                      </div>
                      <span className="text-[10px] text-[#8B949E] truncate">{adm.campus}</span>
                      {adm.introduction && <p className="line-clamp-3 text-[11px] leading-4 text-[#F7F5EF]">{adm.introduction}</p>}
                      <button type="button" onClick={() => void handleSendLikeMatchRequest(adm.id)} disabled={sendingLikeRequestId === adm.id || likeRequestSentIds.has(adm.id)} className="mt-1 w-full py-2 rounded-xl bg-[#E94057] text-white text-xs font-bold disabled:opacity-50">
                        {likeRequestSentIds.has(adm.id) ? 'Proposal sent' : sendingLikeRequestId === adm.id ? 'Sending…' : 'Send proposal'}
                      </button>
                      {isAdmirersUnblurred && <button type="button" onClick={() => handleInstantMatch(adm.id)} disabled={matchingAdmirerId === adm.id} className="w-full py-1.5 rounded-xl bg-[#3FB950] text-[#101010] text-xs font-bold disabled:opacity-50">{matchingAdmirerId === adm.id ? '...' : 'Match now'}</button>}
                    </div>
                  </div>
                ))}
              </div>
            ))}

            {activityFilter !== 'requests' && !isAdmirersUnblurred && admirers.length > 0 && (
              <div className="sticky bottom-2 left-0 right-0 p-3 rounded-2xl bg-[#161B22]/95 backdrop-blur-md border border-[#FFC629]/50 flex items-center justify-between gap-3 shadow-2xl">
                <span className="text-xs font-bold text-[#FFC629]">{t('admirers.momoPay')}</span>
                <button
                  type="button"
                  onClick={handleUnblurAdmirers}
                  disabled={isUnblurringAdmirers}
                  className="px-4 py-2 rounded-full bg-[#FFC629] text-[#101010] text-xs font-bold hover:opacity-95 cursor-pointer"
                >
                  {isUnblurringAdmirers ? '...' : t('admirers.unblurCta')}
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'serious' && (
          <MarriageRoom
            token={token}
            profile={marriageProfile}
            onProfileRefresh={refreshMarriageProfile}
          />
        )}

        {/* TAB 4: PROFILE & SETTINGS */}
        {activeTab === 'profile' && (
          <div className="flex-1 min-h-0 flex flex-col p-5 gap-4 overflow-y-auto">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-lg font-bold text-[#F7F5EF]">{profileSection === 'overview' ? t('profile.myProfile') : profileSection === 'media' ? 'Your media' : profileSection === 'edit' ? 'Edit profile' : profileSection === 'discovery' ? 'Discovery preferences' : profileSection === 'privacy' ? 'Privacy & safety' : profileSection === 'preferences' ? 'App preferences' : profileSection === 'account' ? 'Account' : profileSection === 'preview' ? 'Public profile preview' : profileSection === 'verification' ? 'Verification' : profileSection === 'membership' ? 'Membership' : 'Settings'}</h2>
                <button type="button" onClick={() => setProfileSection(profileSection === 'overview' ? 'settings' : 'overview')} className="rounded-full border border-[#30363D] px-3 py-1.5 text-xs font-semibold">{profileSection === 'overview' ? 'Settings' : 'Back'}</button>
              </div>

              {profileSection === 'overview' && (
                <section className="flex flex-col gap-5">
                  <div className="grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => setProfileSection('edit')} className="min-h-12 rounded-2xl border border-[#353535] bg-[#252525] px-3 py-3 flex items-center justify-center gap-2 text-sm font-semibold text-[#F7F5EF] hover:border-[#FFC629]/60">
                      <Edit2 className="w-4 h-4 text-[#FFC629]" /> Edit details
                    </button>
                    <button type="button" onClick={() => setActiveTab('serious')} className="min-h-12 rounded-2xl border border-[#353535] bg-[#252525] px-3 py-3 flex items-center justify-center gap-2 text-sm font-semibold text-[#F7F5EF] hover:border-[#FFC629]/60">
                      <Heart className="w-4 h-4 text-[#FFC629]" /> {t('marriage.title')}
                    </button>
                  </div>

                  <button type="button" onClick={() => setProfileSection('preview')} className="w-full min-h-12 rounded-2xl border border-[#FFC629]/70 bg-[#1D1D1D] px-4 py-3 flex items-center justify-center gap-2 text-sm font-semibold text-[#F7F5EF] hover:bg-[#FFC629]/10">
                    <EyeOff className="w-4 h-4 text-[#FFC629]" /> Preview public profile
                  </button>

                  <div className="rounded-3xl border border-[#303030] bg-[#1D1D1D] p-5 flex items-center gap-4">
                    <div className="w-28 h-28 shrink-0 rounded-full bg-[#292929] border-2 border-[#FFC629] overflow-hidden flex items-center justify-center text-3xl font-bold text-[#F7F5EF]">
                      {orderedManagedPhotos[0]?.previewUrl ? <img src={orderedManagedPhotos[0].previewUrl} alt="Your primary profile" className="w-full h-full object-cover" /> : String(marriageProfile?.fullName || user?.user_metadata?.full_name || user?.email || 'K').split(/\s+/).map((part: string) => part[0]).join('').slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-serif text-2xl font-bold leading-tight text-[#F7F5EF] break-words">{marriageProfile?.fullName || user?.user_metadata?.full_name || 'Your profile'}{marriageProfile?.age ? `, ${marriageProfile.age}` : ''}</h3>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#FFC629]">
                          <span className="w-2 h-2 rounded-full bg-[#FFC629]" /> {isSelfieVerified ? 'Verified member' : 'KINN member'}
                        </span>
                        {marriageProfile?.campusName && <span className="text-xs text-[#B7B4AC]">{marriageProfile.campusName}</span>}
                      </div>
                      {(marriageProfile?.city || marriageProfile?.district) && <p className="mt-1 text-xs text-[#B7B4AC]">{[marriageProfile.city, marriageProfile.district].filter(Boolean).join(', ')}</p>}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#353535] bg-[#1D1D1D] p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div><h3 className="text-sm font-bold text-[#F7F5EF]">Profile strength</h3><p className="mt-1 text-[11px] text-[#B7B4AC]">A complete profile helps people connect with you</p></div>
                      <span className="font-serif text-3xl font-bold text-[#FFC629]">{profileCompletionPercent}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#303030] overflow-hidden"><div className="h-full rounded-full bg-[#FFC629] transition-all" style={{ width: `${profileCompletionPercent}%` }} /></div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                      {profileCompletionItems.map((item) => <div key={item.label} className="flex gap-2 items-center text-[11px] min-w-0"><span className={item.complete ? 'text-[#FFC629]' : 'text-[#8B949E]'}>{item.complete ? '✓' : '○'}</span><span className={item.complete ? 'text-[#F7F5EF]' : 'text-[#B7B4AC]'}>{item.label}</span></div>)}
                    </div>
                    <button type="button" onClick={() => setProfileSection('edit')} className="w-full rounded-xl border border-[#FFC629]/40 py-3 text-xs font-semibold text-[#FFC629] hover:bg-[#FFC629]/10">Complete your profile</button>
                  </div>

                  <ProfilePrompts token={token} language={currentLang} />

                  <div className="grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => { setProfileSection('media'); void refreshManagedPhotos(); }} className="rounded-2xl border border-[#353535] bg-[#1D1D1D] p-4 text-left hover:border-[#FFC629]/50">
                      <Camera className="w-5 h-5 text-[#FFC629] mb-3"/><span className="block text-sm font-bold text-[#F7F5EF]">Photos</span><span className="block text-[11px] text-[#B7B4AC] mt-1">{managedPhotos.length || orderedManagedPhotos.length} of 6 photos · manage and reorder</span>
                    </button>
                    <button type="button" onClick={() => setProfileSection('discovery')} className="rounded-2xl border border-[#353535] bg-[#1D1D1D] p-4 text-left hover:border-[#FFC629]/50">
                      <EyeOff className="w-5 h-5 text-[#FFC629] mb-3"/><span className="block text-sm font-bold text-[#F7F5EF]">Discovery controls</span><span className="block text-[11px] text-[#B7B4AC] mt-1">Availability, pause and passport</span>
                    </button>
                    <button type="button" onClick={() => setProfileSection('privacy')} className="rounded-2xl border border-[#353535] bg-[#1D1D1D] p-4 text-left hover:border-[#FFC629]/50">
                      <Shield className="w-5 h-5 text-[#FFC629] mb-3"/><span className="block text-sm font-bold text-[#F7F5EF]">Privacy & safety</span><span className="block text-[11px] text-[#B7B4AC] mt-1">Incognito, hidden and blocked people</span>
                    </button>
                    <button type="button" onClick={() => setProfileSection('verification')} className="rounded-2xl border border-[#353535] bg-[#1D1D1D] p-4 text-left hover:border-[#FFC629]/50">
                      <ShieldCheck className="w-5 h-5 text-[#FFC629] mb-3"/><span className="block text-sm font-bold text-[#F7F5EF]">Get verified</span><span className="block text-[11px] text-[#B7B4AC] mt-1">Build trust on KINN</span>
                    </button>
                  </div>

                  <button type="button" onClick={() => setProfileSection('settings')} className="w-full rounded-2xl border border-[#353535] bg-[#1D1D1D] p-4 flex items-center justify-between text-left hover:border-[#FFC629]/50">
                    <span><span className="block text-sm font-bold text-[#F7F5EF]">All settings</span><span className="block text-[11px] text-[#B7B4AC] mt-1">Language, read receipts, account and more</span></span><span className="text-[#FFC629] text-xl">›</span>
                  </button>
                </section>
              )}
              {profileSection === 'media' && (
                <section className="flex flex-col gap-3">
                  <p className="text-xs text-[#B7B4AC]">Manage the photos and videos people may see on your dating profile.</p>
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#101010] p-1 border border-[#30363D]">
                    <button type="button" onClick={() => setProfileMediaTab('photos')} className={`rounded-lg py-2 text-xs font-bold transition-colors ${profileMediaTab === 'photos' ? 'bg-[#E94057] text-white' : 'text-[#B7B4AC]'}`}>Photos</button>
                    <button type="button" onClick={() => setProfileMediaTab('videos')} className={`rounded-lg py-2 text-xs font-bold transition-colors ${profileMediaTab === 'videos' ? 'bg-[#E94057] text-white' : 'text-[#B7B4AC]'}`}>Videos</button>
                  </div>
                  {profileMediaTab === 'photos' ? (
                    <>
                      <input ref={profilePhotoInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => void handleProfilePhotoUpload(event.target.files?.[0])} />
                      <button type="button" onClick={() => profilePhotoInputRef.current?.click()} disabled={photoUploadBusy || managedPhotos.length >= 6} className="w-full rounded-xl bg-[#E94057] text-white py-3 text-sm font-bold disabled:opacity-50">{photoUploadBusy ? 'Uploading…' : 'Add a photo'}</button>
                      {managedPhotosLoading && <p className="text-xs text-[#B7B4AC]">Loading your photos…</p>}
                      {managedPhotosError && <p role="alert" className="text-xs text-[#FF6B6B]">{managedPhotosError}</p>}
                      <div className="grid grid-cols-2 gap-3">
                        {orderedManagedPhotos.map((photo: any, index: number) => <div key={photo.id} className="rounded-xl overflow-hidden border border-[#30363D] bg-[#161B22]">
                          {photo.previewUrl ? <img src={photo.previewUrl} alt={`Your profile photo ${index + 1}`} className="w-full aspect-[3/4] object-cover" /> : <div className="aspect-[3/4] flex items-center justify-center text-xs text-[#B7B4AC]">Preview unavailable</div>}
                          <div className="p-2 flex flex-col gap-2">
                            <span className="text-[11px] text-[#B7B4AC]">{photo.isPrimary ? 'Primary photo' : `Photo ${index + 1}`}</span>
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <button type="button" aria-label={t('profile.movePhotoUp')} title={t('profile.movePhotoUp')} disabled={photoOrderBusy || index === 0} onClick={() => void handleMoveProfilePhoto(photo.id, -1)} className="rounded-lg border border-[#30363D] px-2 py-1 text-xs disabled:opacity-30">↑</button>
                                <button type="button" aria-label={t('profile.movePhotoDown')} title={t('profile.movePhotoDown')} disabled={photoOrderBusy || index === orderedManagedPhotos.length - 1} onClick={() => void handleMoveProfilePhoto(photo.id, 1)} className="rounded-lg border border-[#30363D] px-2 py-1 text-xs disabled:opacity-30">↓</button>
                              </div>
                              <div className="flex items-center gap-2">
                                {!photo.isPrimary && <button type="button" disabled={photoOrderBusy} onClick={() => void handleSetPrimaryProfilePhoto(photo.id)} className="text-xs font-semibold text-[#E94057] disabled:opacity-50">Make primary</button>}
                                <button type="button" onClick={() => void handleDeleteProfilePhoto(photo.id)} className="text-xs font-semibold text-[#FF6B6B]">Delete</button>
                              </div>
                            </div>
                          </div>
                        </div>)}
                      </div>
                      {!managedPhotosLoading && managedPhotos.length === 0 && <p className="text-center text-sm text-[#B7B4AC] py-8">No photos uploaded yet.</p>}
                      <p className="text-[11px] text-[#8B949E]">Add up to six JPEG photos (2 MB maximum each). Keep at least two photos on your profile; one will be your primary photo.</p>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-[#FFC629]/35 bg-[#1D1D1D] p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0"><h3 className="text-sm font-bold text-[#F7F5EF]">Profile videos</h3><p className="text-[11px] text-[#B7B4AC]">Up to six short clips on your profile.</p></div>
                        <input ref={profileVideoInputRef} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" onChange={(event) => void handleProfileVideoUpload(event.target.files?.[0])} />
                        <button type="button" onClick={() => profileVideoInputRef.current?.click()} disabled={videoUploadBusy || managedVideos.length >= 6} className="rounded-xl bg-[#E94057] text-white px-4 py-2 text-xs font-bold disabled:opacity-50">{videoUploadBusy ? 'Uploading…' : 'Add video'}</button>
                      </div>
                      {managedVideosError && <p role="alert" className="text-xs text-[#FF6B6B]">{managedVideosError}</p>}
                      {managedVideosLoading && <p className="text-xs text-[#B7B4AC]">Loading your videos…</p>}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {managedVideos.map((video: any) => <div key={video.id} className="rounded-xl overflow-hidden border border-[#30363D] bg-[#101010]">
                          {video.url ? <video src={video.url} controls playsInline preload="metadata" className="w-full aspect-video bg-black" onError={(event) => { const element = event.currentTarget; if (element.dataset.urlRefreshAttempted === "true") return; element.dataset.urlRefreshAttempted = "true"; void refreshProfileVideoUrl(video.id); }} /> : <div className="aspect-video flex items-center justify-center text-xs text-[#B7B4AC]">Video preview unavailable</div>}
                          <div className="p-2 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-[#B7B4AC]">{(Number(video.fileSizeBytes || 0) / (1024 * 1024)).toFixed(1)} MB</span>
                            <button type="button" onClick={() => void handleDeleteProfileVideo(video.id)} className="text-xs font-semibold text-[#FF6B6B]">Delete</button>
                          </div>
                        </div>)}
                      </div>
                      {!managedVideosLoading && managedVideos.length === 0 && <p className="text-center text-sm text-[#B7B4AC] py-5">No videos uploaded yet.</p>}
                      <p className="text-[11px] leading-5 text-[#8B949E]">MP4, MOV or WebM · 30 seconds · 6 MB maximum per video.</p>
                    </div>
                  )}
                </section>
              )}
              {profileSection === 'preview' && (
                <section className="flex flex-col gap-3">
                  <div className="rounded-2xl overflow-hidden border border-[#30363D] bg-[#161B22]">
                    {orderedManagedPhotos[0]?.previewUrl ? <img src={orderedManagedPhotos[0].previewUrl} alt="Public profile primary photo" className="w-full max-h-[420px] object-cover" /> : <div className="aspect-[4/3] flex items-center justify-center text-sm text-[#8B949E]">Add a profile photo to complete your preview</div>}
                    <div className="p-4 flex flex-col gap-2">
                      <h3 className="text-xl font-bold">{marriageProfile?.fullName || 'Your name'}{marriageProfile?.age ? `, ${marriageProfile.age}` : ''}</h3>
                      {(marriageProfile?.city || marriageProfile?.district) && <p className="text-xs text-[#B7B4AC]">{[marriageProfile.city, marriageProfile.district].filter(Boolean).join(', ')}</p>}
                      {marriageProfile?.bio && <p className="text-sm whitespace-pre-wrap">{marriageProfile.bio}</p>}
                      {Array.isArray(marriageProfile?.tags) && marriageProfile.tags.length > 0 && <div className="flex flex-wrap gap-2">{marriageProfile.tags.map((tag: string) => <span key={tag} className="rounded-full bg-[#30363D] px-3 py-1 text-xs">{tag}</span>)}</div>}
                      <div className="text-[11px] text-[#B7B4AC]">This preview shows profile information currently available to KINN. Discovery eligibility and privacy settings still apply.</div>
                    </div>
                  </div>
                  {orderedManagedPhotos.length > 1 && (
                    <div className="grid grid-cols-2 gap-2">
                      {orderedManagedPhotos.slice(1).map((photo: any, index: number) => photo.previewUrl ? (
                        <div key={photo.id} className="relative overflow-hidden rounded-xl">
                          <img src={photo.previewUrl} alt={`Locked profile photo ${index + 2}`} className="w-full aspect-[3/4] object-cover blur-md scale-105" />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/35 p-3 text-center text-xs font-semibold text-white">Unlocked after a mutual match</div>
                        </div>
                      ) : null)}
                    </div>
                  )}
                  <button type="button" onClick={() => setProfileSection('edit')} className="rounded-xl border border-[#30363D] py-3 text-sm font-semibold">Edit profile</button>
                </section>
              )}
              {profileSection === 'settings' && (
                <section className="flex flex-col gap-3">
                  <p className="text-xs text-[#B7B4AC]">Manage your KINN experience. Your profile, privacy and account controls are organised here.</p>
                  {[
                    { key: 'edit', title: 'Personal information', detail: 'Name, birthday, bio, interests and lifestyle', icon: User },
                    { key: 'media', title: 'Photos & videos', detail: 'Upload, reorder and remove profile media', icon: Camera },
                    { key: 'discovery', title: 'Discovery controls', detail: 'Snooze, availability and travel passport', icon: EyeOff },
                    { key: 'privacy', title: 'Privacy & safety', detail: 'Incognito, hidden people and blocked contacts', icon: Shield },
                    { key: 'preferences', title: 'App preferences', detail: 'Language and app experience', icon: Globe },
                    { key: 'verification', title: 'Verification', detail: 'Identity and selfie verification', icon: ShieldCheck },
                    { key: 'membership', title: 'Membership', detail: 'Marriage Room and premium access', icon: Star },
                    { key: 'account', title: 'Account & security', detail: 'Sign out and account access', icon: Lock },
                  ].map((item) => <button key={item.key} type="button" onClick={() => { setProfileSection(item.key as any); if (item.key === 'media') void refreshManagedPhotos(); }} className="w-full rounded-2xl border border-[#30363D] bg-[#161B22] p-4 flex items-center gap-3 text-left hover:border-[#E94057]/60 transition-colors">
                    <span className="w-10 h-10 rounded-xl bg-[#E94057]/10 flex items-center justify-center shrink-0"><item.icon className="w-5 h-5 text-[#E94057]"/></span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-[#F7F5EF]">{item.title}</span><span className="mt-1 block text-[11px] text-[#B7B4AC]">{item.detail}</span></span><span className="text-[#8B949E] text-lg">›</span>
                  </button>)}
                </section>
              )}
              {profileSection === 'edit' && <section className="flex flex-col gap-3">
                <a href="/onboarding/personal?edit=1" className="rounded-xl border border-[#30363D] p-3 text-sm font-semibold">Edit personal details</a>
                                              {/* Tags Section */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#F7F5EF]">{t('profile.tagsTitle')}</span>
                  <span className="text-xs text-[#B7B4AC]">{selectedTags.length}/5</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ALL_TAGS.map((tag) => {
                    const isSelected = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-[#101010] border-[#353535] text-[#B7B4AC] hover:text-[#F7F5EF]'
                        }`}
                      >
                        {t(`tags.${tag}`, { defaultValue: tag })}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bio Section */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#F7F5EF]">{t('profile.bioTitle')}</span>
                  <span className="text-xs text-[#B7B4AC]">{bioText.length}/140</span>
                </div>
                <textarea
                  value={bioText}
                  onChange={(e) => {
                    setBioText(e.target.value);
                    setExtrasError(null);
                    setExtrasSuccess(false);
                  }}
                  placeholder={t('profile.bioPlaceholder')}
                  maxLength={140}
                  rows={3}
                  className="w-full bg-[#101010] border border-[#353535] rounded-xl p-3 text-xs text-[#F7F5EF] placeholder-[#8B949E] resize-none focus:outline-none focus:border-[#2563EB]"
                />

                {extrasError && (
                  <p className="text-xs text-[#FF6B6B]">{extrasError}</p>
                )}

                {extrasSuccess && (
                  <p className="text-xs text-[#3FB950]">{t('profile.saved')}</p>
                )}

                <div className="flex items-center gap-2 mt-1">
                  <button
                    type="button"
                    onClick={handleSaveExtras}
                    disabled={isSavingExtras}
                    className="flex-1 py-2 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {t('common.save')}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearExtras}
                    disabled={isSavingExtras}
                    className="py-2 px-4 bg-[#101010] border border-[#353535] text-[#B7B4AC] hover:text-[#F7F5EF] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {t('profile.clearExtras')}
                  </button>
                </div>
              </div>

              {/* Voice Intro Section */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#F7F5EF]">{t('profile.voiceIntroTitle')}</span>
                  <span className="text-xs text-[#B7B4AC]">{t('profile.voiceLimit')}</span>
                </div>

                {voiceIntroPath ? (
                  <div className="flex items-center gap-2 mt-1">
                    <button
                      type="button"
                      onClick={toggleProfileVoicePlay}
                      disabled={isSavingVoice}
                      className="flex-1 flex items-center justify-center gap-2 py-2 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {isPlayingVoice ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                      <span>{isPlayingVoice ? t('profile.pauseVoice') : t('profile.playVoice')}</span>
                    </button>
                    <span className="bg-[#101010] border border-[#353535] px-3 py-2 rounded-xl text-xs font-semibold text-[#FFC629]">
                      {t('profile.voiceDuration', {
                        seconds: Math.max(1, Math.round((voiceIntroDurationMs || 5000) / 1000)),
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={handleDeleteVoice}
                      disabled={isSavingVoice}
                      className="p-2 bg-[#101010] border border-[#FF6B6B]/40 hover:bg-[#FF6B6B]/10 text-[#FF6B6B] rounded-xl transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 mt-1">
                    {isRecording ? (
                      <div className="flex items-center justify-between bg-[#101010] border border-[#FF6B6B]/40 rounded-xl p-3">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#FF6B6B] animate-pulse" />
                          <span className="text-xs font-medium text-[#F7F5EF]">{recordSeconds}s / 30s</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleStopRecording}
                          disabled={isSavingVoice}
                          className="flex items-center gap-1.5 py-1.5 px-3 bg-[#FF6B6B] hover:bg-[#FF5252] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>{t('profile.stopRecording')}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        disabled={isSavingVoice}
                        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#101010] hover:bg-[#161B22] border border-[#353535] text-[#F7F5EF] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Mic className="w-4 h-4" />
                        <span>{t('profile.recordVoice')}</span>
                      </button>
                    )}
                  </div>
                )}

                {voiceError && (
                  <p className="text-xs text-[#FF6B6B]">{voiceError}</p>
                )}
              </div>


              </section>}
              {profileSection === 'discovery' && <section className="flex flex-col gap-3">
                {privacyError && <p role="alert" className="text-xs text-[#FF6B6B]">{privacyError}</p>}
                              {/* Free Tonight Toggle */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex items-center justify-between">
                <span className="text-sm font-semibold text-[#F7F5EF]">{t('deck.freeTonight')}</span>
                <button
                  type="button"
                  onClick={handleToggleFreeTonight}
                  disabled={privacyBusy}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                    isFreeTonight ? 'bg-[#3FB950]' : 'bg-[#353535]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      isFreeTonight ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Free weekend travel passport */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#F7F5EF]">{t('passport.title')}</span>
                  {passportCity && (
                    <span className="text-[11px] font-bold text-[#38BDF8]">
                      {t('passport.activeIn', { city: passportCity })}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    type="text"
                    value={passportDestination}
                    onChange={(event) => setPassportDestination(event.target.value)}
                    placeholder={t('passport.destinationPlaceholder')}
                    maxLength={100}
                    className="w-full rounded-xl border border-[#353535] bg-[#161B22] px-3 py-2.5 text-xs text-[#F7F5EF] outline-none"
                  />
                  <button
                    type="button"
                    disabled={!passportDestination.trim()}
                    onClick={() => void handleActivatePassport(passportDestination.trim())}
                    className="w-full rounded-xl bg-[#FFC629] px-3 py-2.5 text-xs font-bold text-[#101010] disabled:opacity-40"
                  >
                    {t('passport.activate')}
                  </button>
                </div>
              </div>


              </section>}
              {profileSection === 'privacy' && <section className="flex flex-col gap-3">
                              {/* Incognito Mode & PWA Install */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <EyeOff className="w-4 h-4 text-[#FFC629]" />
                  <span className="text-sm font-semibold text-[#F7F5EF]">{t('trust.incognito')}</span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleIncognito}
                  disabled={privacyBusy}
                  className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                    isIncognito ? 'bg-[#2563EB]' : 'bg-[#353535]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      isIncognito ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Hide Friends & Block Contacts */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#FFC629]" />
                  <span className="text-sm font-semibold text-[#F7F5EF]">{t('contacts.title')}</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={blockPhoneInput}
                    onChange={(e) => setBlockPhoneInput(e.target.value)}
                    placeholder={t('contacts.placeholder')}
                    className="flex-1 bg-[#161B22] border border-[#353535] focus:border-[#FFC629] rounded-xl px-3 py-2 text-xs text-[#F7F5EF] placeholder-[#6F6B63] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleBlockPhone}
                    disabled={blockingPhone || !blockPhoneInput.trim()}
                    className="px-3.5 py-2 rounded-xl bg-[#FFC629] text-[#101010] text-xs font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {t('contacts.block')}
                  </button>
                </div>
                {typeof navigator !== 'undefined' && 'contacts' in navigator && typeof window !== 'undefined' && 'ContactsManager' in window && (
                  <button
                    type="button"
                    onClick={handlePickContactsWeb}
                    disabled={blockingPhone}
                    className="w-full py-2 rounded-xl bg-[#2563EB]/20 border border-[#2563EB]/40 text-[#38BDF8] text-xs font-bold cursor-pointer"
                  >
                    📖 {t('contacts.importButton')}
                  </button>
                )}
                <div className="flex flex-col gap-1.5">
                  <textarea
                    rows={2}
                    value={bulkPasteText}
                    onChange={(e) => setBulkPasteText(e.target.value)}
                    placeholder={t('contacts.bulkPastePlaceholder')}
                    className="w-full bg-[#161B22] border border-[#353535] focus:border-[#FFC629] rounded-xl px-3 py-2 text-xs text-[#F7F5EF] placeholder-[#6F6B63] outline-none resize-none"
                  />
                  {bulkPasteText.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={handleBulkBlockPaste}
                      disabled={blockingPhone}
                      className="self-end px-3 py-1.5 rounded-xl bg-[#FFC629] text-[#101010] text-[11px] font-bold cursor-pointer"
                    >
                      {t('contacts.blockSelected')}
                    </button>
                  )}
                </div>
                {blockedContacts.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    {blockedContacts.map((c) => (
                      <div key={c.id} className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#161B22] border border-[#353535]">
                        <span className="text-xs text-[#F7F5EF] font-mono">{c.blockedPhone}</span>
                        <button
                          type="button"
                          onClick={() => handleUnblockPhone(c.id)}
                          className="text-[11px] font-semibold text-[#FF6B6B] hover:underline cursor-pointer"
                        >
                          {t('contacts.unblock')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>




                              {/* Read Receipts Setting Row */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <CheckCheck className="w-5 h-5 text-[#B7B4AC]" />
                  <span className="text-sm font-medium text-[#F7F5EF]">{t('profile.readReceipts')}</span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleReadReceipts}
                  disabled={privacyBusy}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    readReceiptsEnabled ? 'bg-[#2563EB]' : 'bg-[#353535]'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      readReceiptsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Hide from People Setting Row */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <EyeOff className="w-5 h-5 text-[#B7B4AC]" />
                  <span className="text-sm font-medium text-[#F7F5EF]">{t('profile.hideFromPeople')}</span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleHideFromPeople}
                  disabled={privacyBusy}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors ${
                    hideFromPeople ? 'bg-[#2563EB]' : 'bg-[#353535]'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      hideFromPeople ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

                <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">Snooze discovery</span><span className="text-[10px] text-[#B7B4AC]">{discoverySnoozedUntil ? `Until ${new Date(discoverySnoozedUntil).toLocaleString()}` : 'Currently visible'}</span></div>
                  <p className="text-[11px] text-[#B7B4AC]">Temporarily stop appearing to new people. Existing matches and chats stay available.</p>
                  <div className="flex flex-wrap gap-2">
                    {[{ hours: 24, label: '24 hours' }, { hours: 72, label: '3 days' }, { hours: 168, label: '7 days' }].map((option) => <button key={option.hours} type="button" disabled={privacyBusy} onClick={() => void handleDiscoverySnooze(option.hours)} className="rounded-full border border-[#30363D] px-3 py-1.5 text-xs font-semibold disabled:opacity-50">{option.label}</button>)}
                    {discoverySnoozedUntil && <button type="button" disabled={privacyBusy} onClick={() => void handleDiscoverySnooze(null)} className="rounded-full bg-[#E94057] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Resume discovery</button>}
                  </div>
                </div>
                <div className="rounded-xl border border-[#30363D] bg-[#161B22] p-3 flex flex-col gap-2"><span className="text-sm font-semibold">Hidden people</span><p className="text-[11px] text-[#B7B4AC]">People you hide won't appear in your discovery feed.</p>
                  {hiddenPeople.length === 0 ? <span className="text-xs text-[#8B949E]">You haven't hidden anyone.</span> : hiddenPeople.map((person) => <div key={person.userId} className="flex items-center justify-between gap-2"><span className="text-xs truncate">{person.fullName || 'KINN member'}</span><button type="button" disabled={privacyBusy} onClick={() => void handleUnhidePerson(person.userId)} className="text-xs font-semibold text-[#E94057]">Unhide</button></div>)}
                </div>
                {privacyError && <p role="alert" className="text-xs text-[#FF6B6B]">{privacyError}</p>}
              </section>}
              {profileSection === 'preferences' && <section className="flex flex-col gap-3">
                {privacyError && <p role="alert" className="text-xs text-[#FF6B6B]">{privacyError}</p>}
                              {/* Language Setting Row */}
              <div className="p-4 bg-[#1D1D1D] border border-[#353535] rounded-2xl flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Globe className="w-5 h-5 text-[#B7B4AC]" />
                  <span className="text-sm font-medium text-[#F7F5EF]">{t('profile.language')}</span>
                </div>
                <div className="flex items-center bg-[#101010] border border-[#353535] rounded-full p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => handleLanguageSelect('en')}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      currentLang === 'en'
                        ? 'bg-[#2563EB] text-[#F7F5EF]'
                        : 'text-[#8B949E] hover:text-[#F7F5EF]'
                    }`}
                  >
                    {t('profile.languageEn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLanguageSelect('rw')}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      currentLang === 'rw'
                        ? 'bg-[#2563EB] text-[#F7F5EF]'
                        : 'text-[#8B949E] hover:text-[#F7F5EF]'
                    }`}
                  >
                    {t('profile.languageRw')}
                  </button>
                </div>
              </div>


                <button type="button" onClick={handleInstallPwa} className="w-full py-2.5 px-4 rounded-2xl bg-[#161B22] border border-[#2563EB]/40 text-xs font-bold text-[#38BDF8]">📲 {t('pwa.install')}</button>
              </section>}

            {profileSection === 'verification' && (
              <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between"><span className="text-sm font-bold">Selfie verification</span><span className={isSelfieVerified ? 'text-xs font-bold text-[#3FB950]' : marriageProfile?.selfieStatus === 'pending' ? 'text-xs font-bold text-[#FFC629]' : 'text-xs font-bold text-[#B7B4AC]'}>{isSelfieVerified ? 'Verified' : marriageProfile?.selfieStatus === 'pending' ? 'Under review' : marriageProfile?.selfieStatus === 'rejected' ? 'Needs resubmission' : 'Not submitted'}</span></div>
                <p className="text-xs text-[#B7B4AC]">{marriageProfile?.selfieStatus === 'pending' ? 'Your selfie has been submitted. You can continue using KINN while the review is pending.' : 'A private selfie helps protect the community and confirm that profiles represent real people.'}</p>
                {!isSelfieVerified && marriageProfile?.selfieStatus !== 'pending' && <button type="button" onClick={() => { setSelfieModalOpen(true); void openSelfieCamera(); }} className="w-full rounded-xl bg-[#38BDF8] text-[#101010] py-3 text-sm font-bold">Open camera and submit selfie</button>}
              </section>
            )}
            {profileSection === 'membership' && (
              <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-4 flex flex-col gap-3">
                <div><h3 className="text-sm font-bold">Marriage Room</h3><p className="text-xs text-[#B7B4AC] mt-1">{marriageProfile?.marriageRoomUntil && new Date(marriageProfile.marriageRoomUntil).getTime() > Date.now() ? `Access active until ${new Date(marriageProfile.marriageRoomUntil).toLocaleDateString()}` : 'No active Marriage Room access is recorded on your profile.'}</p></div>
                <p className="text-xs text-[#B7B4AC]">Manage access and view currently available options in Marriage Room. Payment history and cancellation controls will appear here when the payment backend exposes them.</p>
                <button type="button" onClick={() => setActiveTab('serious')} className="w-full rounded-xl bg-[#FFC629] text-[#101010] py-3 text-sm font-bold">Open Marriage Room</button>
              </section>
            )}
            {profileSection === 'account' && (
              <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-3 flex flex-col gap-3">
                <p className="text-xs text-[#B7B4AC]">Manage access to your KINN account on this device.</p>
                <div className="rounded-xl border border-[#30363D] p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F7F5EF]">{marriageProfile?.profilePaused ? t('profile.resumeProfile') : t('profile.pauseProfile')}</p>
                      <p className="text-[11px] text-[#B7B4AC]">Pausing hides your profile from discovery. Your account and existing conversations remain available.</p>
                    </div>
                    <button type="button" disabled={accountActionBusy} onClick={() => void handleToggleProfilePause()} className="shrink-0 rounded-full bg-[#30363D] px-3 py-2 text-xs font-semibold disabled:opacity-50">
                      {accountActionBusy ? 'Saving…' : marriageProfile?.profilePaused ? t('profile.resumeProfile') : t('profile.pauseProfile')}
                    </button>
                  </div>
                  {accountActionError && <p role="alert" className="text-xs text-[#FF6B6B]">{accountActionError}</p>}
                </div>
                
                            <button
                              onClick={handleSignOut}
                              className="w-full py-3.5 px-4 bg-[#E5534B]/15 border border-[#FF6B6B] rounded-full text-xs font-bold text-[#FF6B6B] flex items-center justify-center gap-2 hover:bg-[#E5534B]/25 transition-colors cursor-pointer mb-2"
                            >
                              <LogOut className="w-4 h-4" />
                              <span>{t('profile.signOut')}</span>
                            </button>
              </section>
            )}

          </div>
          </div>
        )}

      {/* Five primary destinations */}
      <nav aria-label="Main navigation" className="h-16 px-2 bg-[#101010] border-t border-[#353535] grid grid-cols-5 items-center z-20 shrink-0">
        <button
          type="button"
          onClick={() => { setActiveTab('discover'); setDiscoverSegment('swipe'); }}
          aria-current={activeTab === 'discover' ? 'page' : undefined}
          className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-[10px] font-semibold transition-all cursor-pointer ${activeTab === 'discover' ? 'bg-[#FFC629] text-[#101010]' : 'text-[#B7B4AC] hover:bg-[#292929]'}`}
        >
          <Flame className="w-5 h-5" />
          <span>Discover</span>
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('social'); setDiscoverSegment('forYou'); setSocialSegment('feed'); }}
          aria-current={activeTab === 'social' ? 'page' : undefined}
          className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-[10px] font-semibold transition-all cursor-pointer ${activeTab === 'social' ? 'bg-[#FFC629] text-[#101010]' : 'text-[#B7B4AC] hover:bg-[#292929]'}`}
        >
          <Users className="w-5 h-5" />
          <span>Social</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('admirers')}
          aria-current={activeTab === 'admirers' ? 'page' : undefined}
          className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-[10px] font-semibold transition-all cursor-pointer ${activeTab === 'admirers' ? 'bg-[#FFC629] text-[#101010]' : 'text-[#B7B4AC] hover:bg-[#292929]'}`}
        >
          <Heart className="w-5 h-5" />
          <span>Likes</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('matches')}
          aria-current={activeTab === 'matches' ? 'page' : undefined}
          className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-[10px] font-semibold transition-all cursor-pointer ${activeTab === 'matches' ? 'bg-[#FFC629] text-[#101010]' : 'text-[#B7B4AC] hover:bg-[#292929]'}`}
        >
          <MessageCircle className="w-5 h-5" />
          <span>Chats</span>
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('profile'); setProfileSection('overview'); }}
          aria-current={activeTab === 'profile' ? 'page' : undefined}
          className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-[10px] font-semibold transition-all cursor-pointer ${activeTab === 'profile' ? 'bg-[#FFC629] text-[#101010]' : 'text-[#B7B4AC] hover:bg-[#292929]'}`}
        >
          <User className="w-5 h-5" />
          <span>Profile</span>
        </button>
      </nav>

      {webFiltersOpen && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl border border-[#353535] bg-[#161B22] p-5 flex flex-col gap-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between"><h3 className="font-serif text-xl font-bold text-[#F7F5EF]">Discovery filters</h3><button type="button" onClick={() => setWebFiltersOpen(false)} aria-label="Close filters"><X className="w-5 h-5"/></button></div>
            <div><p className="mb-2 text-[10px] font-bold tracking-widest text-[#8B949E]">SPOKEN LANGUAGE</p><div className="flex flex-wrap gap-2">{[['','Any'],['Kinyarwanda','Kinyarwanda'],['English','English'],['French','French'],['Swahili','Swahili']].map(([value,label]) => <button key={value || 'any-language'} type="button" onClick={() => setWebLanguageFilter(value)} className={`rounded-full px-3 py-2 text-xs font-semibold ${webLanguageFilter === value ? 'bg-[#FFC629] text-[#101010]' : 'bg-[#252B35] text-[#F7F5EF]'}`}>{label}</button>)}</div></div>
            <div><p className="mb-2 text-[10px] font-bold tracking-widest text-[#8B949E]">SHARED INTEREST</p><div className="flex flex-wrap gap-2">{ALL_TAGS.map((value) => <button key={value} type="button" onClick={() => setWebInterestFilter(webInterestFilter === value ? '' : value)} className={`rounded-full px-3 py-2 text-xs font-semibold ${webInterestFilter === value ? 'bg-[#FFC629] text-[#101010]' : 'bg-[#252B35] text-[#F7F5EF]'}`}>{value}</button>)}</div></div>
            <div className="flex gap-2"><button type="button" onClick={() => { setWebLanguageFilter(''); setWebInterestFilter(''); }} className="flex-1 rounded-xl border border-[#353535] py-3 text-xs font-bold">Reset</button><button type="button" onClick={() => setWebFiltersOpen(false)} className="flex-1 rounded-xl bg-[#FFC629] py-3 text-xs font-bold text-[#101010]">Show matches</button></div>
          </div>
        </div>
      )}

      {/* NOTIFICATION BELL MODAL (🔔) */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col gap-3 shadow-2xl max-h-[75vh]">
            <div className="flex items-center justify-between pb-2 border-b border-[#353535]">
              <span className="font-serif text-base font-bold text-[#F7F5EF]">{t('activity.title')}</span>
              <button type="button" onClick={() => setNotifOpen(false)} className="text-[#8B949E] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#353535]">
              {admirers.length === 0 && photoCompliments.length === 0 && searchCount === 0 ? (
                <p className="py-8 text-center text-xs text-[#8B949E]">{t('admirers.noAdmirers')}</p>
              ) : (
                <>
                  {searchCount > 0 && (
                    <button
                      type="button"
                      onClick={() => { setNotifOpen(false); setActiveTab('admirers'); }}
                      className="w-full py-2.5 text-left text-xs text-[#F7F5EF] hover:text-[#FFC629] cursor-pointer"
                    >
                      🔎 {t('search.badge', { count: searchCount })}
                    </button>
                  )}
                  {photoCompliments.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setNotifOpen(false); setActiveTab('admirers'); }}
                      className="w-full py-2.5 text-left text-xs text-[#F7F5EF] hover:text-[#FFC629] cursor-pointer"
                    >
                      {c.giftType === 'coffee' ? '☕' : '💬'} <span className="font-bold">{c.senderFirstName || 'Someone'}</span>: {c.commentText}
                    </button>
                  ))}
                  {admirers.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => { setNotifOpen(false); setActiveTab('admirers'); }}
                      className="w-full py-2.5 text-left text-xs text-[#F7F5EF] hover:text-[#FFC629] cursor-pointer"
                    >
                      ❤️ <span className="font-bold">{a.fullName || a.displayName || 'Someone'}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MAIN APP MASTER DRAWER (☰) */}
      {mainMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col gap-2.5 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#353535]">
              <span className="font-serif text-base font-bold text-[#F7F5EF]">kinn</span>
              <button type="button" onClick={() => setMainMenuOpen(false)} className="text-[#8B949E] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setRushModalOpen(true); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <Flame className="w-4 h-4 text-[#FF6B6B]" />
              <span>{t('rush.title')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setActiveTab('social'); setSocialSegment('trending'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <Trophy className="w-4 h-4 text-[#FFC629]" />
              <span>{t('leaderboard.title')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setActiveTab('serious'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <span>💍</span>
              <span>{t('marriage.title')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setActiveTab('profile'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <User className="w-4 h-4 text-[#38BDF8]" />
              <span>{t('profile.myProfile')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setActiveTab('admirers'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <span>💘</span>
              <span>{t('crush.title')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setActiveTab('profile'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <span>✈️</span>
              <span>{t('passport.title')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setActiveTab('profile'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] flex items-center gap-2.5 cursor-pointer"
            >
              <Shield className="w-4 h-4 text-[#FFC629]" />
              <span>{t('contacts.title')}</span>
            </button>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); setSelfieModalOpen(true); void openSelfieCamera(); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#38BDF8] flex items-center gap-2.5 cursor-pointer"
            >
              <BadgeCheck className="w-4 h-4" />
              <span>{isSelfieVerified ? t('trust.verified') : t('trust.getVerified')}</span>
            </button>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleLanguageSelect('en')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${currentLang === 'en' ? 'bg-[#FFC629] text-[#101010] border-[#FFC629]' : 'bg-[#1D1D1D] text-[#B7B4AC] border-[#353535]'}`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => handleLanguageSelect('rw')}
                className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${currentLang === 'rw' ? 'bg-[#FFC629] text-[#101010] border-[#FFC629]' : 'bg-[#1D1D1D] text-[#B7B4AC] border-[#353535]'}`}
              >
                Kinyarwanda
              </button>
            </div>
            <button
              type="button"
              onClick={() => { setMainMenuOpen(false); handleInstallPwa(); }}
              className="w-full py-2.5 rounded-xl bg-[#2563EB]/20 border border-[#38BDF8]/40 text-xs font-bold text-[#38BDF8] cursor-pointer"
            >
              📲 {t('pwa.install')}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'discover' && deckLoaded && deckProfiles.length === 0 && (
        <div className="fixed inset-0 z-[65] bg-[#080D12] flex flex-col items-center justify-center px-8 text-center">
          <div className="h-16 w-16 rounded-full border border-[#FFC629]/40 bg-[#1D2732] flex items-center justify-center text-[#FFC629] text-2xl">⌕</div>
          <h3 className="mt-5 font-serif text-2xl font-bold text-[#F7F5EF]">No matches found</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-[#8B949E]">Try widening your language or interest filters. New people join KINN regularly.</p>
          <button type="button" onClick={() => { setWebLanguageFilter(''); setWebInterestFilter(''); }} className="mt-5 rounded-full bg-[#FFC629] px-6 py-3 text-xs font-bold text-[#101010]">Clear filters</button>
        </div>
      )}
      {webCallOpen && selectedMatch && <LiveKitCallModal matchId={selectedMatch.id} callType={webCallType} onClose={() => setWebCallOpen(false)} />}

      {/* CHAT HAMBURGER DRAWER (☰) */}
      {chatMenuOpen && selectedMatch && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col gap-3 shadow-2xl">
            <div className="flex items-center justify-between pb-2 border-b border-[#353535]">
              <span className="font-serif text-base font-bold text-[#F7F5EF]">{selectedMatch.otherUserName || selectedMatch.name}</span>
              <button type="button" onClick={() => setChatMenuOpen(false)} className="text-[#8B949E] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => { setChatMenuOpen(false); setActiveTab('serious'); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#FFC629] flex items-center gap-2.5 cursor-pointer"
            >
              <Heart className="w-4 h-4" />
              <span>{t('marriage.title')}</span>
            </button>

            <span className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">{t('chatMenu.dates')}</span>
            <button
              type="button"
              onClick={() => { setChatMenuOpen(false); setDateModalOpen(true); }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#F7F5EF] cursor-pointer"
            >
              📍 {t('dates.title')}
            </button>
            <button
              type="button"
              onClick={() => {
                setChatMenuOpen(false);
                if (liveLocationActive) handleStopLiveLocation();
                else handleShareLiveLocation();
              }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#3FB950] cursor-pointer"
            >
              {liveLocationActive ? `${t('location.sharingActive')} · ${t('location.stopSharing')}` : t('location.shareLive')}
            </button>

            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFC629] pt-1">{t('chatMenu.games')}</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setChatMenuOpen(false); handleSendGamePrompt(); }}
                className="py-2.5 px-3 rounded-xl bg-[#1D1D1D] text-xs font-bold text-[#F7F5EF] cursor-pointer"
              >
                🎲 {t('playground.questionGame')}
              </button>
            </div>

            <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF6B6B] pt-1">{t('chatMenu.safety')}</span>
            <button
              type="button"
              onClick={() => {
                setChatMenuOpen(false);
                const text = t('safety.shareDateText', {
                  name: selectedMatch.otherUserName || selectedMatch.name || '',
                  spot: 'a place we agree on',
                  time: dateTimeText,
                  link: `https://kinn.ink/p/${selectedMatch.otherUserId || selectedMatch.id}`,
                });
                if (navigator.share) {
                  navigator.share({ text }).catch(() => {});
                } else {
                  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
                }
              }}
              className="w-full py-2.5 px-3.5 rounded-xl bg-[#1D1D1D] text-left text-xs font-bold text-[#38BDF8] cursor-pointer"
            >
              {t('safety.shareDateBestie')}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => { setChatMenuOpen(false); handleTriggerSos(); }}
                className="py-2.5 px-3 rounded-xl bg-[#FF6B6B]/20 border border-[#FF6B6B]/40 text-xs font-bold text-[#FF6B6B] cursor-pointer"
              >
                {t('location.sos')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setChatMenuOpen(false);
                  setReportReason('');
                  setReportError('');
                  setReportSuccess(false);
                  setReportingTarget({
                    reportedUserId: selectedMatch.otherUserId || selectedMatch.id,
                    matchId: selectedMatch.id,
                  });
                }}
                className="py-2.5 px-3 rounded-xl bg-[#1D1D1D] text-xs font-bold text-[#B7B4AC] cursor-pointer"
              >
                🚩 {t('chat.report')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE POST MODAL */}
      {isCreatePostModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#161B22] border border-[#353535] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="px-5 py-3 border-b border-[#353535] flex items-center justify-between">
              <span className="font-bold text-sm text-[#F7F5EF]">{t('posts.newPost')}</span>
              <button
                onClick={() => {
                  setIsCreatePostModalOpen(false);
                  setCreatePostError(null);
                }}
                className="p-1 text-[#B7B4AC] hover:text-[#F7F5EF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error banner */}
            {createPostError && (
              <div className="px-5 py-2 bg-red-500/15 border-b border-red-500/30 text-xs font-semibold text-red-400">
                {createPostError}
              </div>
            )}

            {/* Modal Body */}
            <div className="p-5 space-y-4">
              <textarea
                value={createPostText}
                onChange={(e) => setCreatePostText(e.target.value)}
                maxLength={200}
                placeholder={t('posts.textPlaceholder')}
                className="w-full h-28 bg-[#101010] border border-[#353535] rounded-xl p-3 text-sm text-[#F7F5EF] placeholder-[#B7B4AC]/60 focus:outline-none focus:border-[#FFC629]/60 resize-none"
              />

              <div className="flex justify-end text-[11px] text-[#B7B4AC]">
                <span>{createPostText.length}/200</span>
              </div>

              {/* Photo Preview & Upload */}
              <div className="flex items-center gap-3">
                {createPostPhotoPreviews.map((url, idx) => (
                  <div key={idx} className="relative w-20 h-20 rounded-xl overflow-hidden border border-[#353535]">
                    <img src={url} alt="Preview" className="w-full h-full object-cover" />
                    <button
                      onClick={() => handleRemovePhoto(idx)}
                      className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}

                {createPostPhotos.length < 2 && (
                  <label className="w-20 h-20 rounded-xl border border-dashed border-[#353535] hover:border-[#FFC629]/50 flex flex-col items-center justify-center gap-1 cursor-pointer text-[#B7B4AC] hover:text-[#FFC629] transition-colors">
                    <Camera className="w-5 h-5" />
                    <span className="text-[10px] font-semibold">{t('posts.addPhoto')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-[#353535] bg-[#101010] flex justify-end gap-3">
              <button
                onClick={() => {
                  setIsCreatePostModalOpen(false);
                  setCreatePostError(null);
                }}
                className="px-4 py-1.5 text-xs font-semibold text-[#B7B4AC] hover:text-[#F7F5EF] cursor-pointer"
              >
                {t('matches.cancel')}
              </button>
              <button
                onClick={handleCreatePost}
                disabled={!createPostText.trim() || isSubmittingPost}
                className="flex items-center gap-1.5 bg-[#FFC629] text-[#101010] font-bold px-4 py-1.5 rounded-full text-xs hover:bg-[#FFC629]/90 transition-colors disabled:opacity-40 cursor-pointer shadow-md"
              >
                {isSubmittingPost && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{t('posts.publish')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POST COMMENTS MODAL */}
      {postCommentsTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg max-h-[82vh] bg-[#1D1D1D] border border-[#353535] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#353535] flex items-center justify-between">
              <span className="font-bold text-sm text-[#F7F5EF]">{t('posts.comments')}</span>
              <button type="button" onClick={() => setPostCommentsTarget(null)} className="p-1 text-[#B7B4AC] hover:text-[#F7F5EF]" aria-label="Close comments">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {postCommentsLoading ? (
                <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-[#FFC629]" /></div>
              ) : postComments.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#B7B4AC]">{t('posts.noComments')}</p>
              ) : (
                postComments.map((comment) => (
                  <p key={comment.id} className="text-sm text-[#F7F5EF] leading-relaxed">
                    <span className="font-bold text-[#FFC629]">{comment.firstName} </span>{comment.text}
                  </p>
                ))
              )}
            </div>
            <form
              className="p-3 border-t border-[#353535] flex items-center gap-2"
              onSubmit={(event) => { event.preventDefault(); void sendPostComment(); }}
            >
              <input
                value={postCommentDraft}
                onChange={(event) => setPostCommentDraft(event.target.value)}
                maxLength={300}
                placeholder={t('posts.commentPlaceholder')}
                className="flex-1 min-w-0 rounded-full bg-[#101010] border border-[#353535] px-4 py-2.5 text-sm text-[#F7F5EF] outline-none focus:border-[#FFC629]"
              />
              <button
                type="submit"
                disabled={sendingPostComment || !postCommentDraft.trim()}
                className="rounded-full bg-[#FFC629] text-[#101010] font-bold text-xs px-4 py-2.5 disabled:opacity-50"
              >
                {sendingPostComment ? <Loader2 className="w-4 h-4 animate-spin" /> : t('posts.sendComment')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* POST REPORT MODAL */}
      {postReportOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#161B22] border border-[#353535] rounded-2xl shadow-2xl p-5 space-y-4">
            <span className="font-bold text-sm text-[#F7F5EF] block">{t('posts.report')}</span>
            <div className="space-y-2">
              {[
                { id: 'harassment', label: t('matches.reasonHarassment') },
                { id: 'wrong_intent', label: t('matches.reasonInappropriate') },
                { id: 'fake_profile', label: t('matches.reasonFake') },
                { id: 'other', label: t('matches.reasonOther') },
              ].map((r) => (
                <button
                  key={r.id}
                  onClick={() => setPostReportReason(r.id)}
                  className={`w-full p-2.5 rounded-xl text-left text-xs flex items-center justify-between cursor-pointer border transition-colors ${
                    postReportReason === r.id
                      ? 'border-[#FFC629] bg-[#FFC629]/10 text-[#FFC629] font-bold'
                      : 'border-[#353535] text-[#F7F5EF] hover:bg-white/5'
                  }`}
                >
                  <span>{r.label}</span>
                  {postReportReason === r.id && <Check className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>

            {postReportError && <p role="alert" className="text-xs text-[#FF8A8A]">{postReportError}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setPostReportOpen(false)}
                className="px-3 py-1.5 text-xs text-[#B7B4AC] hover:text-[#F7F5EF] cursor-pointer"
              >
                {t('matches.cancel')}
              </button>
              <button
                onClick={handleReportPost}
                disabled={isSubmittingPostReport || !postReportReason}
                className="bg-[#FFC629] text-[#101010] font-bold px-4 py-1.5 rounded-full text-xs hover:bg-[#FFC629]/90 transition-colors cursor-pointer"
              >
                {isSubmittingPostReport ? <Loader2 className="w-3 h-3 animate-spin" /> : t('matches.report')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compliment Sent Toast */}
      {complimentSentToast && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#3FB950] text-[#101010] text-xs font-bold shadow-xl">
          {t('compliment.sent')}
        </div>
      )}

      {/* Free photo compliment modal */}
      {complimentModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col gap-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="font-serif text-base font-bold text-[#F7F5EF]">{t('compliment.title')}</span>
              <button type="button" onClick={() => setComplimentModalOpen(false)} className="text-[#8B949E] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              maxLength={100}
              value={complimentText}
              onChange={(e) => setComplimentText(e.target.value)}
              placeholder={t('compliment.placeholder')}
              className="w-full bg-[#101010] border border-[#353535] rounded-xl px-3.5 py-2.5 text-sm text-[#F7F5EF] outline-none"
            />
            <button
              type="button"
              onClick={handleSendPhotoCompliment}
              disabled={!complimentText.trim()}
              className="w-full py-2.5 rounded-full bg-[#FFC629] text-[#101010] font-bold text-xs cursor-pointer disabled:opacity-40"
            >
              {t('compliment.send')}
            </button>
          </div>
        </div>
      )}

      {/* Choose a date place together, wherever both people are based */}
      {dateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col gap-3 max-h-[80vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="font-serif text-base font-bold text-[#F7F5EF]">📍 {t('dates.title')}</span>
              <button type="button" onClick={() => setDateModalOpen(false)} className="text-[#8B949E] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={dateSpotName}
              onChange={(e) => setDateSpotName(e.target.value)}
              placeholder={t('dates.spotNamePlaceholder')}
              maxLength={120}
              className="w-full bg-[#101010] border border-[#353535] rounded-xl px-3.5 py-2 text-xs text-[#F7F5EF] outline-none"
            />
            <input
              type="text"
              value={dateSpotArea}
              onChange={(e) => setDateSpotArea(e.target.value)}
              placeholder={t('dates.spotAreaPlaceholder')}
              maxLength={100}
              className="w-full bg-[#101010] border border-[#353535] rounded-xl px-3.5 py-2 text-xs text-[#F7F5EF] outline-none"
            />
            <input
              type="text"
              value={dateTimeText}
              onChange={(e) => setDateTimeText(e.target.value)}
              placeholder={t('dates.timePlaceholder')}
              className="w-full bg-[#101010] border border-[#353535] rounded-xl px-3.5 py-2 text-xs text-[#F7F5EF] outline-none"
            />
            <button
              type="button"
              disabled={!dateSpotName.trim()}
              onClick={() => void handleSendDateInvite()}
              className="w-full rounded-xl bg-[#FFC629] px-4 py-3 text-xs font-bold text-[#101010] disabled:opacity-40"
            >
              {t('dates.sendInvite')}
            </button>
          </div>
        </div>
      )}

      {/* Selfie Verification Modal */}
      {selfieModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#161B22] border border-[#30363D] rounded-3xl p-5 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-[#F7F5EF]">{t('trust.smileCamera')}</h3>
              <button type="button" onClick={() => { stopSelfieCamera(); setSelfieModalOpen(false); }} className="text-[#8B949E] p-2" aria-label="Close camera"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-sm text-[#A1A1AA]">Take a live selfie using your front camera. Your image is submitted privately for verification.</p>
            <div className="w-full aspect-square overflow-hidden rounded-2xl bg-black border border-[#30363D] flex items-center justify-center">
              <video ref={selfieVideoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${selfieCameraReady ? '' : 'hidden'}`} />
              {!selfieCameraReady && <Camera className="w-12 h-12 text-[#64748B]" />}
            </div>
            {selfieCameraError && <p role="alert" className="text-sm text-red-400">{selfieCameraError}</p>}
            <input ref={selfieFileInputRef} type="file" accept="image/*" capture="user" onChange={handleSelfieFileChange} className="hidden" />
            {!selfieCameraReady ? (
              <button type="button" onClick={openSelfieCamera} disabled={isSubmittingSelfie} className="w-full py-3 rounded-full bg-[#38BDF8] text-[#101010] font-bold text-sm disabled:opacity-50"><Camera className="inline w-4 h-4 mr-2" />Open front camera</button>
            ) : (
              <button type="button" onClick={captureAndSubmitSelfie} disabled={isSubmittingSelfie} className="w-full py-3 rounded-full bg-[#38BDF8] text-[#101010] font-bold text-sm disabled:opacity-50">{isSubmittingSelfie ? 'Submitting…' : 'Capture and submit'}</button>
            )}
            <button type="button" onClick={() => selfieFileInputRef.current?.click()} disabled={isSubmittingSelfie} className="w-full py-2 text-sm text-[#CBD5E1]">Use phone camera instead</button>
            {isSubmittingSelfie && <p className="text-xs text-center text-[#8B949E]">Uploading securely…</p>}
          </div>
        </div>
      )}

      {/* iOS PWA Install Modal */}
      {showIosPwaModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-[#161B22] border border-[#353535] rounded-3xl p-5 flex flex-col items-center text-center gap-3 shadow-2xl">
            <h3 className="font-serif text-base font-bold text-[#F7F5EF]">📲 {t('pwa.install')}</h3>
            <div className="text-xs text-[#CBD5E1] space-y-1.5">
              <p>1. {t('pwa.iosStep1')}</p>
              <p>2. {t('pwa.iosStep2')}</p>
            </div>
            <button type="button" onClick={() => setShowIosPwaModal(false)} className="text-xs text-[#38BDF8] font-bold cursor-pointer">
              OK
            </button>
          </div>
        </div>
      )}
      <Suspense fallback={null}>
        <RushModal
          open={rushModalOpen}
          onClose={() => setRushModalOpen(false)}
          token={token}
          currentUserId={user?.id}
          onMatched={(matchId) => {
            setActiveTab('matches');
            if (matchId) {
              setSelectedMatch({ id: matchId } as any);
            }
          }}
        />
      </Suspense>
    </div>
    </div>
  );
}
