import { Feather } from "@expo/vector-icons";
import {
  useGetMe,
  usePauseProfile,
  useUpdateProfileExtras,
  useUpdateMe,
  useUploadVoiceIntro,
  useDeleteVoiceIntro,
} from "@workspace/api-client-react";
import { router } from "expo-router";
import React, { useState, useEffect } from "react";
import { useVideoPlayer, VideoView } from "expo-video";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system/legacy";
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { uploadVoiceIntroFile, resolveAudioUrl, getVoiceSignedUrl } from "@/services/voiceIntroService";
import {
  ActivityIndicator,
  Linking,
  Alert,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation, changeLanguage, getCurrentLanguage, type SupportedLanguage } from "@workspace/i18n";
import { useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/contexts/AuthContext";
import { Colors } from "@/constants/colors";
import { AvatarUpload } from "@/components/AvatarUpload";
import { ProfilePromptsSection } from "@/components/ProfilePromptsSection";
import { PhotoGrid, PhotoSlot } from "@/components/PhotoGrid";
import { uploadProfileVideo, type ProfileVideo } from "@/services/profileVideoService";

function ProfileVideoPlayerModal({ url, onClose }: { url: string; onClose: () => void }) {
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = false;
    instance.play();
  });

  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000", justifyContent: "center" }}>
        <View style={{ position: "absolute", top: 52, right: 18, zIndex: 2 }}>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close video" style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center" }}>
            <Feather name="x" size={23} color="#fff" />
          </TouchableOpacity>
        </View>
        <VideoView
          player={player}
          style={{ width: "100%", height: "72%" }}
          nativeControls
          allowsFullscreen
          contentFit="contain"
        />
      </View>
    </Modal>
  );
}

const ALL_TAGS = [
  "faith", "family", "career", "education", "business",
  "travel", "music", "football", "humor", "kindness",
  "honesty", "ambition", "nature", "cooking", "reading",
  "art", "fitness", "technology", "community", "culture",
];

const TRUST_LABELS: [number, string][] = [
  [0,  "Building trust"],
  [31, "Growing"],
  [56, "Reliable"],
  [76, "Active & Reliable"],
  [90, "Highly Trusted"],
];

function trustLabel(score: number) {
  let label = TRUST_LABELS[0]![1];
  for (const [threshold, text] of TRUST_LABELS) {
    if (score >= threshold) label = text;
  }
  return label;
}

function ProfileVoiceSection({
  voiceIntroPath,
  voiceIntroDurationMs,
  userId,
  onRefetch,
}: {
  voiceIntroPath?: string | null;
  voiceIntroDurationMs?: number | null;
  userId: string;
  onRefetch: () => void;
}) {
  const { t } = useTranslation();
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 200);

  const { mutate: uploadVoiceIntro, isPending: isSavingVoice } = useUploadVoiceIntro({
    mutation: {
      onSuccess: () => {
        setIsUploading(false);
        setVoiceError(null);
        onRefetch();
      },
      onError: (err: any) => {
        setIsUploading(false);
        const errCode = err?.code || err?.response?.data?.code || err?.data?.code;
        if (errCode === "VOICE_INTRO_TOO_LONG") {
          setVoiceError(t("errors.voiceTooLong"));
        } else if (errCode === "VOICE_INTRO_TOO_SHORT") {
          setVoiceError(t("errors.voiceTooShort"));
        } else {
          setVoiceError(t("errors.generic"));
        }
      },
    },
  });

  const { mutate: deleteVoice, isPending: isDeletingVoice } = useDeleteVoiceIntro({
    mutation: {
      onSuccess: () => {
        setVoiceError(null);
        onRefetch();
      },
      onError: () => {
        setVoiceError(t("errors.generic"));
      },
    },
  });

  const [audioUri, setAudioUri] = useState<string | null>(() => {
    if (!voiceIntroPath) return null;
    if (voiceIntroPath.startsWith("http://") || voiceIntroPath.startsWith("https://")) return voiceIntroPath;
    return resolveAudioUrl(voiceIntroPath);
  });

  const loadAudio = async (forceRefresh = false) => {
    if (!voiceIntroPath) {
      setAudioUri(null);
      return;
    }
    if (voiceIntroPath.startsWith("http://") || voiceIntroPath.startsWith("https://")) {
      setAudioUri(voiceIntroPath);
      return;
    }
    const signed = await getVoiceSignedUrl("me", forceRefresh);
    if (signed) setAudioUri(signed);
  };

  useEffect(() => {
    loadAudio();
  }, [voiceIntroPath]);

  const player = useAudioPlayer(audioUri);
  const playerStatus = useAudioPlayerStatus(player);
  const isPlaying = Boolean(playerStatus.playing);

  const handleTogglePlay = () => {
    if (isPlaying) {
      player.pause();
    } else {
      if (!audioUri) {
        loadAudio(true).then(() => player.play());
      } else {
        player.play();
      }
    }
  };

  const handleStartRecording = async () => {
    setVoiceError(null);
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setVoiceError(t("errors.micPermission"));
        return;
      }
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      setVoiceError(t("errors.micPermission"));
    }
  };

  const handleStopRecording = async () => {
    try {
      await recorder.stop();
      const durMs = Math.round(recorderState.durationMillis || (recorder.currentTime * 1000));
      if (durMs < 1000) {
        setVoiceError(t("errors.voiceTooShort"));
        return;
      }
      if (durMs > 20000) {
        setVoiceError(t("errors.voiceTooLong"));
        return;
      }
      setIsUploading(true);
      const uri = recorder.uri;
      if (!uri) {
        setVoiceError(t("errors.generic"));
        setIsUploading(false);
        return;
      }
      const res = await uploadVoiceIntroFile(userId, uri);
      if (!res.success) {
        if (res.error === "VOICE_INTRO_TOO_SHORT") {
          setVoiceError(t("errors.voiceTooShort"));
        } else if (res.error === "VOICE_INTRO_TOO_LONG") {
          setVoiceError(t("errors.voiceTooLong"));
        } else {
          setVoiceError(t("errors.generic"));
        }
        setIsUploading(false);
        return;
      }
      setIsUploading(false);
      onRefetch();
    } catch {
      setVoiceError(t("errors.generic"));
      setIsUploading(false);
    }
  };

  useEffect(() => {
    if (recorderState.isRecording && recorderState.durationMillis >= 30000) {
      handleStopRecording();
    }
  }, [recorderState.isRecording, recorderState.durationMillis]);

  const hasVoice = Boolean(voiceIntroPath);
  const isBusy = isUploading || isSavingVoice || isDeletingVoice;

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionLabel}>{t("profile.voiceIntroTitle")}</Text>
        <Text style={styles.sectionCounter}>{t("profile.voiceLimit")}</Text>
      </View>

      {hasVoice ? (
        <View style={styles.voiceControlsRow}>
          <TouchableOpacity
            style={styles.voicePlayBtn}
            onPress={handleTogglePlay}
            disabled={isBusy}
            activeOpacity={0.8}
          >
            <Feather name={isPlaying ? "pause" : "play"} size={16} color={Colors.bone} />
            <Text style={styles.voicePlayBtnText}>
              {isPlaying ? t("profile.pauseVoice") : t("profile.playVoice")}
            </Text>
          </TouchableOpacity>

          <View style={styles.voiceDurationBadge}>
            <Text style={styles.voiceDurationBadgeText}>
              {t("profile.voiceDuration", {
                seconds: Math.max(1, Math.round((voiceIntroDurationMs || 5000) / 1000)),
              })}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.voiceDeleteBtn}
            onPress={() => deleteVoice()}
            disabled={isBusy}
            activeOpacity={0.8}
          >
            {isDeletingVoice ? (
              <ActivityIndicator size="small" color={Colors.danger} />
            ) : (
              <Feather name="trash-2" size={16} color={Colors.danger} />
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.voiceRecordArea}>
          {recorderState.isRecording ? (
            <View style={styles.recordingActiveRow}>
              <View style={styles.recordingPulseDot} />
              <Text style={styles.recordingTimerText}>
                {Math.round(recorderState.durationMillis / 1000)}s / 30s
              </Text>
              <TouchableOpacity
                style={styles.voiceStopBtn}
                onPress={handleStopRecording}
                disabled={isBusy}
                activeOpacity={0.8}
              >
                <Feather name="square" size={14} color={Colors.bone} />
                <Text style={styles.voiceStopBtnText}>{t("profile.stopRecording")}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.voiceRecordBtn}
              onPress={handleStartRecording}
              disabled={isBusy}
              activeOpacity={0.8}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color={Colors.bone} />
              ) : (
                <>
                  <Feather name="mic" size={16} color={Colors.bone} />
                  <Text style={styles.voiceRecordBtnText}>{t("profile.recordVoice")}</Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}

      {voiceError && <Text style={styles.extrasErrorText}>{voiceError}</Text>}
    </View>
  );
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const { t } = useTranslation();

  // IMPORTANT: don’t call /api/me until the auth token is restored.
  // Without this, web reloads can fire an unauthenticated request and crash the UI.
  const { token, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const { data: profile, isLoading, refetch } = useGetMe({
    query: { enabled: !authLoading && !!token },
  } as any);

  const { mutate: pauseProfile, isPending: isPausing } = usePauseProfile({
    mutation: {
      onSuccess: () => refetch(),
      onError: () => Alert.alert(t("errors.generic")),
    },
  });
  const { mutate: updateMe } = useUpdateMe();
  const [currentLang, setCurrentLang] = useState<SupportedLanguage>(getCurrentLanguage());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileMediaTab, setProfileMediaTab] = useState<"videos" | "photos">("videos");
  const [intentModalOpen, setIntentModalOpen] = useState(false);
  const [selectedIntent, setSelectedIntent] = useState<string>("");
  const [savingIntent, setSavingIntent] = useState(false);
  const [profileVideos, setProfileVideos] = useState<ProfileVideo[]>([]);
  const [playingProfileVideoUrl, setPlayingProfileVideoUrl] = useState<string | null>(null);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Education is optional profile information, never an account-type or onboarding requirement.
  const [educationInstitution, setEducationInstitution] = useState("");
  const [educationField, setEducationField] = useState("");
  const [educationYear, setEducationYear] = useState("");
  const [isSavingEducation, setIsSavingEducation] = useState(false);
  const [educationMessage, setEducationMessage] = useState("");

  useEffect(() => {
    if (!profile) return;
    setEducationInstitution(String((profile as any).campusName ?? ""));
    const savedFaculty = String((profile as any).faculty ?? "");
    setEducationField(["student", "employed", "business", "searching"].includes(savedFaculty.toLowerCase()) ? "" : savedFaculty);
    setEducationYear((profile as any).yearOfStudy == null ? "" : String((profile as any).yearOfStudy));
  }, [profile?.id, (profile as any)?.campusName, (profile as any)?.faculty, (profile as any)?.yearOfStudy]);

  const handleSaveEducation = async () => {
    if (!token || isSavingEducation) return;
    const year = educationYear.trim() ? Number(educationYear.trim()) : null;
    if (year !== null && (!Number.isInteger(year) || year < 1 || year > 10)) {
      setEducationMessage(t("profile.educationYearInvalid"));
      return;
    }
    setIsSavingEducation(true);
    setEducationMessage("");
    try {
      const response = await fetch(`${apiBaseUrl}/api/me`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          campusName: educationInstitution.trim() || null,
          faculty: educationField.trim() || null,
          yearOfStudy: year,
        }),
      });
      if (!response.ok) throw new Error("EDUCATION_SAVE_FAILED");
      await refetch();
      setEducationMessage(t("profile.saved"));
    } catch {
      setEducationMessage(t("errors.generic"));
    } finally {
      setIsSavingEducation(false);
    }
  };

  const handleLanguageChange = async (lang: SupportedLanguage) => {
    await changeLanguage(lang);
    setCurrentLang(lang);
    try {
      await AsyncStorage.setItem('@kin_language', lang);
    } catch {}
    updateMe(
      { data: { language: lang } },
      { onError: () => Alert.alert(t("errors.generic")) },
    );
  };
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(false);
  const [hideFromPeople, setHideFromPeople] = useState(false);
  const [isIncognito, setIsIncognito] = useState(false);
  const [isSnoozing, setIsSnoozing] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<string>("unverified");
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [verifyingSelfie, setVerifyingSelfie] = useState(false);
  const [blockedContacts, setBlockedContacts] = useState<{ id: string; blockedPhone: string }[]>([]);
  const [blockPhoneInput, setBlockPhoneInput] = useState("");
  const [blockingPhone, setBlockingPhone] = useState(false);

  const apiBaseUrl =
    process.env.EXPO_PUBLIC_API_URL ??
    process.env.VITE_API_URL ??
    (process.env.EXPO_PUBLIC_DOMAIN
      ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
      : "https://kin-x81d.onrender.com");

  useEffect(() => {
    if (!token) return;
    fetch(`${apiBaseUrl}/api/contacts/blocked`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.contacts)) setBlockedContacts(d.contacts);
      })
      .catch(() => {});
  }, [token]);

  const handleBlockPhone = async () => {
    if (!token || !blockPhoneInput.trim()) return;
    setBlockingPhone(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/contacts/block`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phoneNumber: blockPhoneInput.trim() }),
      });
      if (!res.ok) throw new Error("BLOCK_CONTACT_FAILED");
      const d = await res.json();
      setBlockedContacts(Array.isArray(d.contacts) ? d.contacts : []);
      setBlockPhoneInput("");
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setBlockingPhone(false);
    }
  };

  const handleUnblockPhone = async (id: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBaseUrl}/api/contacts/block/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("UNBLOCK_CONTACT_FAILED");
      setBlockedContacts((prev) => prev.filter((c) => c.id !== id));
    } catch {
      Alert.alert(t("errors.generic"));
    }
  };

  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [phoneContacts, setPhoneContacts] = useState<{ id: string; name: string; phone: string }[]>([]);
  const [selectedContactPhones, setSelectedContactPhones] = useState<Record<string, boolean>>({});
  const [contactSearch, setContactSearch] = useState("");
  const [isFreeTonight, setIsFreeTonight] = useState(false);
  const [passportCity, setPassportCity] = useState<string | null>(null);
  const [passportDestination, setPassportDestination] = useState("");

  const handleToggleFreeTonight = async () => {
    if (!token) return;
    const next = !isFreeTonight;
    setIsFreeTonight(next);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me/free-tonight`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isFreeTonight: next }),
      });
      if (!response.ok) throw new Error("FREE_TONIGHT_UPDATE_FAILED");
    } catch {
      setIsFreeTonight(!next);
      Alert.alert(t("errors.generic"));
    }
  };

  const handleActivatePassport = async (city: string) => {
    if (!token) return;
    try {
      const res = await fetch(`${apiBaseUrl}/api/me/passport`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ city }),
      });
      if (!res.ok) throw new Error("PASSPORT_ACTIVATION_FAILED");
      const data = await res.json();
      if (data.ussdDialerUrl) {
        await Linking.openURL(data.ussdDialerUrl);
        Alert.alert(t("payments.pendingReview"));
      } else {
        setPassportCity(data.passportCity ?? city);
        await refetch();
      }
    } catch {
      Alert.alert(t("errors.generic"));
    }
  };

  const handleOpenContactPicker = async () => {
    try {
      const Contacts = await import("expo-contacts");
      const { status } = await Contacts.requestPermissionsAsync();
      if (status !== "granted") return;
      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
      });
      const list: { id: string; name: string; phone: string }[] = [];
      for (const c of data || []) {
        const num = c.phoneNumbers?.[0]?.number;
        if (num) {
          list.push({ id: c.id ?? num, name: c.name || num, phone: num });
        }
      }
      setPhoneContacts(list);
      setSelectedContactPhones({});
      setContactSearch("");
      setContactPickerOpen(true);
    } catch {}
  };

  const handleBlockSelectedContacts = async () => {
    if (!token) return;
    const phones = Object.entries(selectedContactPhones)
      .filter(([, checked]) => checked)
      .map(([phone]) => phone);
    if (phones.length === 0) return;
    setBlockingPhone(true);
    try {
      const res = await fetch(`${apiBaseUrl}/api/contacts/block-bulk`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phoneNumbers: phones }),
      });
      if (!res.ok) throw new Error("BLOCK_CONTACTS_FAILED");
      const listRes = await fetch(`${apiBaseUrl}/api/contacts/blocked`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!listRes.ok) throw new Error("BLOCKED_CONTACTS_REFRESH_FAILED");
      const d = await listRes.json();
      if (Array.isArray(d.contacts)) setBlockedContacts(d.contacts);
      setContactPickerOpen(false);
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setBlockingPhone(false);
    }
  };

  useEffect(() => {
    if (profile) {
      setReadReceiptsEnabled(Boolean((profile as any).readReceiptsEnabled));
      setHideFromPeople(Boolean((profile as any).hideFromPeople));
      setIsIncognito(Boolean((profile as any).isIncognito));
      setIsFreeTonight(Boolean((profile as any).isFreeTonight));
      const activePassport =
        (profile as any).passportCity &&
        (profile as any).passportUntil &&
        new Date((profile as any).passportUntil).getTime() > Date.now();
      setPassportCity(activePassport ? String((profile as any).passportCity) : null);
      setVerificationStatus((profile as any).selfieStatus ?? "none");
    }
  }, [profile]);

  const handleToggleIncognito = async () => {
    if (!token) return;
    const nextVal = !isIncognito;
    setIsIncognito(nextVal);
    try {
      const res = await fetch(`${apiBaseUrl}/api/me/privacy`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isIncognito: nextVal }),
      });
      if (res.ok) {
        refetch();
      } else {
        setIsIncognito(!nextVal);
      }
    } catch {
      setIsIncognito(!nextVal);
    }
  };

  const updateDiscoverySnooze = async (durationHours: number | null) => {
    if (!token || isSnoozing) return;
    setIsSnoozing(true);
    try {
      const response = await fetch(`${apiBaseUrl}/api/me/snooze`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ durationHours }),
      });
      if (!response.ok) throw new Error("Could not update discovery snooze");
      await refetch();
    } catch {
      Alert.alert("Snooze unavailable", "We couldn't update your discovery settings. Please try again.");
    } finally {
      setIsSnoozing(false);
    }
  };

  const handleSnoozeDiscovery = () => {
    const active = Boolean(
      (profile as any)?.discoverySnoozedUntil &&
      new Date((profile as any).discoverySnoozedUntil).getTime() > Date.now()
    );
    const options: any[] = [
      { text: "24 hours", onPress: () => void updateDiscoverySnooze(24) },
      { text: "3 days", onPress: () => void updateDiscoverySnooze(72) },
      { text: "7 days", onPress: () => void updateDiscoverySnooze(168) },
    ];
    if (active) options.push({ text: "Turn snooze off", onPress: () => void updateDiscoverySnooze(null) });
    options.push({ text: "Cancel", style: "cancel" });
    Alert.alert(
      "Snooze discovery",
      "Your profile will be hidden from new discovery for the selected period. Your matches and chats stay available.",
      options
    );
  };

  const handleCaptureLivePhoto = async () => {
    if (!token) return;
    setVerifyingSelfie(true);
    try {
      const capture = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        exif: false,
      });
      if (capture.canceled || !capture.assets?.[0]?.uri) return;

      // Keep the live-photo evidence below the Storage bucket's 512 KB cap.
      const compressed = await ImageManipulator.manipulateAsync(
        capture.assets[0].uri,
        [{ resize: { width: 640, height: 640 } }],
        { compress: 0.55, format: ImageManipulator.SaveFormat.JPEG, base64: false },
      );
      const uploadUrlRes = await fetch(`${apiBaseUrl}/api/me/verify-selfie/upload-url`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      });
      if (!uploadUrlRes.ok) throw new Error("SELFIE_UPLOAD_URL_FAILED");
      const { uploadUrl, path } = await uploadUrlRes.json();
      let bytes: Uint8Array;
      if (Platform.OS === "web") {
        const imageResponse = await fetch(compressed.uri);
        if (!imageResponse.ok) throw new Error("SELFIE_FILE_READ_FAILED");
        bytes = new Uint8Array(await imageResponse.arrayBuffer());
      } else {
        const base64 = await FileSystem.readAsStringAsync(compressed.uri, { encoding: "base64" });
        const binaryString = atob(base64);
        bytes = new Uint8Array(binaryString.length);
        for (let index = 0; index < binaryString.length; index++) bytes[index] = binaryString.charCodeAt(index);
      }
      const uploadRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "image/jpeg" },
        body: bytes as unknown as BodyInit,
      });
      if (!uploadRes.ok) throw new Error("SELFIE_UPLOAD_FAILED");

      const submitRes = await fetch(`${apiBaseUrl}/api/me/verify-selfie`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ path }),
      });
      if (!submitRes.ok) throw new Error("SELFIE_SUBMISSION_FAILED");

      setVerificationStatus("pending");
      setVerifyModalOpen(false);
      await refetch();
    } catch {
      Alert.alert(t("errors.generic"));
    } finally {
      setVerifyingSelfie(false);
    }
  };

  const handleToggleReadReceipts = async () => {
    const nextVal = !readReceiptsEnabled;
    setReadReceiptsEnabled(nextVal);
    updateMe(
      { data: { readReceiptsEnabled: nextVal } },
      {
        onSuccess: () => refetch(),
        onError: () => setReadReceiptsEnabled(!nextVal),
      }
    );
  };

  const handleToggleHideFromPeople = async () => {
    const nextVal = !hideFromPeople;
    setHideFromPeople(nextVal);
    updateMe(
      { data: { hideFromPeople: nextVal } },
      {
        onSuccess: () => refetch(),
        onError: () => setHideFromPeople(!nextVal),
      }
    );
  };

  const [primaryPhotoUrl, setPrimaryPhotoUrl] = useState<string | null>(null);
  const [photoSlots, setPhotoSlots] = useState<PhotoSlot[]>(
    Array.from({ length: 6 }, (_, sortOrder) => ({
      id: null, publicUrl: null, storagePath: null, isPrimary: sortOrder === 0, sortOrder,
    }))
  );

  const tabBarH = Platform.OS === "ios" ? 80 : 64;
  const paddingT = insets.top + 16;
  const paddingB = tabBarH + insets.bottom + 24;

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`${apiBaseUrl}/media/photo`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error("PHOTO_LIST_FAILED");
        return response.json();
      })
      .then((data) => {
        if (!active || !Array.isArray(data.photos)) return;
        const loaded = data.photos.map((photo: any) => ({
          id: String(photo.id),
          publicUrl: photo.url ?? null,
          storagePath: photo.storagePath ?? null,
          isPrimary: Boolean(photo.isPrimary),
          sortOrder: Number(photo.sortOrder ?? 0),
        }));
        const normalized = Array.from({ length: 6 }, (_, sortOrder) =>
          loaded.find((photo: PhotoSlot) => photo.sortOrder === sortOrder) ?? {
            id: null, publicUrl: null, storagePath: null, isPrimary: false, sortOrder,
          }
        );
        setPhotoSlots(normalized);
        setPrimaryPhotoUrl(normalized.find((photo) => photo.isPrimary)?.publicUrl ?? null);
      })
      .catch(() => {})
    return () => { active = false; };
  }, [token, apiBaseUrl]);

  const handleAvatarUpload = (publicUrl: string, storagePath: string) => {
    setPrimaryPhotoUrl(publicUrl);
    setPhotoSlots(prev => prev.map(s => s.sortOrder === 0 ? { ...s, publicUrl, storagePath } : s));
  };

  useEffect(() => {
    if (!token) { setProfileVideos([]); return; }
    let active = true;
    setLoadingVideos(true);
    fetch(`${apiBaseUrl}/api/media/videos/me`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error("VIDEO_LIST_FAILED");
        return response.json();
      })
      .then((data) => { if (active && Array.isArray(data.videos)) setProfileVideos(data.videos); })
      .catch(() => { if (active) setProfileVideos([]); })
      .finally(() => { if (active) setLoadingVideos(false); });
    return () => { active = false; };
  }, [token, apiBaseUrl]);

  const handleAddProfileVideo = async () => {
    if (!token || uploadingVideo || profileVideos.length >= 6) return;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsEditing: false,
        videoMaxDuration: 30,
        quality: 1,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      setUploadingVideo(true);
      const uploaded = await uploadProfileVideo(picked.assets[0], token, apiBaseUrl, "");
      setProfileVideos((current) => [...current, uploaded].sort((a, b) => a.sortOrder - b.sortOrder));
    } catch (error: any) {
      Alert.alert(t("profile.videoUploadFailed"), error?.message || t("errors.generic"));
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleDeleteProfileVideo = (video: ProfileVideo) => {
    if (!token) return;
    Alert.alert(t("profile.videoDelete"), t("profile.videoDeleteConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("profile.videoDelete"), style: "destructive", onPress: async () => {
        try {
          const response = await fetch(`${apiBaseUrl}/api/media/video/${encodeURIComponent(video.id)}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!response.ok) throw new Error("VIDEO_DELETE_FAILED");
          setProfileVideos((current) => current.filter((item) => item.id !== video.id));
        } catch {
          Alert.alert(t("errors.generic"));
        }
      } },
    ]);
  };

  const handlePhotoGridChange = (updated: PhotoSlot[]) => {
    setPhotoSlots(updated);
    setPrimaryPhotoUrl(updated.find(s => s.isPrimary)?.publicUrl ?? null);
  };

  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [bioText, setBioText] = useState("");
  const [isExtrasInitialized, setIsExtrasInitialized] = useState(false);
  const [extrasError, setExtrasError] = useState<string | null>(null);
  const [extrasSuccess, setExtrasSuccess] = useState(false);

  useEffect(() => {
    if (profile && !isExtrasInitialized) {
      if ((profile as any).tags) setSelectedTags((profile as any).tags);
      if ((profile as any).bio) setBioText((profile as any).bio);
      setIsExtrasInitialized(true);
    }
  }, [profile, isExtrasInitialized]);

  const { mutate: updateExtras, isPending: isUpdatingExtras } = useUpdateProfileExtras({
    mutation: {
      onSuccess: () => {
        setExtrasSuccess(true);
        setExtrasError(null);
        refetch();
        setTimeout(() => setExtrasSuccess(false), 2000);
      },
      onError: (err: any) => {
        setExtrasSuccess(false);
        const errCode = err?.code || err?.response?.data?.code || err?.data?.code;
        if (errCode === "BIO_CONTACT_INFO") {
          setExtrasError(t("errors.bioContactInfo"));
        } else if (errCode === "TOO_MANY_EDITS") {
          setExtrasError(t("errors.tooManyEdits"));
        } else if (errCode === "TAGS_LIMIT_EXCEEDED") {
          setExtrasError(t("errors.tagsLimitExceeded"));
        } else {
          setExtrasError(t("errors.generic"));
        }
      },
    },
  });

  const toggleTag = (tag: string) => {
    setExtrasError(null);
    setExtrasSuccess(false);
    if (selectedTags.includes(tag)) {
      setSelectedTags((prev) => prev.filter((t) => t !== tag));
    } else {
      if (selectedTags.length >= 5) {
        setExtrasError(t("errors.tagsLimitExceeded"));
        return;
      }
      setSelectedTags((prev) => [...prev, tag]);
    }
  };

  const handleSaveExtras = () => {
    setExtrasError(null);
    setExtrasSuccess(false);
    updateExtras({
      data: {
        bio: bioText.trim() || null,
        tags: selectedTags,
      },
    });
  };

  const handleClearExtras = () => {
    setExtrasError(null);
    setExtrasSuccess(false);
    setBioText("");
    setSelectedTags([]);
    updateExtras({
      data: {
        bio: null,
        tags: [],
      },
    });
  };


  const intentOptions = [
    { value: "Marriage", label: t("onboarding.occupation.seriousMarriage") },
    { value: "Long-term partner", label: t("onboarding.occupation.longTerm") },
    { value: "Long-term, open to short", label: t("onboarding.occupation.longTermOpenShort") },
    { value: "Short-term, open to long", label: t("onboarding.occupation.shortTermOpenLong") },
    { value: "Short-term fun", label: t("onboarding.occupation.casualDating") },
    { value: "New friends", label: t("onboarding.occupation.newFriends") },
    { value: "Still figuring it out", label: t("onboarding.occupation.figuringItOut") },
  ];

  const openIntentEditor = () => {
    const current = (profile as any)?.primaryIntent;
    setSelectedIntent(current === "Serious" ? "Long-term partner" : current === "Casual" ? "Short-term fun" : current || "Still figuring it out");
    setIntentModalOpen(true);
  };

  const handleSaveIntent = () => {
    if (!selectedIntent || savingIntent) return;
    setSavingIntent(true);
    updateMe(
      { data: { primaryIntent: selectedIntent as any } },
      {
        onSuccess: () => {
          setIntentModalOpen(false);
          refetch();
          void queryClient.invalidateQueries({ queryKey: ["/api/match-queue"] });
        },
        onError: () => Alert.alert(t("errors.generic")),
        onSettled: () => setSavingIntent(false),
      },
    );
  };

  const isPaused = profile?.profilePaused ?? false;

  const profileCompletionItems = [
    { label: t("profile.completionBasics"), complete: Boolean(profile?.fullName && profile?.age) },
    { label: t("profile.completionPhotos"), complete: photoSlots.filter((photo) => photo.id).length >= 2 },
    { label: t("profile.completionBio"), complete: Boolean(bioText.trim()) },
    { label: t("profile.completionInterests"), complete: selectedTags.length > 0 },
    { label: t("profile.completionVoice"), complete: Boolean((profile as any)?.voiceIntroPath || (profile as any)?.voiceBioUrl) },
    { label: t("profile.completionIntent"), complete: Boolean((profile as any)?.primaryIntent) },
  ];
  const profileCompletionPercent = Math.round(
    (profileCompletionItems.filter((item) => item.complete).length / profileCompletionItems.length) * 100
  );

  const initials = profile?.fullName
    ? profile.fullName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
    : undefined;

  if (isLoading) {
    return (
      <View style={[styles.center, { backgroundColor: Colors.night }]}>
        <ActivityIndicator color={Colors.trust} size="large" />
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: Colors.night }]}
      contentContainerStyle={{ paddingBottom: paddingB }}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={[styles.header, { paddingTop: paddingT, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]}>
        <Text style={styles.headerTitle}>{t('profile.tabTitle')}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("profile.settings")} onPress={() => router.push("/settings" as any)} hitSlop={12} style={{ padding: 8 }}>
          <Feather name="settings" size={22} color={Colors.bone} />
        </TouchableOpacity>
      </View>

      <View style={styles.content}>
        <View style={{ flexDirection: "row", gap: 10, marginBottom: 18 }}>
          <TouchableOpacity
            onPress={() => router.push("/(onboarding)/personal")}
            style={{
              flex: 1,
              minHeight: 46,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              borderRadius: 14,
              backgroundColor: Colors.inkRaised,
              borderWidth: 1,
              borderColor: Colors.divider,
            }}
            activeOpacity={0.8}
          >
            <Feather name="edit-2" size={16} color={Colors.trust} />
            <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
              {t("profile.editDetails")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/(tabs)/serious")}
            style={{
              flex: 1,
              minHeight: 46,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              borderRadius: 14,
              backgroundColor: Colors.inkRaised,
              borderWidth: 1,
              borderColor: Colors.divider,
            }}
            activeOpacity={0.8}
          >
            <Feather name="heart" size={16} color={Colors.gold} />
            <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
              {t("marriage.title")}
            </Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity
          onPress={() => router.push("/profile-preview" as any)}
          style={{
            minHeight: 46,
            marginBottom: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            borderRadius: 14,
            backgroundColor: Colors.ink,
            borderWidth: 1,
            borderColor: Colors.trustDim,
          }}
          activeOpacity={0.8}
        >
          <Feather name="eye" size={16} color={Colors.trust} />
          <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>
            {t("profile.previewProfile")}
          </Text>
        </TouchableOpacity>

        {/* Avatar + identity */}
        <View style={styles.identityCard}>
          <AvatarUpload
            currentPhotoUrl={primaryPhotoUrl}
            initials={initials}
            onUploadSuccess={handleAvatarUpload}
            size={120}
          />
          <View style={styles.identityInfo}>
            <Text style={styles.name}>
              {profile?.fullName ?? "—"}{profile?.age ? `, ${profile.age}` : ""}
            </Text>
            {(verificationStatus === "verified") ? (
              <Text style={styles.trustBadge}>{t("trust.verified")}</Text>
            ) : verificationStatus === "pending" ? (
              <Text style={styles.trustBadge}>{t("trust.verificationPending")}</Text>
            ) : null}
          </View>
        </View>


        {/* Optional education — editable at any time, independent of account type. */}
        <View style={{ backgroundColor: Colors.ink, borderRadius: 18, borderWidth: 1, borderColor: Colors.divider, padding: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Feather name="book-open" size={17} color={Colors.trust} />
            <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 15 }}>
              {t("profile.educationTitle")}
            </Text>
            <View style={{ marginLeft: "auto", borderRadius: 20, backgroundColor: Colors.inkRaised, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 10 }}>
                {t("profile.optional")}
              </Text>
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 12 }}>
              {t("profile.institution")}
            </Text>
            <TextInput
              value={educationInstitution}
              onChangeText={(value) => { setEducationInstitution(value); setEducationMessage(""); }}
              placeholder={t("profile.institutionPlaceholder")}
              placeholderTextColor={Colors.boneGhost}
              maxLength={120}
              style={{ backgroundColor: Colors.inkRaised, borderWidth: 1, borderColor: Colors.divider, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 14 }}
            />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 12 }}>
              {t("profile.fieldOfStudy")}
            </Text>
            <TextInput
              value={educationField}
              onChangeText={(value) => { setEducationField(value); setEducationMessage(""); }}
              placeholder={t("profile.fieldOfStudyPlaceholder")}
              placeholderTextColor={Colors.boneGhost}
              maxLength={120}
              style={{ backgroundColor: Colors.inkRaised, borderWidth: 1, borderColor: Colors.divider, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 14 }}
            />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 12 }}>
              {t("profile.yearOfStudy")}
            </Text>
            <TextInput
              value={educationYear}
              onChangeText={(value) => { setEducationYear(value.replace(/[^0-9]/g, "").slice(0, 2)); setEducationMessage(""); }}
              placeholder={t("profile.yearOfStudyPlaceholder")}
              placeholderTextColor={Colors.boneGhost}
              keyboardType="number-pad"
              maxLength={2}
              style={{ backgroundColor: Colors.inkRaised, borderWidth: 1, borderColor: Colors.divider, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 14 }}
            />
          </View>
          {educationMessage ? (
            <Text style={{ color: educationMessage === t("profile.saved") ? Colors.trust : Colors.danger, fontFamily: "Inter_500Medium", fontSize: 12 }}>
              {educationMessage}
            </Text>
          ) : null}
          <TouchableOpacity
            onPress={handleSaveEducation}
            disabled={isSavingEducation}
            activeOpacity={0.85}
            style={{ backgroundColor: Colors.trust, borderRadius: 12, paddingVertical: 12, alignItems: "center", opacity: isSavingEducation ? 0.65 : 1 }}
          >
            {isSavingEducation ? <ActivityIndicator size="small" color={Colors.bone} /> : (
              <Text style={{ color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 13 }}>
                {t("common.save")}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={{ backgroundColor: Colors.ink, borderRadius: 18, borderWidth: 1, borderColor: Colors.divider, padding: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ gap: 3 }}>
              <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>{t("profile.profileStrength")}</Text>
              <Text style={{ color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 11 }}>{t("profile.profileCompletionHint")}</Text>
            </View>
            <Text style={{ color: Colors.trust, fontFamily: "Fraunces_700Bold", fontSize: 23 }}>{profileCompletionPercent}%</Text>
          </View>
          <View style={{ height: 7, borderRadius: 4, backgroundColor: Colors.inkRaised, overflow: "hidden" }}>
            <View style={{ height: 7, width: `${profileCompletionPercent}%`, borderRadius: 4, backgroundColor: Colors.trust }} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {profileCompletionItems.map((item, index) => (
              <View key={index} style={{ width: "47%", flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Feather name={item.complete ? "check-circle" : "circle"} size={13} color={item.complete ? Colors.trust : Colors.boneDim} />
                <Text style={{ flex: 1, color: item.complete ? Colors.bone : Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 11 }}>{item.label}</Text>
              </View>
            ))}
          </View>
        </View>

        <ProfilePromptsSection token={token ?? null} apiBaseUrl={apiBaseUrl} language={(profile as any)?.language ?? currentLang} />

        {/* Tags */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>{t('profile.tagsTitle')}</Text>
            <Text style={styles.sectionCounter}>{selectedTags.length}/5</Text>
          </View>
          <View style={styles.tagChipsContainer}>
            {ALL_TAGS.map((tag) => {
              const isSelected = selectedTags.includes(tag);
              return (
                <TouchableOpacity
                  key={tag}
                  style={[styles.tagChipSelectable, isSelected && styles.tagChipSelected]}
                  onPress={() => toggleTag(tag)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.tagChipSelectableText, isSelected && styles.tagChipSelectedText]}>
                    {t(`tags.${tag}`, { defaultValue: tag })}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Bio */}
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionLabel}>{t('profile.bioTitle')}</Text>
            <Text style={styles.sectionCounter}>{bioText.length}/140</Text>
          </View>
          <TextInput
            style={styles.bioInput}
            value={bioText}
            onChangeText={(text) => {
              setBioText(text);
              setExtrasError(null);
              setExtrasSuccess(false);
            }}
            placeholder={t('profile.bioPlaceholder')}
            placeholderTextColor={Colors.boneDim}
            maxLength={140}
            multiline
            numberOfLines={3}
          />

          {extrasError && (
            <Text style={styles.extrasErrorText}>{extrasError}</Text>
          )}

          {extrasSuccess && (
            <Text style={styles.extrasSuccessText}>{t('profile.saved')}</Text>
          )}

          <View style={styles.extrasButtonsRow}>
            <TouchableOpacity
              style={[styles.saveExtrasBtn, isUpdatingExtras && { opacity: 0.6 }]}
              onPress={handleSaveExtras}
              disabled={isUpdatingExtras}
              activeOpacity={0.8}
            >
              {isUpdatingExtras ? (
                <ActivityIndicator size="small" color={Colors.bone} />
              ) : (
                <Text style={styles.saveExtrasBtnText}>{t('common.save')}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.clearExtrasBtn, isUpdatingExtras && { opacity: 0.6 }]}
              onPress={handleClearExtras}
              disabled={isUpdatingExtras}
              activeOpacity={0.8}
            >
              <Text style={styles.clearExtrasBtnText}>{t('profile.clearExtras')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Voice Intro Card */}
        <ProfileVoiceSection
          voiceIntroPath={(profile as any)?.voiceIntroPath}
          voiceIntroDurationMs={(profile as any)?.voiceIntroDurationMs}
          userId={profile?.id ?? ""}
          onRefetch={refetch}
        />

        {/* Invite link card */}
        <View style={styles.trustCard}>
          <View style={styles.trustHeaderRow}>
            <Text style={styles.trustLabel}>{t('profile.inviteLink')}</Text>
            <Text style={styles.trustBadge}>
              {t('profile.invitedCount', { count: String(profile?.inviteCount ?? (profile as any)?.invite_count ?? 0) })}
            </Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <TouchableOpacity
              style={{
                flex: 1,
                flexDirection: "row",
                gap: 6,
                backgroundColor: Colors.trust,
                paddingVertical: 12,
                borderRadius: 12,
                justifyContent: "center",
                alignItems: "center",
              }}
              onPress={async () => {
                const link = (profile as any)?.invite_link ?? `https://kin.rw/invite/${(profile as any)?.invite_code ?? "KIN"}`;
                try {
                  await Share.share({
                    message: t("profile.shareInviteMessage", { link }),
                    url: link,
                  });
                } catch {}
              }}
              activeOpacity={0.85}
            >
              <Feather name="share-2" size={15} color={Colors.bone} />
              <Text style={{ fontFamily: "Inter_600SemiBold", fontSize: 13, color: Colors.bone }}>{t('profile.shareInvite')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <StatBox label={t('profile.statsInvites')} value={String(profile?.inviteCount ?? (profile as any)?.invite_count ?? 0)} />
          <View style={styles.statDivider} />
          <StatBox label={t('profile.statsTokens')} value={String(profile?.tokensRemaining ?? 0)} gold />
          <View style={styles.statDivider} />
          <TouchableOpacity onPress={openIntentEditor} activeOpacity={0.75} style={{ flex: 1 }}><StatBox label={t('profile.statsIntent')} value={profile?.primaryIntent ?? "—"} /></TouchableOpacity>
        </View>

        {/* Profile media: creator-style tabs below the profile details. */}
        <View style={{ gap: 14, marginTop: 4 }}>
          <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: Colors.divider }}>
            {(["videos", "photos"] as const).map((tab) => {
              const active = profileMediaTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => setProfileMediaTab(tab)}
                  style={{ flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderBottomWidth: active ? 2 : 0, borderBottomColor: Colors.trust }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={{ color: active ? Colors.trust : Colors.boneDim, fontFamily: "Inter_600SemiBold", fontSize: 14 }}>
                    {tab === "videos" ? t("profile.mediaVideos") : t("profile.mediaPhotos")}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {profileMediaTab === "photos" ? (
            <View style={styles.section}>
              <PhotoGrid slots={photoSlots} onChange={handlePhotoGridChange} />
            </View>
          ) : (
            <View style={{ gap: 12, padding: 14, backgroundColor: Colors.ink, borderRadius: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 12 }}>{t("profile.videoUploadHint")}</Text>
                <TouchableOpacity
                  onPress={handleAddProfileVideo}
                  disabled={uploadingVideo || profileVideos.length >= 6}
                  style={{ backgroundColor: Colors.trust, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 999, opacity: uploadingVideo || profileVideos.length >= 6 ? 0.55 : 1, flexDirection: "row", alignItems: "center", gap: 7 }}
                >
                  {uploadingVideo ? <ActivityIndicator size="small" color={Colors.bone} /> : <Feather name="plus" size={15} color={Colors.bone} />}
                  <Text style={{ color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 12 }}>{uploadingVideo ? t("common.loading") : t("profile.addVideo")}</Text>
                </TouchableOpacity>
              </View>
              {loadingVideos ? (
                <ActivityIndicator color={Colors.trust} />
              ) : profileVideos.length === 0 ? (
                <View style={{ minHeight: 130, alignItems: "center", justifyContent: "center", gap: 8 }}>
                  <Feather name="video" size={30} color={Colors.boneDim} />
                  <Text style={{ color: Colors.boneDim, fontFamily: "Inter_500Medium", fontSize: 13 }}>{t("profile.mediaEmptyVideos")}</Text>
                </View>
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {profileVideos.map((video) => (
                    <View key={video.id} style={{ width: "48%", minHeight: 132, borderRadius: 12, backgroundColor: Colors.inkRaised, overflow: "hidden", borderWidth: 1, borderColor: Colors.divider }}>
                      <TouchableOpacity
                        onPress={async () => {
                          if (!token) return;
                          try {
                            const response = await fetch(`${apiBaseUrl}/api/media/video/${encodeURIComponent(video.id)}/url`, {
                              headers: { Authorization: `Bearer ${token}` },
                            });
                            const data = await response.json().catch(() => ({}));
                            if (!response.ok || !data.url) throw new Error("VIDEO_URL_FAILED");
                            setPlayingProfileVideoUrl(data.url);
                          } catch {
                            Alert.alert(t("errors.generic"));
                          }
                        }}
                        disabled={!video.id}
                        style={{ flex: 1, minHeight: 94, alignItems: "center", justifyContent: "center", gap: 6 }}
                      >
                        <Feather name="play-circle" size={34} color={Colors.trust} />
                        <Text style={{ color: Colors.boneDim, fontSize: 11 }}>{t("profile.videoPlay")}</Text>
                      </TouchableOpacity>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 9, paddingVertical: 7 }}>
                        <Text style={{ color: Colors.boneDim, fontSize: 10 }}>{(video.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB</Text>
                        <TouchableOpacity onPress={() => handleDeleteProfileVideo(video)} accessibilityLabel={t("profile.videoDelete")}>
                          <Feather name="trash-2" size={15} color={Colors.danger} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
              <Text style={{ color: Colors.boneGhost, fontSize: 10 }}>{t("profile.videoLimitHint")}</Text>
            </View>
          )}
        </View>

        {/* Settings are opened from the profile gear, not mixed into profile content. */}
        <Modal visible={settingsOpen} transparent animationType="slide" onRequestClose={() => setSettingsOpen(false)}>
          <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "flex-end" }}>
            <View style={{ height: "94%", backgroundColor: Colors.night, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: Colors.divider }}>
                <Text style={styles.headerTitle}>{t("profile.settings")}</Text>
                <TouchableOpacity onPress={() => setSettingsOpen(false)} accessibilityRole="button" accessibilityLabel={t("common.close")} hitSlop={12}>
                  <Feather name="x" size={22} color={Colors.bone} />
                </TouchableOpacity>
              </View>
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 36 }} showsVerticalScrollIndicator={false}>
        <View style={styles.section}>

          {/* Language Switch */}
          <View style={styles.actionRow}>
            <Feather name="globe" size={18} color={Colors.bone} />
            <Text style={styles.actionText}>{t('profile.language')}</Text>
            <View style={styles.langToggleContainer}>
              <TouchableOpacity
                onPress={() => handleLanguageChange('en')}
                style={[styles.langToggleBtn, currentLang === 'en' && styles.langToggleBtnActive]}
                activeOpacity={0.8}
              >
                <Text style={[styles.langToggleText, currentLang === 'en' && styles.langToggleTextActive]}>
                  {t('profile.languageEn')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleLanguageChange('rw')}
                style={[styles.langToggleBtn, currentLang === 'rw' && styles.langToggleBtnActive]}
                activeOpacity={0.8}
              >
                <Text style={[styles.langToggleText, currentLang === 'rw' && styles.langToggleTextActive]}>
                  {t('profile.languageRw')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Read Receipts Switch */}
          <View style={styles.actionRow}>
            <Feather name="check-circle" size={18} color={Colors.bone} />
            <Text style={styles.actionText}>{t('profile.readReceipts')}</Text>
            <TouchableOpacity
              onPress={handleToggleReadReceipts}
              style={[styles.receiptToggleTrack, readReceiptsEnabled && styles.receiptToggleTrackActive]}
              activeOpacity={0.8}
            >
              <View style={[styles.receiptToggleThumb, readReceiptsEnabled && styles.receiptToggleThumbActive]} />
            </TouchableOpacity>
          </View>

          {/* Hide from People Switch */}
          <View style={styles.actionRow}>
            <Feather name="eye-off" size={18} color={Colors.bone} />
            <Text style={styles.actionText}>{t('profile.hideFromPeople')}</Text>
            <TouchableOpacity
              onPress={handleToggleHideFromPeople}
              style={[styles.receiptToggleTrack, hideFromPeople && styles.receiptToggleTrackActive]}
              activeOpacity={0.8}
            >
              <View style={[styles.receiptToggleThumb, hideFromPeople && styles.receiptToggleThumbActive]} />
            </TouchableOpacity>
          </View>

          {/* Free Tonight Switch */}
          <View style={styles.actionRow}>
            <Feather name="moon" size={18} color="#3FB950" />
            <Text style={styles.actionText}>{t('deck.freeTonight')}</Text>
            <TouchableOpacity
              onPress={handleToggleFreeTonight}
              style={[styles.receiptToggleTrack, isFreeTonight && styles.receiptToggleTrackActive]}
              activeOpacity={0.8}
            >
              <View style={[styles.receiptToggleThumb, isFreeTonight && styles.receiptToggleThumbActive]} />
            </TouchableOpacity>
          </View>

          {/* Flexible destination passport — not limited to a preset city list */}
          <View style={{ backgroundColor: Colors.inkRaised, borderRadius: 14, padding: 12, gap: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.06)" }}>
            <Text style={{ color: Colors.bone, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>{t('passport.title')}</Text>
            {passportCity && (
              <Text style={{ color: "#38BDF8", fontSize: 11, fontFamily: "Inter_700Bold" }}>
                {t('passport.activeIn', { city: passportCity })}
              </Text>
            )}
            <TextInput
              value={passportDestination}
              onChangeText={setPassportDestination}
              placeholder={t('passport.destinationPlaceholder')}
              placeholderTextColor={Colors.boneDim}
              maxLength={100}
              style={{ backgroundColor: Colors.ink, color: Colors.bone, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 }}
            />
            <TouchableOpacity
              onPress={() => void handleActivatePassport(passportDestination.trim())}
              disabled={!passportDestination.trim()}
              style={{ backgroundColor: Colors.gold, borderRadius: 10, paddingVertical: 11, alignItems: "center", opacity: passportDestination.trim() ? 1 : 0.45 }}
            >
              <Text style={{ color: "#0D1117", fontSize: 12, fontFamily: "Inter_700Bold" }}>{t('passport.activate')}</Text>
            </TouchableOpacity>
          </View>

          {/* Incognito Mode Switch */}
          <View style={styles.actionRow}>
            <Feather name="shield" size={18} color={Colors.gold} />
            <Text style={styles.actionText}>{t('trust.incognito')}</Text>
            <TouchableOpacity
              onPress={handleToggleIncognito}
              style={[styles.receiptToggleTrack, isIncognito && styles.receiptToggleTrackActive]}
              activeOpacity={0.8}
            >
              <View style={[styles.receiptToggleThumb, isIncognito && styles.receiptToggleThumbActive]} />
            </TouchableOpacity>
          </View>

          {/* Snooze discovery */}
          <TouchableOpacity
            style={styles.actionRow}
            onPress={handleSnoozeDiscovery}
            disabled={isSnoozing}
            activeOpacity={0.8}
          >
            <Feather name="moon" size={18} color={Colors.bone} />
            <Text style={styles.actionText}>
              {(profile as any)?.discoverySnoozedUntil &&
              new Date((profile as any).discoverySnoozedUntil).getTime() > Date.now()
                ? "Resume discovery"
                : "Snooze discovery"}
            </Text>
            {isSnoozing && <ActivityIndicator size="small" color={Colors.boneDim} />}
          </TouchableOpacity>

          {/* Optional front-camera live photo review; never gates app access */}
          <TouchableOpacity
            style={styles.actionRow}
            onPress={() => {
              if (verificationStatus !== "verified" && verificationStatus !== "pending") {
                setVerifyModalOpen(true);
              }
            }}
            disabled={verificationStatus === "verified" || verificationStatus === "pending"}
            activeOpacity={0.8}
          >
            <Feather name="check-square" size={18} color={verificationStatus === "verified" ? "#38BDF8" : Colors.bone} />
            <Text style={[styles.actionText, verificationStatus === "verified" && { color: "#38BDF8" }]}>
              {verificationStatus === "verified"
                ? t("trust.verified")
                : verificationStatus === "pending"
                  ? t("trust.verificationPending")
                  : t("trust.getVerified")}
            </Text>
          </TouchableOpacity>

          <Modal
            visible={verifyModalOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setVerifyModalOpen(false)}
          >
            <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", alignItems: "center", padding: 24 }}>
              <View style={{ width: "100%", backgroundColor: "#161B22", borderRadius: 20, padding: 20, gap: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ color: Colors.bone, fontSize: 17, fontFamily: "Inter_700Bold" }}>
                    {t('trust.getVerified')}
                  </Text>
                  <TouchableOpacity onPress={() => setVerifyModalOpen(false)}>
                    <Feather name="x" size={20} color={Colors.boneDim} />
                  </TouchableOpacity>
                </View>
                <View style={{ alignItems: "center", paddingVertical: 16, gap: 10 }}>
                  <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: "rgba(56,189,248,0.15)", justifyContent: "center", alignItems: "center" }}>
                    <Feather name="camera" size={32} color="#38BDF8" />
                  </View>
                  <Text style={{ color: Colors.boneDim, fontSize: 14, fontFamily: "Inter_500Medium" }}>
                    {t("trust.smileCamera")}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleCaptureLivePhoto}
                  disabled={verifyingSelfie}
                  style={{ backgroundColor: "#38BDF8", paddingVertical: 13, borderRadius: 999, alignItems: "center" }}
                  activeOpacity={0.85}
                >
                  {verifyingSelfie ? (
                    <ActivityIndicator size="small" color="#0D1117" />
                  ) : (
                    <Text style={{ color: "#0D1117", fontSize: 14, fontFamily: "Inter_700Bold" }}>
                      {t('trust.verifyNow')}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          {/* Hide Friends & Block Contacts */}
          <View style={{ backgroundColor: Colors.inkRaised, borderRadius: 14, padding: 12, gap: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.06)" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Feather name="user-x" size={16} color={Colors.gold} />
              <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                {t('contacts.title')}
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                value={blockPhoneInput}
                onChangeText={setBlockPhoneInput}
                placeholder={t('contacts.placeholder')}
                placeholderTextColor={Colors.boneGhost}
                keyboardType="phone-pad"
                style={{
                  flex: 1,
                  backgroundColor: Colors.ink,
                  color: Colors.bone,
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  fontSize: 13,
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.08)",
                }}
              />
              <TouchableOpacity
                onPress={handleBlockPhone}
                disabled={blockingPhone || !blockPhoneInput.trim()}
                style={{
                  backgroundColor: Colors.gold,
                  paddingHorizontal: 14,
                  borderRadius: 10,
                  justifyContent: "center",
                  opacity: blockingPhone || !blockPhoneInput.trim() ? 0.5 : 1,
                }}
                activeOpacity={0.85}
              >
                <Text style={{ color: "#0D1117", fontSize: 12, fontFamily: "Inter_700Bold" }}>
                  {t('contacts.block')}
                </Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={handleOpenContactPicker}
              style={{
                backgroundColor: "rgba(37,99,235,0.18)",
                borderWidth: 1,
                borderColor: "rgba(56,189,248,0.4)",
                paddingVertical: 9,
                borderRadius: 10,
                alignItems: "center",
              }}
              activeOpacity={0.85}
            >
              <Text style={{ color: "#38BDF8", fontSize: 12, fontFamily: "Inter_700Bold" }}>
                📖 {t('contacts.importButton')}
              </Text>
            </TouchableOpacity>
            {blockedContacts.map((c) => (
              <View
                key={c.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  backgroundColor: Colors.ink,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 10,
                }}
              >
                <Text style={{ color: Colors.bone, fontSize: 12 }}>{c.blockedPhone}</Text>
                <TouchableOpacity onPress={() => handleUnblockPhone(c.id)}>
                  <Text style={{ color: "#FF6B6B", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
                    {t('contacts.unblock')}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>

          <Modal
            visible={contactPickerOpen}
            transparent
            animationType="slide"
            onRequestClose={() => setContactPickerOpen(false)}
          >
            <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "flex-end" }}>
              <View style={{ backgroundColor: "#161B22", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "80%", gap: 12 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ color: Colors.bone, fontSize: 16, fontFamily: "Inter_700Bold" }}>
                    {t('contacts.title')}
                  </Text>
                  <TouchableOpacity onPress={() => setContactPickerOpen(false)}>
                    <Feather name="x" size={20} color={Colors.boneDim} />
                  </TouchableOpacity>
                </View>
                <TextInput
                  value={contactSearch}
                  onChangeText={setContactSearch}
                  placeholder={t('search.placeholder')}
                  placeholderTextColor={Colors.boneGhost}
                  style={{
                    backgroundColor: Colors.ink,
                    color: Colors.bone,
                    borderRadius: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    fontSize: 13,
                  }}
                />
                <FlatList
                  data={phoneContacts.filter(
                    (c) =>
                      !contactSearch.trim() ||
                      c.name.toLowerCase().includes(contactSearch.toLowerCase()) ||
                      c.phone.includes(contactSearch)
                  )}
                  keyExtractor={(item) => item.id}
                  style={{ maxHeight: 340 }}
                  renderItem={({ item }) => {
                    const checked = Boolean(selectedContactPhones[item.phone]);
                    return (
                      <TouchableOpacity
                        onPress={() =>
                          setSelectedContactPhones((prev) => ({
                            ...prev,
                            [item.phone]: !prev[item.phone],
                          }))
                        }
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingVertical: 10,
                          borderBottomWidth: 1,
                          borderBottomColor: "rgba(255,255,255,0.06)",
                        }}
                      >
                        <View>
                          <Text style={{ color: Colors.bone, fontSize: 14, fontFamily: "Inter_600SemiBold" }}>{item.name}</Text>
                          <Text style={{ color: Colors.boneDim, fontSize: 12 }}>{item.phone}</Text>
                        </View>
                        <Feather
                          name={checked ? "check-square" : "square"}
                          size={20}
                          color={checked ? Colors.gold : Colors.boneDim}
                        />
                      </TouchableOpacity>
                    );
                  }}
                />
                <TouchableOpacity
                  onPress={handleBlockSelectedContacts}
                  disabled={blockingPhone}
                  style={{ backgroundColor: Colors.gold, paddingVertical: 13, borderRadius: 999, alignItems: "center" }}
                >
                  <Text style={{ color: "#0D1117", fontSize: 14, fontFamily: "Inter_700Bold" }}>
                    {t('contacts.blockSelected')} ({Object.values(selectedContactPhones).filter(Boolean).length})
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          <TouchableOpacity
            style={styles.actionRow}
            onPress={() => pauseProfile({ data: { paused: !isPaused } })}
            disabled={isPausing}
            activeOpacity={0.8}
          >
            <Feather name={isPaused ? "play" : "pause"} size={18} color={Colors.bone} />
            <Text style={styles.actionText}>{isPaused ? t('profile.resumeProfile') : t('profile.pauseProfile')}</Text>
            {isPausing && <ActivityIndicator size="small" color={Colors.boneDim} />}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionRow, { borderColor: Colors.danger + "44" }]}
            onPress={signOut}
            activeOpacity={0.8}
          >
            <Feather name="log-out" size={18} color={Colors.danger} />
            <Text style={[styles.actionText, { color: Colors.danger }]}>{t('profile.signOut')}</Text>
          </TouchableOpacity>
        </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
      {playingProfileVideoUrl ? <ProfileVideoPlayerModal url={playingProfileVideoUrl} onClose={() => setPlayingProfileVideoUrl(null)} /> : null}

      <Modal visible={intentModalOpen} transparent animationType="slide" onRequestClose={() => setIntentModalOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.72)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: Colors.inkRaised, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, gap: 14 }}>
            <Text style={{ color: Colors.bone, fontFamily: "Inter_700Bold", fontSize: 20 }}>{t("profile.statsIntent")}</Text>
            <Text style={{ color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 19 }}>{t("profile.intentHint")}</Text>
            {intentOptions.map((option) => (
              <TouchableOpacity key={option.value} onPress={() => setSelectedIntent(option.value)} style={{ minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: selectedIntent === option.value ? Colors.trust : Colors.divider, backgroundColor: selectedIntent === option.value ? "rgba(255,198,41,0.10)" : Colors.night, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 14, flex: 1 }}>{option.label}</Text>
                {selectedIntent === option.value ? <Feather name="check-circle" size={18} color={Colors.trust} /> : null}
              </TouchableOpacity>
            ))}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
              <TouchableOpacity onPress={() => setIntentModalOpen(false)} style={{ flex: 1, borderWidth: 1, borderColor: Colors.divider, borderRadius: 12, paddingVertical: 14, alignItems: "center" }}>
                <Text style={{ color: Colors.bone, fontFamily: "Inter_600SemiBold" }}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSaveIntent} disabled={savingIntent || !selectedIntent} style={{ flex: 1, backgroundColor: Colors.trust, borderRadius: 12, paddingVertical: 14, alignItems: "center", opacity: savingIntent || !selectedIntent ? 0.6 : 1 }}>
                {savingIntent ? <ActivityIndicator color={Colors.night} /> : <Text style={{ color: Colors.night, fontFamily: "Inter_700Bold" }}>{t("common.save")}</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

function StatBox({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, gold && { color: Colors.gold }]}>{value}</Text>
      <Text style={styles.statLabelText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center:    { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
    paddingHorizontal: 20,
    paddingBottom:  16,
  },
  headerTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize:   18,
    color:      Colors.bone,
  },
  content: {
    paddingHorizontal: 16,
    gap: 12,
  },
  identityCard: {
    backgroundColor: Colors.ink,
    borderRadius:    24,
    padding:         20,
    flexDirection:   "row",
    alignItems:      "center",
    gap:             16,
  },
  identityInfo: { flex: 1, gap: 8 },
  name: {
    fontFamily: "Fraunces_700Bold",
    fontSize:   22,
    color:      Colors.bone,
    lineHeight: 26,
  },
  vouchRow: {
    flexDirection: "row",
    alignItems:    "center",
    flexWrap:      "wrap",
  },
  goldDot: {
    width:           7,
    height:          7,
    borderRadius:    4,
    backgroundColor: Colors.gold,
    marginRight:     5,
  },
  vouchText: {
    fontFamily: "Inter_600SemiBold",
    fontSize:   13,
    color:      Colors.gold,
  },
  vouchDim: {
    fontFamily: "Inter_400Regular",
    fontSize:   13,
    color:      Colors.boneDim,
  },
  trustChainBadge: {
    flexDirection:   "row",
    alignItems:      "center",
    gap:             5,
    backgroundColor: Colors.inkRaised,
    borderColor:     Colors.trustDim,
    borderWidth:     1,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius:    8,
    alignSelf:       "flex-start",
    marginTop:       4,
  },
  trustChainText: {
    fontFamily: "Inter_600SemiBold",
    fontSize:   12,
    color:      Colors.bone,
  },
  section: { gap: 10 },
  sectionLabel: {
    fontFamily:    "Inter_600SemiBold",
    fontSize:      11,
    color:         Colors.boneDim,
    letterSpacing: 1,
    marginLeft:    4,
  },
  sectionHeaderRow: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
    marginLeft:     4,
  },
  editLink: {
    fontFamily: "Inter_600SemiBold",
    fontSize:   13,
    color:      Colors.trust,
  },
  trustCard: {
    backgroundColor: Colors.ink,
    borderRadius:    16,
    padding:         16,
    gap:             10,
  },
  trustHeaderRow: {
    flexDirection:  "row",
    justifyContent: "space-between",
    alignItems:     "center",
  },
  trustLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize:   14,
    color:      Colors.bone,
  },
  trustBadge: {
    fontFamily: "Inter_400Regular",
    fontSize:   13,
    color:      Colors.boneDim,
  },
  trustBarBg: {
    height:          6,
    backgroundColor: Colors.inkRaised,
    borderRadius:    3,
    overflow:        "hidden",
  },
  trustBarFill: {
    height:          6,
    backgroundColor: Colors.trust,
    borderRadius:    3,
  },
  statsRow: {
    backgroundColor: Colors.ink,
    borderRadius:    16,
    flexDirection:   "row",
    overflow:        "hidden",
  },
  stat: {
    flex:           1,
    alignItems:     "center",
    paddingVertical: 16,
    gap:            4,
  },
  statValue: {
    fontFamily: "Fraunces_700Bold",
    fontSize:   20,
    color:      Colors.bone,
  },
  statLabelText: {
    fontFamily: "Inter_400Regular",
    fontSize:   11,
    color:      Colors.boneDim,
  },
  statDivider: {
    width:           1,
    backgroundColor: Colors.divider,
  },
  actionRow: {
    flexDirection:   "row",
    alignItems:      "center",
    gap:             14,
    padding:         16,
    borderRadius:    14,
    backgroundColor: Colors.ink,
    borderWidth:     1,
    borderColor:     Colors.divider,
  },
  actionText: {
    flex:       1,
    fontFamily: "Inter_500Medium",
    fontSize:   15,
    color:      Colors.bone,
  },
  langToggleContainer: {
    flexDirection:   "row",
    backgroundColor: Colors.night,
    borderRadius:    20,
    padding:         3,
    borderWidth:     1,
    borderColor:     Colors.divider,
    gap:             2,
  },
  langToggleBtn: {
    paddingHorizontal: 12,
    paddingVertical:   6,
    borderRadius:      16,
  },
  langToggleBtnActive: {
    backgroundColor: Colors.trust,
  },
  langToggleText: {
    fontFamily: "Inter_600SemiBold",
    fontSize:   12,
    color:      Colors.boneDim,
  },
  langToggleTextActive: {
    color:      Colors.bone,
  },
  receiptToggleTrack: {
    width: 48,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.night,
    borderWidth: 1,
    borderColor: Colors.divider,
    padding: 2,
    justifyContent: "center",
  },
  receiptToggleTrackActive: {
    backgroundColor: Colors.trust,
    borderColor: Colors.trust,
  },
  receiptToggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.boneDim,
  },
  receiptToggleThumbActive: {
    backgroundColor: Colors.bone,
    alignSelf: "flex-end",
  },
  sectionCounter: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Colors.boneDim,
    marginRight: 4,
  },
  tagChipsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  tagChipSelectable: {
    backgroundColor: Colors.ink,
    borderColor: Colors.divider,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tagChipSelected: {
    backgroundColor: Colors.trust,
    borderColor: Colors.trust,
  },
  tagChipSelectableText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.boneDim,
  },
  tagChipSelectedText: {
    color: Colors.bone,
    fontFamily: "Inter_600SemiBold",
  },
  bioInput: {
    backgroundColor: Colors.ink,
    borderColor: Colors.divider,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: Colors.bone,
    minHeight: 70,
    textAlignVertical: "top",
  },
  extrasErrorText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Colors.danger,
    marginTop: 4,
    marginLeft: 4,
  },
  extrasSuccessText: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    color: Colors.trust,
    marginTop: 4,
    marginLeft: 4,
  },
  extrasButtonsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  saveExtrasBtn: {
    flex: 1,
    backgroundColor: Colors.trust,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  saveExtrasBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: Colors.bone,
  },
  clearExtrasBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.divider,
    alignItems: "center",
    justifyContent: "center",
  },
  clearExtrasBtnText: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
    color: Colors.boneDim,
  },
  voiceControlsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
  },
  voicePlayBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.trust,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  voicePlayBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.bone,
  },
  voiceDurationBadge: {
    backgroundColor: Colors.ink,
    borderWidth: 1,
    borderColor: Colors.divider,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceDurationBadgeText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.gold,
  },
  voiceDeleteBtn: {
    backgroundColor: Colors.ink,
    borderWidth: 1,
    borderColor: Colors.danger + "44",
    borderRadius: 12,
    padding: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceRecordArea: {
    marginTop: 6,
  },
  voiceRecordBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: Colors.inkRaised,
    borderWidth: 1,
    borderColor: Colors.divider,
    borderRadius: 12,
    paddingVertical: 12,
  },
  voiceRecordBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: Colors.bone,
  },
  recordingActiveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Colors.ink,
    borderWidth: 1,
    borderColor: Colors.danger + "55",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  recordingPulseDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.danger,
  },
  recordingTimerText: {
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: Colors.bone,
  },
  voiceStopBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.danger,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  voiceStopBtnText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    color: Colors.bone,
  },
});
