import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGetMe } from "@workspace/api-client-react";
import { useTranslation } from "@workspace/i18n";
import { useAuth } from "@/contexts/AuthContext";
import { Colors } from "@/constants/colors";

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  process.env.VITE_API_URL ??
  (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "https://kin-x81d.onrender.com");

type PreviewPhoto = { id: string; url: string | null; isPrimary: boolean; sortOrder: number };

export default function ProfilePreviewScreen() {
  const insets = useSafeAreaInsets();
  const { token, isLoading: authLoading } = useAuth();
  const { t } = useTranslation();
  const { data: profile, isLoading } = useGetMe({ query: { enabled: !authLoading && !!token } } as any);
  const [photos, setPhotos] = useState<PreviewPhoto[]>([]);
  const [photosLoading, setPhotosLoading] = useState(true);

  useEffect(() => {
    if (!token) { setPhotosLoading(false); return; }
    let active = true;
    fetch(`${API_BASE_URL}/api/media/photo`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error("PHOTO_LIST_FAILED");
        return response.json();
      })
      .then((data) => {
        if (active && Array.isArray(data.photos)) {
          setPhotos(data.photos.slice().sort((a: PreviewPhoto, b: PreviewPhoto) => a.sortOrder - b.sortOrder));
        }
      })
      .catch(() => {})
      .finally(() => { if (active) setPhotosLoading(false); });
    return () => { active = false; };
  }, [token]);

  const name = profile?.fullName || "KINN member";
  const age = profile?.age ? `, ${profile.age}` : "";
  const tags = Array.isArray((profile as any)?.tags) ? (profile as any).tags : [];
  const educationField = String((profile as any)?.faculty ?? "");
  const hasEducationField = educationField && !["student", "employed", "business", "searching"].includes(educationField.toLowerCase());
  const educationYear = (profile as any)?.yearOfStudy;

  const primary = photos.find((photo) => photo.isPrimary) ?? photos[0];
  const secondary = photos.filter((photo) => photo.id !== primary?.id && photo.url);

  if (isLoading || authLoading) {
    return <View style={styles.loading}><ActivityIndicator color={Colors.trust} size="large" /></View>;
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityLabel={t("common.back", { defaultValue: "Back" })}>
          <Feather name="arrow-left" size={20} color={Colors.bone} />
        </TouchableOpacity>
        <View style={styles.topTitleWrap}>
          <Text style={styles.topTitle}>{t("profile.previewTitle")}</Text>
          <Text style={styles.topSubtitle}>{t("profile.previewSubtitle")}</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 28 }} showsVerticalScrollIndicator={false}>
        <View style={styles.previewCard}>
          {primary?.url ? (
            <Image source={{ uri: primary.url }} style={styles.heroImage} contentFit="cover" />
          ) : (
            <View style={[styles.heroImage, styles.imagePlaceholder]}>
              <Feather name="user" size={54} color={Colors.boneDim} />
            </View>
          )}
          <View style={styles.heroShade} />
          <View style={styles.identity}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{name}{age}</Text>
              {(profile as any)?.isVerified ? <Feather name="check-circle" size={18} color={Colors.trust} /> : null}
            </View>
            {!!profile?.campusName && <Text style={styles.meta}>{profile.campusName}</Text>}
            {!!hasEducationField && <Text style={styles.meta}>{educationField}{educationYear ? ` · ${t("profile.yearShort", { year: educationYear })}` : ""}</Text>}
            {!!(profile as any)?.occupation && <Text style={styles.meta}>{(profile as any).occupation}</Text>}
          </View>
        </View>

        {secondary.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t("profile.morePhotos")}</Text>
            <View style={styles.photoRow}>
              {secondary.slice(0, 4).map((photo) => (
                <View key={photo.id} style={styles.secondaryPhotoWrap}>
                  <Image source={{ uri: photo.url! }} style={styles.secondaryPhoto} contentFit="cover" blurRadius={18} />
                  <View style={styles.lockIcon}><Feather name="lock" size={13} color={Colors.bone} /></View>
                </View>
              ))}
            </View>
            <Text style={styles.helper}>{t("profile.lockedPhotos")}</Text>
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t("profile.aboutMe")}</Text>
          <Text style={styles.body}>{(profile as any)?.bio?.trim() || t("profile.noBio")}</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t("profile.interests")}</Text>
          {tags.length ? (
            <View style={styles.tags}>
              {tags.map((tag: string) => (
                <View key={tag} style={styles.tag}><Text style={styles.tagText}>{t(`tags.${tag}`, { defaultValue: tag })}</Text></View>
              ))}
            </View>
          ) : <Text style={styles.body}>{t("profile.noInterests")}</Text>}
        </View>

        {photosLoading && <ActivityIndicator color={Colors.trust} style={{ marginTop: 16 }} />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.night },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.night },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 14 },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: Colors.inkRaised },
  topTitleWrap: { flex: 1, alignItems: "center", gap: 2 },
  topTitle: { color: Colors.bone, fontFamily: "Inter_600SemiBold", fontSize: 16 },
  topSubtitle: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 10, textAlign: "center" },
  previewCard: { marginHorizontal: 16, height: 440, borderRadius: 24, overflow: "hidden", backgroundColor: Colors.ink, position: "relative" },
  heroImage: { width: "100%", height: "100%" },
  imagePlaceholder: { alignItems: "center", justifyContent: "center" },
  heroShade: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.28)" },
  identity: { position: "absolute", left: 20, right: 20, bottom: 20, gap: 5 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { color: "#FFFFFF", fontFamily: "Fraunces_700Bold", fontSize: 30 },
  meta: { color: "#F4F0E8", fontFamily: "Inter_500Medium", fontSize: 13 },
  section: { marginHorizontal: 18, marginTop: 24, gap: 10 },
  sectionTitle: { color: Colors.boneDim, fontFamily: "Inter_600SemiBold", fontSize: 11, letterSpacing: 1 },
  body: { color: Colors.bone, fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 22 },
  photoRow: { flexDirection: "row", gap: 10 },
  secondaryPhotoWrap: { width: "23%", aspectRatio: 0.8, borderRadius: 13, overflow: "hidden", backgroundColor: Colors.inkRaised },
  secondaryPhoto: { width: "100%", height: "100%" },
  lockIcon: { position: "absolute", right: 6, bottom: 6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.62)" },
  helper: { color: Colors.boneDim, fontFamily: "Inter_400Regular", fontSize: 11 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: Colors.inkRaised, borderWidth: 1, borderColor: Colors.divider },
  tagText: { color: Colors.bone, fontFamily: "Inter_500Medium", fontSize: 12 },
});
