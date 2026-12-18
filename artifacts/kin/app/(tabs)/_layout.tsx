import { Tabs, router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { Platform, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "@workspace/i18n";
import { Colors } from "@/constants/colors";
import { useAuth } from "@/contexts/AuthContext";
import { useGetMe } from "@workspace/api-client-react";

function TabIcon({ name, color, size }: { name: any; color: string; size: number }) {
  return <Feather name={name} size={size} color={color} />;
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { token, isLoading: authLoading, signOut } = useAuth();
  const { data: profile, isLoading: profileLoading, error: profileError } = useGetMe({
    query: { enabled: Boolean(token) && !authLoading, retry: false } as any,
  });

  useEffect(() => {
    if (authLoading) return;
    if (!token) {
      router.replace("/(onboarding)/welcome");
      return;
    }
    if (profileLoading) return;
    if (profileError) {
      const status = (profileError as any)?.status ?? (profileError as any)?.response?.status;
      if (status === 401) {
        void signOut();
        router.replace("/(onboarding)/welcome");
      }
      return;
    }
    if (!profile) return;
    const accountStatus = (profile as any).accountStatus ?? (profile as any).account_status;
    if (accountStatus === "banned") {
      router.replace("/(onboarding)/appeal");
      return;
    }
    const hasPersonal = Boolean(profile.fullName?.trim() && ((profile as any).dateOfBirth || (profile as any).age) && profile.gender?.trim());
    if (!hasPersonal) {
      router.replace("/(onboarding)/personal");
      return;
    }
    const photoCount = Number((profile as any).photoCount ?? (profile as any).photo_count ?? 0);
    const onboardingComplete = Boolean((profile as any).onboardingComplete ?? (profile as any).onboarding_complete);
    if (photoCount < 2 || !onboardingComplete) {
      router.replace("/(onboarding)/occupation");
    }
  }, [authLoading, token, profileLoading, profileError, profile, signOut]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: Colors.ink,
          borderTopColor: Colors.divider,
          borderTopWidth: 1,
          // Keep the tab bar above Android's system navigation area.
          height: Platform.OS === "ios" ? 80 : 64 + insets.bottom,
          paddingBottom: Platform.OS === "ios" ? 24 : Math.max(10, insets.bottom),
          paddingTop: 8,
          elevation: 0,
        },
        tabBarActiveTintColor: Colors.trust,
        tabBarInactiveTintColor: Colors.boneGhost,
        tabBarShowLabel: true,
        tabBarLabelStyle: {
          fontFamily: "Inter_600SemiBold",
          fontSize: 11,
          marginTop: 2,
        },
        // Keep Discover, Social, Likes, Chats and Profile navigation visible.
        tabBarHideOnKeyboard: false,
        tabBarBackground: () => (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: Colors.ink }]} />
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("discover.tabTitle"),
          tabBarIcon: ({ color, size }) => <TabIcon name="compass" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="social"
        options={{
          title: "Social",
          tabBarIcon: ({ color, size }) => <TabIcon name="instagram" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="admirers"
        options={{
          title: "Likes",
          tabBarIcon: ({ color, size }) => <TabIcon name="heart" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="matches"
        options={{
          title: "Chats",
          tabBarIcon: ({ color, size }) => <TabIcon name="message-circle" color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("profile.tabTitle"),
          tabBarIcon: ({ color, size }) => <TabIcon name="user" color={color} size={size} />,
        }}
      />
      <Tabs.Screen name="trending" options={{ href: null }} />
      <Tabs.Screen name="serious" options={{ href: null }} />
    </Tabs>
  );
}
