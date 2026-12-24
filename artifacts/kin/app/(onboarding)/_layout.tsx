import { Stack, router, usePathname } from "expo-router";
import React, { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";

const AUTH_ENTRY_ROUTES = [
  "/(onboarding)/welcome",
  "/(onboarding)/email",
  "/(onboarding)/sign-in",
  "/(onboarding)/forgot-account",
  "/(onboarding)/otp",
];

export default function OnboardingLayout() {
  const pathname = usePathname();
  const { token, isLoading } = useAuth();

  // A restored session must never be sent back through sign-in just because
  // Android Back revisits an earlier onboarding screen. Incomplete members
  // are sent to the app shell, whose profile guard resumes the right step.
  useEffect(() => {
    if (isLoading || !token) return;
    if (AUTH_ENTRY_ROUTES.some((route) => pathname === route || pathname.endsWith(route.split("/").pop() || ""))) {
      router.replace("/(tabs)");
    }
  }, [isLoading, token, pathname]);

  return (
    <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="email" />
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="forgot-account" />
      <Stack.Screen name="otp" />
      <Stack.Screen name="personal" />
      <Stack.Screen name="occupation" />
      <Stack.Screen name="appeal" />
    </Stack>
  );
}
